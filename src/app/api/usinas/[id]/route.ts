import { NextResponse, type NextRequest } from 'next/server';
import { eq, sql } from 'drizzle-orm';
import { comAlteracao, usinaSchema } from '@/shared/schemas/solar';
import { banco } from '@/backend/lib/db';
import { licencas, manutencoes, usinas } from '@/backend/lib/db/schema';
import { registrar } from '@/backend/lib/db/atividades';
import { bloqueadoPorRelacionamento, codigoPostgres, restricaoPostgres } from '@/backend/lib/db/erros';
import { formatarUsina } from '@/backend/lib/db/formatar';
import { erro, exigir, falhou, idValido, lerCorpo, type Contexto } from '@/backend/lib/http';
export const runtime = 'nodejs';

export async function GET(req: NextRequest, { params }: Contexto) {
  const sessao = await exigir(req);
  if (falhou(sessao)) return sessao;
  const { id } = await params;
  if (!idValido(id)) return erro('Identificador inválido', 400);
  const [u] = await banco.select().from(usinas).where(eq(usinas.id, id)).limit(1);
  return u ? NextResponse.json(formatarUsina(u)) : erro('Usina não encontrada', 404);
}
// PATCH {} antes: `set({})` sem colunas fazia o Drizzle lançar erro (500). Agora: 422 claro.
const editarUsina = comAlteracao(usinaSchema.partial());

export async function PATCH(req: NextRequest, { params }: Contexto) {
  const sessao = await exigir(req, 'escrever');
  if (falhou(sessao)) return sessao;
  const { id } = await params;
  if (!idValido(id)) return erro('Identificador inválido', 400);
  const corpo = await lerCorpo(req, editarUsina);
  if (!corpo.ok) return corpo.resposta;
  try {
    return await banco.transaction(async (tx) => {
      const [atual] = await tx.select().from(usinas).where(eq(usinas.id, id)).for('update');
      if (!atual) return erro('Usina não encontrada', 404);
      const [novo] = await tx.update(usinas).set(corpo.dados).where(eq(usinas.id, id)).returning();
      await registrar(tx, sessao.nome, atual.status !== novo.status
        ? `${novo.status === 'ativa' ? 'Reativou' : 'Inativou'} a usina ${novo.nome}`
        : `Editou a usina ${novo.nome}`);
      return NextResponse.json(formatarUsina(novo));
    });
  } catch (e) {
    if (codigoPostgres(e) === '23505') return erro('Já existe uma usina com esse nome', 409, { nome: 'Nome já utilizado' });
    throw e;
  }
}
export async function DELETE(req: NextRequest, { params }: Contexto) {
  const sessao = await exigir(req, 'excluir_usina');
  if (falhou(sessao)) return sessao;
  const { id } = await params;
  if (!idValido(id)) return erro('Identificador inválido', 400);
  try {
    return await banco.transaction(async (tx) => {
      const [atual] = await tx.select().from(usinas).where(eq(usinas.id, id)).for('update');
      if (!atual) return erro('Usina não encontrada', 404);
      const [tem] = await tx.select({ existe: sql<number>`1` }).from(licencas).where(eq(licencas.usinaId, id)).limit(1);
      const [temM] = await tx.select({ existe: sql<number>`1` }).from(manutencoes).where(eq(manutencoes.usinaId, id)).limit(1);
      if (tem || temM) return erro('Exclua antes as licenças e manutenções desta usina (ou apenas inative-a)', 409);
      await tx.delete(usinas).where(eq(usinas.id, id));
      await registrar(tx, sessao.nome, `Excluiu a usina ${atual.nome}`);
      return NextResponse.json({ ok: true });
    });
  } catch (e) {
    // Documentos não têm pré-consulta: assim a rota não depende da tabela da migração 0003 e funciona
    // num banco que ainda não a recebeu. A FK RESTRICT protege: 23503 até o PostgreSQL 17, 23001 no 18.
    if (bloqueadoPorRelacionamento(e)) {
      if (restricaoPostgres(e) === 'documentos_usina_id_fkey') return erro('Exclua antes os documentos desta usina (ou apenas inative-a)', 409);
      return erro('Exclua antes as licenças e manutenções desta usina (ou apenas inative-a)', 409);
    }
    throw e;
  }
}
