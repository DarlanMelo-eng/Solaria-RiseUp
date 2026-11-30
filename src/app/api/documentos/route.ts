import { NextResponse, type NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { banco } from '@/backend/lib/db';
import { condicionantes, documentos, documentosConteudo, licencas, usinas } from '@/backend/lib/db/schema';
import { registrar } from '@/backend/lib/db/atividades';
import { codigoPostgres, restricaoPostgres } from '@/backend/lib/db/erros';
import { formatarDocumento } from '@/backend/lib/db/formatar';
import { buscarDocumentos, lerEnvio } from '@/backend/lib/documentos';
import { erro, exigir, falhou, idValido } from '@/backend/lib/http';
export const runtime = 'nodejs';

// Regras conferidas pelo banco (migração 0003). Chegam aqui só numa corrida (ex.: a condicionante
// trocou de licença entre a conferência e a gravação); a resposta é a mesma da conferência da rota.
const RECUSAS_DO_BANCO: Record<string, [string, Record<string, string>]> = {
  documentos_licenca_da_usina: ['A licença não pertence a esta usina', { licencaId: 'A licença não pertence a esta usina' }],
  documentos_condicionante_da_licenca: ['A condicionante não pertence a esta licença', { condicionanteId: 'A condicionante não pertence a esta licença' }],
  documentos_condicionante_com_licenca_check: ['Informe a licença da condicionante', { licencaId: 'Informe a licença da condicionante' }],
  documentos_conteudo_confere: ['O arquivo não confere com os dados do envio', { arquivo: 'Envie o arquivo de novo' }],
};

/** Lista os metadados (nunca o conteúdo), com filtros opcionais. Todos os perfis podem consultar. */
export async function GET(req: NextRequest) {
  const sessao = await exigir(req);
  if (falhou(sessao)) return sessao;
  const p = req.nextUrl.searchParams;
  const filtro = { usinaId: p.get('usinaId') ?? undefined, licencaId: p.get('licencaId') ?? undefined, condicionanteId: p.get('condicionanteId') ?? undefined };
  if (filtro.usinaId && !idValido(filtro.usinaId)) return erro('Identificador de usina inválido', 400);
  if (filtro.licencaId && !idValido(filtro.licencaId)) return erro('Identificador de licença inválido', 400);
  if (filtro.condicionanteId && !idValido(filtro.condicionanteId)) return erro('Identificador de condicionante inválido', 400);
  return NextResponse.json(await buscarDocumentos(banco, filtro));
}

/** Envio (multipart/form-data): grava metadados e arquivo na mesma transação. */
export async function POST(req: NextRequest) {
  // Autenticação e permissão antes de ler qualquer byte do envio.
  const sessao = await exigir(req, 'escrever');
  if (falhou(sessao)) return sessao;
  const envio = await lerEnvio(req);
  if (!envio.ok) return envio.resposta;
  const { dados: d, arquivo, bytes } = envio;
  try {
    return await banco.transaction(async (tx) => {
      // Mesma ordem de travas das rotas de licença e condicionante: licença, usina, condicionante.
      if (d.licencaId) {
        const [licenca] = await tx.select().from(licencas).where(eq(licencas.id, d.licencaId)).for('share');
        if (!licenca) return erro('Licença não encontrada', 404, { licencaId: 'Licença não encontrada' });
        if (licenca.usinaId !== d.usinaId) return erro('A licença não pertence a esta usina', 422, { licencaId: 'A licença não pertence a esta usina' });
      }
      const [usina] = await tx.select().from(usinas).where(eq(usinas.id, d.usinaId)).for('update');
      if (!usina) return erro('Usina não encontrada', 404, { usinaId: 'Usina não encontrada' });
      if (usina.status === 'inativa') return erro('Usina inativa: somente leitura', 403);
      if (d.condicionanteId) {
        const [c] = await tx.select().from(condicionantes).where(eq(condicionantes.id, d.condicionanteId)).for('share');
        if (!c) return erro('Condicionante não encontrada', 404, { condicionanteId: 'Condicionante não encontrada' });
        if (c.licencaId !== d.licencaId) return erro('A condicionante não pertence a esta licença', 422, { condicionanteId: 'A condicionante não pertence a esta licença' });
      }
      const [doc] = await tx.insert(documentos).values({
        usinaId: d.usinaId, licencaId: d.licencaId ?? null, condicionanteId: d.condicionanteId ?? null,
        titulo: d.titulo, tipo: d.tipo, validade: d.validade ?? null,
        nomeArquivo: arquivo.nomeArquivo, mime: arquivo.mime, tamanhoBytes: arquivo.tamanhoBytes, sha256: arquivo.sha256,
        enviadoPor: sessao.sub,
      }).returning();
      await tx.insert(documentosConteudo).values({ documentoId: doc.id, dados: bytes });
      await registrar(tx, sessao.nome, `Enviou o documento ${doc.titulo} (${doc.nomeArquivo}) de ${usina.nome}`);
      return NextResponse.json(formatarDocumento({ ...doc, enviadoPorNome: sessao.nome }), { status: 201 });
    });
  } catch (e) {
    const codigo = codigoPostgres(e);
    const recusa = RECUSAS_DO_BANCO[restricaoPostgres(e) ?? ''];
    if (codigo === '23514' && recusa) return erro(recusa[0], 422, recusa[1]);
    // Vínculo excluído durante o envio (FK): nada foi gravado.
    if (codigo === '23503') return erro('A usina, licença ou condicionante informada não existe mais', 409);
    throw e;
  }
}
