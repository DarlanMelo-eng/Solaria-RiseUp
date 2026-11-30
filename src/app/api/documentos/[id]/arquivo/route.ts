import type { NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { banco } from '@/backend/lib/db';
import { documentos, documentosConteudo } from '@/backend/lib/db/schema';
import { conteudoIntegro } from '@/backend/lib/armazenamento';
import { cabecalhosDownload } from '@/backend/lib/documentos';
import { erro, exigir, falhou, idValido, type Contexto } from '@/backend/lib/http';
export const runtime = 'nodejs';

/** Download autenticado, lido do PostgreSQL. Todos os perfis podem baixar. */
export async function GET(req: NextRequest, { params }: Contexto) {
  const sessao = await exigir(req);
  if (falhou(sessao)) return sessao;
  const { id } = await params;
  if (!idValido(id)) return erro('Identificador inválido', 400);
  const [linha] = await banco.select({
    id: documentos.id, mime: documentos.mime, tamanhoBytes: documentos.tamanhoBytes,
    nomeArquivo: documentos.nomeArquivo, sha256: documentos.sha256, dados: documentosConteudo.dados,
  }).from(documentos).innerJoin(documentosConteudo, eq(documentosConteudo.documentoId, documentos.id))
    .where(eq(documentos.id, id)).limit(1);
  if (!linha) return erro('Documento não encontrado', 404);
  // Nunca entrega um arquivo que não confere com o hash gravado no envio.
  if (linha.dados.length !== linha.tamanhoBytes || !conteudoIntegro(linha.dados, linha.sha256)) {
    console.error(`[documentos] conteúdo do documento ${linha.id} não confere com o SHA-256 gravado`);
    return erro('Não foi possível entregar este arquivo. Avise o administrador', 500);
  }
  return new Response(new Uint8Array(linha.dados), { status: 200, headers: cabecalhosDownload(linha) });
}
