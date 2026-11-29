import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';

/*
 * Pendência M1 (encerramento): PATCH com corpo vazio (ou só com campos desconhecidos) em usinas,
 * licenças e manutenções. Antes: usinas e licenças respondiam 500 (o Drizzle recusa `set({})`) e
 * manutenções gravava "Editou" no histórico sem mudar nada. Agora: 422, nada gravado.
 * Banco de TESTE apenas; nada que importe '@/lib/db' no topo (ver documentos-api.test.ts).
 */
const disponivel = Boolean(process.env.TEST_DATABASE_URL);
const testar = disponivel ? describe : describe.skip;
const ORIGEM = 'http://localhost:3000';

testar('PATCH vazio', () => {
  let pool: typeof import('@/lib/db').pool;
  let banco: typeof import('@/lib/db').banco;
  let schema: typeof import('@/lib/db/schema');
  let orm: typeof import('drizzle-orm');
  let cookie = '';
  const ids = { usuario: '', usina: '', licenca: '', manutencao: '' };

  const patch = (caminho: string, corpo: unknown) => new NextRequest(`${ORIGEM}${caminho}`, {
    method: 'PATCH', body: JSON.stringify(corpo),
    headers: { Origin: ORIGEM, 'Content-Type': 'application/json', cookie: `solaria_session=${cookie}` },
  });
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const contarAtividades = async () => (await banco.select({ id: schema.atividades.id }).from(schema.atividades)).length;

  beforeAll(async () => {
    if (!process.env.TEST_DATABASE_URL || process.env.TEST_DATABASE_URL === process.env.DATABASE_URL) {
      throw new Error('TEST_DATABASE_URL deve apontar para banco isolado de DATABASE_URL.');
    }
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    process.env.DATABASE_SSL = 'false';
    process.env.APP_URL = ORIGEM;
    process.env.SESSION_SECRET = randomBytes(32).toString('base64');
    ({ pool, banco } = await import('@/lib/db'));
    schema = await import('@/lib/db/schema');
    orm = await import('drizzle-orm');
    expect(pool.options.connectionString).toBe(process.env.TEST_DATABASE_URL);
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    await migrate(banco, { migrationsFolder: './src/lib/db/migrations' });
    const { criarToken } = await import('@/lib/sessao');
    const sufixo = randomBytes(4).toString('hex');
    const email = `patch-${sufixo}@example.test`;
    const [u] = await banco.insert(schema.usuarios).values({ email, nome: 'Pessoa patch', papel: 'admin', senhaHash: 'nao-usado' }).returning();
    ids.usuario = u.id;
    cookie = await criarToken({ sub: u.id, v: u.versaoToken, email, nome: u.nome, papel: 'admin' });
    const [usina] = await banco.insert(schema.usinas).values({ nome: `Usina patch ${sufixo}`, localizacao: 'Teste, PE', capacidadeKwp: 10, status: 'ativa' }).returning();
    ids.usina = usina.id;
    const [l] = await banco.insert(schema.licencas).values({ usinaId: usina.id, tipo: 'Licença de Operação', emissor: 'Órgão', numero: `LO-${sufixo}`, dataValidade: '2031-01-01' }).returning();
    ids.licenca = l.id;
    const [m] = await banco.insert(schema.manutencoes).values({ usinaId: usina.id, titulo: 'Limpeza', responsavel: 'Equipe', prazo: '2031-01-01', prioridade: 'media', status: 'pendente' }).returning();
    ids.manutencao = m.id;
  });

  afterAll(async () => {
    if (!pool) return;
    if (ids.usina) {
      await banco.delete(schema.manutencoes).where(orm.eq(schema.manutencoes.usinaId, ids.usina));
      await banco.delete(schema.licencas).where(orm.eq(schema.licencas.usinaId, ids.usina));
      await banco.delete(schema.usinas).where(orm.eq(schema.usinas.id, ids.usina));
    }
    if (ids.usuario) await banco.delete(schema.usuarios).where(orm.eq(schema.usuarios.id, ids.usuario));
    await pool.end();
  });

  it('usinas, licenças e manutenções: {} e campos desconhecidos → 422, sem gravar nada', async () => {
    const rotas = [
      ['/api/usinas', ids.usina, (await import('@/app/api/usinas/[id]/route')).PATCH],
      ['/api/licencas', ids.licenca, (await import('@/app/api/licencas/[id]/route')).PATCH],
      ['/api/manutencoes', ids.manutencao, (await import('@/app/api/manutencoes/[id]/route')).PATCH],
    ] as const;
    const antes = await contarAtividades();
    for (const [base, id, PATCH] of rotas) {
      for (const corpo of [{}, { campoQueNaoExiste: 1 }]) {
        const r = await PATCH(patch(`${base}/${id}`, corpo), ctx(id));
        expect([base, r.status]).toEqual([base, 422]);
        expect((await r.json()).detalhes).toEqual({ corpo: 'Envie ao menos um campo para alterar' });
      }
    }
    expect(await contarAtividades()).toBe(antes);
  });

  it('uma alteração de verdade continua funcionando', async () => {
    const { PATCH } = await import('@/app/api/manutencoes/[id]/route');
    const r = await PATCH(patch(`/api/manutencoes/${ids.manutencao}`, { status: 'em_andamento' }), ctx(ids.manutencao));
    expect(r.status).toBe(200);
    expect((await r.json()).status).toBe('em_andamento');
  });
});
