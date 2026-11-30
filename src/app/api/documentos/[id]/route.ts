import { NextResponse, type NextRequest } from 'next/server';
import { eq, sql } from 'drizzle-orm';
import { banco } from '@/backend/lib/db';
import { documentos } from '@/backend/lib/db/schema';
import { registrar } from '@/backend/lib/db/atividades';
import { buscarDocumentos, travarDocumento } from '@/backend/lib/documentos';
import { erro, exigir, falhou, idValido, lerCorpo, type Contexto } from '@/backend/lib/http';
import { documentoEdicaoSchema } from '@/shared/schemas/solar';
export const runtime = 'nodejs';

/** Metadados de um documento (sem o conteúdo). */
export async function GET(req: NextRequest, { params }: Contexto) {
  const sessao = await exigir(req);
  if (falhou(sessao)) return sessao;
  const { id } = await params;
  if (!idValido(id)) return erro('Identificador inválido', 400);
  const [d] = await buscarDocumentos(banco, { id });
  return d ? NextResponse.json(d) : erro('Documento não encontrado', 404);
}

/** Edita só título, tipo e validade. Arquivo e vínculos não mudam (o banco também recusa). */
export async function PATCH(req: NextRequest, { params }: Contexto) {
  const sessao = await exigir(req, 'escrever');
  if (falhou(sessao)) return sessao;
  const { id } = await params;
  if (!idValido(id)) return erro('Identificador inválido', 400);
  const corpo = await lerCorpo(req, documentoEdicaoSchema.strict());
  if (!corpo.ok) return corpo.resposta;
  return banco.transaction(async (tx) => {
    const travado = await travarDocumento(tx, id);
    if (!travado) return erro('Documento não encontrado', 404);
    if (travado.usina.status === 'inativa') return erro('Usina inativa: somente leitura', 403);
    await tx.update(documentos).set({ ...corpo.dados, atualizadoEm: sql`now()` }).where(eq(documentos.id, id));
    const [d] = await buscarDocumentos(tx, { id });
    await registrar(tx, sessao.nome, `Editou o documento ${d.titulo} de ${travado.usina.nome}`);
    return NextResponse.json(d);
  });
}

/** Exclui metadados e arquivo juntos (o conteúdo sai em cascata). A confirmação fica na tela. */
export async function DELETE(req: NextRequest, { params }: Contexto) {
  const sessao = await exigir(req, 'excluir');
  if (falhou(sessao)) return sessao;
  const { id } = await params;
  if (!idValido(id)) return erro('Identificador inválido', 400);
  return banco.transaction(async (tx) => {
    const travado = await travarDocumento(tx, id);
    if (!travado) return erro('Documento não encontrado', 404);
    if (travado.usina.status === 'inativa') return erro('Usina inativa: somente leitura', 403);
    await tx.delete(documentos).where(eq(documentos.id, id));
    await registrar(tx, sessao.nome, `Excluiu o documento ${travado.atual.titulo} (${travado.atual.nomeArquivo}) de ${travado.usina.nome}`);
    return NextResponse.json({ ok: true });
  });
}
