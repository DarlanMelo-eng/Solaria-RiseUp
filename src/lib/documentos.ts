import type { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, getTableColumns, type SQL } from 'drizzle-orm';
import type { banco, Transacao } from '@/lib/db';
import { documentos, licencas, usinas, usuarios } from '@/lib/db/schema';
import { formatarDocumento } from '@/lib/db/formatar';
import { prepararArquivo, TAMANHO_MAXIMO_DOCUMENTO, type ArquivoPreparado } from '@/lib/armazenamento';
import { erro } from '@/lib/http';
import { documentoEnvioSchema, type DocumentoEnvio } from '@/schemas/solar';

/*
 * Apoio às rotas de documentos (Lote 14): leitura segura do upload, consulta de metadados (nunca
 * os bytes) e cabeçalhos do download. As regras de vínculo e integridade também são conferidas pelo
 * banco (triggers da migração 0003).
 */

/** Folga para os campos e as fronteiras do multipart, além do arquivo de até 8 MB. */
export const LIMITE_CORPO_UPLOAD = TAMANHO_MAXIMO_DOCUMENTO + 256 * 1024;
const CAMPOS = ['usinaId', 'licencaId', 'condicionanteId', 'titulo', 'tipo', 'validade'] as const;

type Envio = { ok: true; dados: DocumentoEnvio; arquivo: ArquivoPreparado; bytes: Buffer } | { ok: false; resposta: NextResponse };

const MUITO_GRANDE = 'O arquivo passa de 8 MB';
type Leitura = { ok: true; corpo: Uint8Array<ArrayBuffer> } | { ok: false; excedeu: boolean };

/**
 * Lê o corpo em fluxo e para assim que passar de `limite`, sem guardar o resto. Não confia no
 * Content-Length: um cliente pode declarar pouco e mandar muito, ou não declarar nada.
 */
export async function lerComLimite(corpo: ReadableStream<Uint8Array> | null, limite: number): Promise<Leitura> {
  if (!corpo) return { ok: true, corpo: new Uint8Array(new ArrayBuffer(0)) };
  const leitor = corpo.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      total += value.byteLength;
      if (total > limite) {
        await leitor.cancel().catch(() => undefined);
        return { ok: false, excedeu: true };
      }
      partes.push(value);
    }
  } catch {
    return { ok: false, excedeu: false };
  }
  const junto = new Uint8Array(new ArrayBuffer(total));
  let pos = 0;
  for (const p of partes) { junto.set(p, pos); pos += p.byteLength; }
  return { ok: true, corpo: junto };
}

/**
 * Lê o upload (multipart/form-data, campo `arquivo` + campos de texto).
 * - `Content-Length` é opcional (envio em partes é aceito). Quando vem acima do limite, recusa
 *   antes de ler (413); quando vem inválido, 400.
 * - O corpo é lido em fluxo e a leitura para ao passar de 8 MB + 256 KB (413), mesmo que o
 *   tamanho declarado seja menor. Nada além do limite fica em memória.
 * - Com `Content-Length`, o recebido precisa bater com o declarado: o Next guarda até 10 MB e
 *   corta o resto sem avisar, e um corpo cortado não pode virar arquivo salvo pela metade (400).
 * - O tipo do arquivo vem do conteúdo (prepararArquivo); o tipo informado pelo navegador é ignorado.
 */
export async function lerEnvio(req: NextRequest): Promise<Envio> {
  const tipo = req.headers.get('content-type') ?? '';
  if (!tipo.toLowerCase().startsWith('multipart/form-data')) {
    return { ok: false, resposta: erro('Envie o arquivo como multipart/form-data', 415) };
  }
  const bruto = req.headers.get('content-length');
  const declarado = bruto === null ? undefined : Number(bruto);
  if (declarado !== undefined && (bruto?.trim() === '' || !Number.isSafeInteger(declarado) || declarado < 0)) {
    return { ok: false, resposta: erro('Tamanho do envio (Content-Length) inválido', 400) };
  }
  if (declarado !== undefined && declarado > LIMITE_CORPO_UPLOAD) {
    return { ok: false, resposta: erro(MUITO_GRANDE, 413, { arquivo: MUITO_GRANDE }) };
  }

  const lido = await lerComLimite(req.body, LIMITE_CORPO_UPLOAD);
  if (!lido.ok) {
    return { ok: false, resposta: lido.excedeu ? erro(MUITO_GRANDE, 413, { arquivo: MUITO_GRANDE }) : erro('Não foi possível ler o envio', 400) };
  }
  const corpo = lido.corpo;
  if (declarado !== undefined && corpo.byteLength !== declarado) {
    return { ok: false, resposta: erro('O envio chegou incompleto. Envie de novo', 400, { arquivo: 'O envio chegou incompleto' }) };
  }
  let form: FormData;
  try { form = await new Response(corpo, { headers: { 'content-type': tipo } }).formData(); } catch {
    return { ok: false, resposta: erro('Formulário de envio inválido', 400) };
  }

  const campos = Object.fromEntries(CAMPOS.map((c) => {
    const v = form.get(c);
    return [c, typeof v === 'string' && v.trim() !== '' ? v : undefined];
  }));
  const r = documentoEnvioSchema.safeParse(campos);
  const arquivo = form.get('arquivo');
  const detalhes: Record<string, string> = {};
  if (!r.success) for (const i of r.error.issues) detalhes[String(i.path[0] ?? 'corpo')] ??= i.message;
  if (!(arquivo instanceof File)) detalhes.arquivo = 'Selecione um arquivo';
  if (!r.success || !(arquivo instanceof File)) return { ok: false, resposta: erro('Dados inválidos', 422, detalhes) };

  const bytes = Buffer.from(await arquivo.arrayBuffer());
  const preparado = prepararArquivo({ nome: arquivo.name, bytes, tamanhoDeclarado: arquivo.size });
  if (!preparado.ok) return { ok: false, resposta: erro(preparado.erro, preparado.status, { arquivo: preparado.erro }) };
  return { ok: true, dados: r.data, arquivo: preparado, bytes };
}

/** Metadados com o nome de quem enviou. Seleciona as colunas de `documentos`: nunca lê os bytes. */
export async function buscarDocumentos(executor: Transacao | typeof banco, filtro: { id?: string; usinaId?: string; licencaId?: string; condicionanteId?: string }) {
  const condicoes: (SQL | undefined)[] = [
    filtro.id ? eq(documentos.id, filtro.id) : undefined,
    filtro.usinaId ? eq(documentos.usinaId, filtro.usinaId) : undefined,
    filtro.licencaId ? eq(documentos.licencaId, filtro.licencaId) : undefined,
    filtro.condicionanteId ? eq(documentos.condicionanteId, filtro.condicionanteId) : undefined,
  ];
  const linhas = await executor.select({ ...getTableColumns(documentos), enviadoPorNome: usuarios.nome }).from(documentos)
    .innerJoin(usuarios, eq(usuarios.id, documentos.enviadoPor))
    .where(and(...condicoes))
    .orderBy(desc(documentos.criadoEm), desc(documentos.id));
  return linhas.map(formatarDocumento);
}

/**
 * Content-Disposition seguro: sempre `attachment` (baixa, nunca abre como página), com um nome ASCII
 * de reserva sem aspas, barras ou caracteres de controle, e o nome completo em `filename*` (RFC 5987).
 * Impede injeção de cabeçalho: nenhum caractere do nome sai cru.
 */
export function contentDisposition(nome: string): string {
  const reserva = nome.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '_').replace(/["\\/;%]/g, '_').trim() || 'documento';
  const codificado = encodeURIComponent(nome).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${reserva}"; filename*=UTF-8''${codificado}`;
}

/** Cabeçalhos do download: conteúdo isolado da origem do Solaria e sem cache compartilhado. */
export function cabecalhosDownload(d: { mime: string; tamanhoBytes: number; nomeArquivo: string; sha256: string }): HeadersInit {
  return {
    'Content-Type': d.mime,
    'Content-Length': String(d.tamanhoBytes),
    'Content-Disposition': contentDisposition(d.nomeArquivo),
    'X-Content-Type-Options': 'nosniff',
    // Mesmo que alguém abra o arquivo direto, ele não executa script nem carrega nada.
    'Content-Security-Policy': "sandbox; default-src 'none'",
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Cache-Control': 'private, no-store',
    'Digest': `sha-256=${Buffer.from(d.sha256, 'hex').toString('base64')}`,
  };
}

/**
 * Trava licença (share), usina (update) e o documento, nessa ordem: a mesma das rotas de licença e
 * de condicionante, para não haver deadlock com elas. Devolve null se o documento não existe
 * (ou foi excluído enquanto esperava a trava).
 */
export async function travarDocumento(tx: Transacao, id: string) {
  const [base] = await tx.select({ usinaId: documentos.usinaId, licencaId: documentos.licencaId }).from(documentos).where(eq(documentos.id, id));
  if (!base) return null;
  if (base.licencaId) await tx.select({ id: licencas.id }).from(licencas).where(eq(licencas.id, base.licencaId)).for('share');
  const [usina] = await tx.select().from(usinas).where(eq(usinas.id, base.usinaId)).for('update');
  const [atual] = await tx.select().from(documentos).where(eq(documentos.id, id)).for('update');
  if (!atual || !usina) return null;
  return { atual, usina };
}
