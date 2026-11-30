import { validarBancoTeste } from './banco-teste';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { calcularSha256, TAMANHO_MAXIMO_DOCUMENTO } from '@/backend/lib/armazenamento';
import type { Documento, Papel } from '@/shared/types/solar';

/*
 * API de documentos (Lote 14): envio multipart, listagem, metadados, edição, exclusão e download,
 * com permissões, usina inativa, vínculos, tipo pelo conteúdo, limite de 8 MB, corpo cortado,
 * integridade (SHA-256) e cabeçalhos seguros. Também a exclusão de usina, licença e condicionante
 * com documentos (409, não 500), inclusive num banco sem a 0003. Roda só no banco de TESTE (TEST_DATABASE_URL).
 *
 * ATENÇÃO: nada que importe '@/backend/lib/db' (rotas, '@/backend/lib/http', '@/backend/lib/documentos') pode ser importado
 * no topo do arquivo: o pool seria criado com o DATABASE_URL do .env (o banco principal) antes de
 * o beforeAll trocá-lo. Tudo isso é importado dentro do beforeAll, e o pool é conferido antes de migrar.
 */

const disponivel = Boolean(process.env.TEST_DATABASE_URL);
const testar = disponivel ? describe : describe.skip;
const ORIGEM = 'http://localhost:3000';
const PAPEIS = ['admin', 'gestor', 'consulta'] as const;
const NAO_EXISTE = '00000000-0000-4000-8000-000000000000';

const bytes = (...valores: (number | string)[]) =>
  Buffer.concat(valores.map((v) => (typeof v === 'string' ? Buffer.from(v, 'latin1') : Buffer.from([v]))));
const PDF = bytes('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 'IHDR', 'resto da imagem');
const HTML = bytes('<html><script>alert(1)</script></html>');

type Arquivo = { conteudo: Buffer; nome?: string; tipo?: string };
/** Monta um multipart de verdade (o mesmo formato que o navegador envia). */
async function multipart(campos: Record<string, string>, arquivo?: Arquivo) {
  const form = new FormData();
  for (const [k, v] of Object.entries(campos)) form.set(k, v);
  if (arquivo) form.set('arquivo', new File([new Uint8Array(arquivo.conteudo)], arquivo.nome ?? 'relatorio.pdf', { type: arquivo.tipo ?? 'application/pdf' }));
  const r = new Request('http://montagem.invalid', { method: 'POST', body: form });
  return { corpo: Buffer.from(await r.arrayBuffer()), tipo: r.headers.get('content-type') ?? '' };
}

const LIMITE_CORPO_UPLOAD = TAMANHO_MAXIMO_DOCUMENTO + 256 * 1024;
const PEDACO = 64 * 1024;
/** Entrega `corpo` em pedaços de `tamanho` bytes. */
function fluxoDe(corpo: Buffer, tamanho: number) {
  let pos = 0;
  return new ReadableStream<Uint8Array>({
    pull(c) {
      if (pos >= corpo.length) { c.close(); return; }
      c.enqueue(new Uint8Array(corpo.subarray(pos, pos + tamanho))); pos += tamanho;
    },
  });
}
/** Fonte sem fim (começa como PDF): só termina se o leitor cancelar. */
function fluxoInfinito() {
  let entregue = 0;
  let cancelado = false;
  const fluxo = new ReadableStream<Uint8Array>({
    pull(c) {
      const pedaco = new Uint8Array(PEDACO).fill(0x20);
      if (entregue === 0) pedaco.set(PDF);
      entregue += PEDACO;
      c.enqueue(pedaco);
    },
    cancel() { cancelado = true; },
  }, { highWaterMark: 0 });
  return { fluxo, entregue: () => entregue, cancelado: () => cancelado };
}

testar('API de documentos', () => {
  let pool: typeof import('@/backend/lib/db').pool;
  let banco: typeof import('@/backend/lib/db').banco;
  let schema: typeof import('@/backend/lib/db/schema');
  let orm: typeof import('drizzle-orm');
  let colecao: typeof import('@/app/api/documentos/route');
  let item: typeof import('@/app/api/documentos/[id]/route');
  let arquivoRota: typeof import('@/app/api/documentos/[id]/arquivo/route');
  let usinaRota: typeof import('@/app/api/usinas/[id]/route');
  let licencaRota: typeof import('@/app/api/licencas/[id]/route');
  let condicionanteRota: typeof import('@/app/api/condicionantes/[id]/route');
  let contentDisposition: typeof import('@/backend/lib/documentos').contentDisposition;
  const cookies = {} as Record<Papel, string>;
  const nomes = {} as Record<Papel, string>;
  const ids = { usuarios: [] as string[], usinas: [] as string[] };
  let usinaA: string;
  let usinaB: string;
  let usinaInativa: string;
  let licencaA: string;
  let licencaB: string;
  let condA: string;
  let condB: string;

  function requisicao(caminho: string, metodo: string, papel?: Papel, opcoes: { json?: unknown; extra?: Record<string, string> } = {}) {
    return new NextRequest(`${ORIGEM}${caminho}`, {
      method: metodo,
      headers: {
        Origin: ORIGEM,
        ...(opcoes.json !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(papel ? { cookie: `solaria_session=${cookies[papel]}` } : {}), ...opcoes.extra,
      },
      ...(opcoes.json !== undefined ? { body: JSON.stringify(opcoes.json) } : {}),
    });
  }
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

  /** POST multipart. `cabecalhos` sobrescreve Content-Type/Content-Length para simular clientes ruins. */
  async function enviar(papel: Papel | undefined, campos: Record<string, string>, arquivo?: Arquivo, cabecalhos: Record<string, string | null> = {}) {
    const { corpo, tipo } = await multipart(campos, arquivo);
    const headers: Record<string, string> = { Origin: ORIGEM, 'Content-Type': tipo, 'Content-Length': String(corpo.length) };
    if (papel) headers.cookie = `solaria_session=${cookies[papel]}`;
    for (const [k, v] of Object.entries(cabecalhos)) { if (v === null) delete headers[k]; else headers[k] = v; }
    return colecao.POST(new NextRequest(`${ORIGEM}/api/documentos`, { method: 'POST', headers, body: corpo }));
  }
  /** POST com corpo em fluxo (ReadableStream), sem Content-Length a não ser que seja informado. */
  function enviarFluxo(papel: Papel, fluxo: ReadableStream<Uint8Array>, cabecalhos: Record<string, string>) {
    return colecao.POST(new NextRequest(`${ORIGEM}/api/documentos`, {
      method: 'POST', body: fluxo, duplex: 'half',
      headers: { Origin: ORIGEM, cookie: `solaria_session=${cookies[papel]}`, ...cabecalhos },
    } as ConstructorParameters<typeof NextRequest>[1] & { duplex: 'half' }));
  }
  const campos = (extra: Record<string, string> = {}) => ({ usinaId: usinaA, titulo: 'Relatório de monitoramento', tipo: 'relatorio', ...extra });
  async function novo(extra: Record<string, string> = {}, arquivo: Arquivo = { conteudo: PDF }, papel: Papel = 'gestor') {
    const r = await enviar(papel, campos(extra), arquivo);
    expect(r.status).toBe(201);
    return r.json() as Promise<Documento>;
  }
  const listar = (papel: Papel, query = '') => colecao.GET(requisicao(`/api/documentos${query}`, 'GET', papel));
  const obter = (papel: Papel | undefined, id: string) => item.GET(requisicao(`/api/documentos/${id}`, 'GET', papel), ctx(id));
  const editar = (papel: Papel | undefined, id: string, json: unknown) => item.PATCH(requisicao(`/api/documentos/${id}`, 'PATCH', papel, { json }), ctx(id));
  const excluir = (papel: Papel | undefined, id: string) => item.DELETE(requisicao(`/api/documentos/${id}`, 'DELETE', papel), ctx(id));
  const baixar = (papel: Papel | undefined, id: string) => arquivoRota.GET(requisicao(`/api/documentos/${id}/arquivo`, 'GET', papel), ctx(id));
  const conteudoDe = async (id: string) =>
    (await banco.select().from(schema.documentosConteudo).where(orm.eq(schema.documentosConteudo.documentoId, id)))[0];
  const metadadosDe = async (id: string) => (await banco.select().from(schema.documentos).where(orm.eq(schema.documentos.id, id)))[0];
  const contarDocumentos = async () => (await banco.select({ id: schema.documentos.id }).from(schema.documentos)
    .where(orm.inArray(schema.documentos.usinaId, ids.usinas))).length;
  const ultimaAtividade = async () => (await banco.select().from(schema.atividades)
    .orderBy(orm.desc(schema.atividades.em), orm.desc(schema.atividades.id)).limit(1))[0];

  beforeAll(async () => {
    process.env.DATABASE_URL = await validarBancoTeste();
    process.env.DATABASE_SSL = 'false';
    process.env.APP_URL = ORIGEM;
    process.env.SESSION_SECRET = randomBytes(32).toString('base64');
    ({ pool, banco } = await import('@/backend/lib/db'));
    schema = await import('@/backend/lib/db/schema');
    orm = await import('drizzle-orm');
    colecao = await import('@/app/api/documentos/route');
    item = await import('@/app/api/documentos/[id]/route');
    arquivoRota = await import('@/app/api/documentos/[id]/arquivo/route');
    usinaRota = await import('@/app/api/usinas/[id]/route');
    licencaRota = await import('@/app/api/licencas/[id]/route');
    condicionanteRota = await import('@/app/api/condicionantes/[id]/route');
    ({ contentDisposition } = await import('@/backend/lib/documentos'));
    // Trava de segurança: se algum import tivesse criado o pool antes, ele apontaria para o banco principal.
    expect(pool.options.connectionString).toBe(process.env.TEST_DATABASE_URL);
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    await migrate(banco, { migrationsFolder: './src/backend/lib/db/migrations' });
    // Se uma execução anterior caiu no meio do teste de regressão, devolve os nomes das tabelas.
    for (const [de, para] of [['zz_lote14_documentos', 'documentos'], ['zz_lote14_conteudo', 'documentos_conteudo']]) {
      const [{ existe }] = (await banco.execute<{ existe: boolean }>(orm.sql`SELECT to_regclass(${'public.' + de}) IS NOT NULL AS existe`)).rows;
      if (existe) await banco.execute(orm.sql.raw(`ALTER TABLE "${de}" RENAME TO "${para}"`));
    }
    const { criarToken } = await import('@/backend/lib/sessao');

    for (const papel of PAPEIS) {
      const email = `doc-api-${papel}-${randomBytes(4).toString('hex')}@example.test`;
      const [u] = await banco.insert(schema.usuarios).values({ email, nome: `Pessoa ${papel}`, papel, senhaHash: 'nao-usado' }).returning();
      ids.usuarios.push(u.id);
      nomes[papel] = u.nome;
      cookies[papel] = await criarToken({ sub: u.id, v: u.versaoToken, email, nome: u.nome, papel });
    }
    const sufixo = randomBytes(4).toString('hex');
    [usinaA, usinaB, usinaInativa] = (await banco.insert(schema.usinas).values([
      { nome: `Usina docapi A ${sufixo}`, localizacao: 'Teste, PE', capacidadeKwp: 10, status: 'ativa' },
      { nome: `Usina docapi B ${sufixo}`, localizacao: 'Teste, PE', capacidadeKwp: 10, status: 'ativa' },
      { nome: `Usina docapi I ${sufixo}`, localizacao: 'Teste, PE', capacidadeKwp: 10, status: 'ativa' },
    ]).returning()).map((u) => u.id);
    ids.usinas.push(usinaA, usinaB, usinaInativa);
    const lic = (usinaId: string, numero: string) => ({ usinaId, tipo: 'Licença de Operação', emissor: 'Órgão', numero, dataValidade: '2031-01-01' });
    [licencaA, licencaB] = (await banco.insert(schema.licencas).values([lic(usinaA, 'LO-AA'), lic(usinaB, 'LO-AB')]).returning()).map((l) => l.id);
    const cond = (licencaId: string, codigo: string) => ({
      licencaId, codigo, descricao: 'Relatório', categoria: 'relatorio' as const, responsavel: 'Equipe',
      periodicidade: 'anual' as const, prazoInicial: '2027-01-01', prazo: '2027-01-01',
    });
    [condA, condB] = (await banco.insert(schema.condicionantes).values([cond(licencaA, 'DA-A'), cond(licencaB, 'DA-B')]).returning()).map((c) => c.id);
    // Um documento gravado com a usina ainda ativa; depois ela fica somente leitura.
    const [d] = await banco.transaction(async (tx) => {
      const r = await tx.insert(schema.documentos).values({
        usinaId: usinaInativa, titulo: 'Documento antigo', tipo: 'outro', nomeArquivo: 'antigo.pdf', mime: 'application/pdf',
        tamanhoBytes: PDF.length, sha256: calcularSha256(PDF), enviadoPor: ids.usuarios[0],
      }).returning();
      await tx.insert(schema.documentosConteudo).values({ documentoId: r[0].id, dados: PDF });
      return r;
    });
    expect(d).toBeTruthy();
    await banco.update(schema.usinas).set({ status: 'inativa' }).where(orm.eq(schema.usinas.id, usinaInativa));
  });

  afterAll(async () => {
    if (!pool) return;
    if (ids.usinas.length) {
      // documentos_conteudo sai em cascata com o documento.
      await banco.delete(schema.documentos).where(orm.inArray(schema.documentos.usinaId, ids.usinas));
      const lics = (await banco.select({ id: schema.licencas.id }).from(schema.licencas)
        .where(orm.inArray(schema.licencas.usinaId, ids.usinas))).map((l) => l.id);
      if (lics.length) {
        await banco.delete(schema.condicionantes).where(orm.inArray(schema.condicionantes.licencaId, lics));
        await banco.delete(schema.licencas).where(orm.inArray(schema.licencas.id, lics));
      }
      await banco.delete(schema.usinas).where(orm.inArray(schema.usinas.id, ids.usinas));
    }
    if (ids.usuarios.length) await banco.delete(schema.usuarios).where(orm.inArray(schema.usuarios.id, ids.usuarios));
    await pool.end();
  });

  describe('1. Autenticação e permissões', () => {
    it('sem sessão: 401 em todas as operações, e o envio não grava nada', async () => {
      const d = await novo();
      const antes = await contarDocumentos();
      expect((await enviar(undefined, campos(), { conteudo: PDF })).status).toBe(401);
      expect((await colecao.GET(requisicao('/api/documentos', 'GET'))).status).toBe(401);
      expect((await obter(undefined, d.id)).status).toBe(401);
      expect((await editar(undefined, d.id, { titulo: 'Outro título' })).status).toBe(401);
      expect((await excluir(undefined, d.id)).status).toBe(401);
      const r = await baixar(undefined, d.id);
      expect(r.status).toBe(401);
      expect(r.headers.get('content-disposition')).toBeNull();
      expect(await contarDocumentos()).toBe(antes);
    });

    it('origem de outro site no envio: 403 (CSRF), nada gravado', async () => {
      const antes = await contarDocumentos();
      const r = await enviar('admin', campos(), { conteudo: PDF }, { Origin: 'https://atacante.example' });
      expect(r.status).toBe(403);
      expect(await contarDocumentos()).toBe(antes);
    });

    it('matriz por perfil: todos listam, veem e baixam; consulta não envia, não edita e não exclui', async () => {
      const d = await novo();
      for (const papel of PAPEIS) {
        expect((await listar(papel, `?usinaId=${usinaA}`)).status).toBe(200);
        expect((await obter(papel, d.id)).status).toBe(200);
        expect((await baixar(papel, d.id)).status).toBe(200);
      }
      expect((await enviar('consulta', campos(), { conteudo: PDF })).status).toBe(403);
      expect((await editar('consulta', d.id, { titulo: 'Mudou' })).status).toBe(403);
      expect((await excluir('consulta', d.id)).status).toBe(403);
      for (const papel of ['admin', 'gestor'] as const) {
        const meu = await novo({}, { conteudo: PDF }, papel);
        expect(meu.enviadoPorNome).toBe(nomes[papel]);
        expect((await editar(papel, meu.id, { titulo: 'Título revisado' })).status).toBe(200);
        expect((await excluir(papel, meu.id)).status).toBe(200);
      }
    });

    it('usina inativa: somente leitura (envio, edição e exclusão = 403; listar e baixar continuam)', async () => {
      const [antigo] = await banco.select().from(schema.documentos).where(orm.eq(schema.documentos.usinaId, usinaInativa));
      expect((await enviar('admin', campos({ usinaId: usinaInativa }), { conteudo: PDF })).status).toBe(403);
      expect((await editar('admin', antigo.id, { titulo: 'Mudou' })).status).toBe(403);
      expect((await excluir('admin', antigo.id)).status).toBe(403);
      expect((await baixar('consulta', antigo.id)).status).toBe(200);
      expect(await metadadosDe(antigo.id)).toMatchObject({ titulo: 'Documento antigo' });
    });
  });

  describe('2. Envio', () => {
    it('grava metadados e arquivo juntos; a resposta não traz o conteúdo; registra a atividade', async () => {
      const r = await enviar('gestor', campos({ validade: '2027-06-30' }), { conteudo: PDF, nome: 'Relatório Março.pdf' });
      expect(r.status).toBe(201);
      const d = await r.json() as Documento & Record<string, unknown>;
      expect(d).toMatchObject({
        usinaId: usinaA, titulo: 'Relatório de monitoramento', tipo: 'relatorio', nomeArquivo: 'Relatório Março.pdf',
        mime: 'application/pdf', tamanhoBytes: PDF.length, sha256: calcularSha256(PDF), validade: '2027-06-30', enviadoPorNome: nomes.gestor,
      });
      expect(d.licencaId).toBeUndefined();
      expect(Object.keys(d)).not.toContain('dados');
      expect(Buffer.from((await conteudoDe(d.id)).dados).equals(PDF)).toBe(true);
      expect((await ultimaAtividade()).descricao).toContain('Enviou o documento Relatório de monitoramento');
    });

    it('vincula a licença e à condicionante da mesma usina', async () => {
      const comLicenca = await novo({ licencaId: licencaA, tipo: 'licenca' });
      expect(comLicenca).toMatchObject({ licencaId: licencaA, tipo: 'licenca' });
      const comCond = await novo({ licencaId: licencaA, condicionanteId: condA, tipo: 'comprovante' });
      expect(comCond).toMatchObject({ licencaId: licencaA, condicionanteId: condA });
    });

    it('vínculos incoerentes ou inexistentes: 422/404 com o campo, nada gravado', async () => {
      const antes = await contarDocumentos();
      const casos: [Record<string, string>, number, string][] = [
        [{ licencaId: licencaB }, 422, 'licencaId'],
        [{ licencaId: licencaA, condicionanteId: condB }, 422, 'condicionanteId'],
        [{ condicionanteId: condA }, 422, 'licencaId'],
        [{ usinaId: NAO_EXISTE }, 404, 'usinaId'],
        [{ licencaId: NAO_EXISTE }, 404, 'licencaId'],
        [{ licencaId: licencaA, condicionanteId: NAO_EXISTE }, 404, 'condicionanteId'],
        [{ usinaId: 'nao-e-uuid' }, 422, 'usinaId'],
      ];
      for (const [extra, status, campo] of casos) {
        const r = await enviar('admin', campos(extra), { conteudo: PDF });
        expect(r.status, JSON.stringify(extra)).toBe(status);
        expect((await r.json()).detalhes).toHaveProperty(campo);
      }
      expect(await contarDocumentos()).toBe(antes);
    });

    it('campos obrigatórios e formato: 422 com os detalhes', async () => {
      const r = await enviar('admin', { usinaId: usinaA, tipo: 'invalido', titulo: 'x', validade: '31/12/2027' });
      expect(r.status).toBe(422);
      const { detalhes } = await r.json();
      expect(Object.keys(detalhes).sort()).toEqual(['arquivo', 'tipo', 'titulo', 'validade']);
    });

    it('o tipo vem do conteúdo, não do navegador: PNG chamado de PDF é gravado como PNG', async () => {
      const d = await novo({}, { conteudo: PNG, nome: 'foto.pdf', tipo: 'application/pdf' });
      expect(d.mime).toBe('image/png');
      expect(d.nomeArquivo).toBe('foto.pdf.png');
    });

    it('conteúdo não permitido com MIME e nome de PDF: 415; arquivo vazio: 400', async () => {
      const antes = await contarDocumentos();
      const html = await enviar('admin', campos(), { conteudo: HTML, nome: 'boleto.pdf', tipo: 'application/pdf' });
      expect(html.status).toBe(415);
      expect((await html.json()).detalhes).toHaveProperty('arquivo');
      expect((await enviar('admin', campos(), { conteudo: Buffer.alloc(0) })).status).toBe(400);
      expect(await contarDocumentos()).toBe(antes);
    });

    it('limite de 8 MB: exatamente 8 MB grava; 1 byte a mais = 413; Content-Length acima do limite = 413 sem ler', async () => {
      const limite = Buffer.alloc(TAMANHO_MAXIMO_DOCUMENTO, 0x20);
      PDF.copy(limite);
      const d = await novo({}, { conteudo: limite });
      expect(d.tamanhoBytes).toBe(TAMANHO_MAXIMO_DOCUMENTO);
      const acima = Buffer.concat([limite, Buffer.from(' ')]);
      expect((await enviar('admin', campos(), { conteudo: acima })).status).toBe(413);
      expect((await enviar('admin', campos(), { conteudo: PDF }, { 'Content-Length': String(20 * 1024 * 1024) })).status).toBe(413);
    });

    it('corpo cortado (recebido diferente do declarado) ou Content-Length inválido: 400, nada gravado', async () => {
      const antes = await contarDocumentos();
      const { corpo } = await multipart(campos(), { conteudo: PDF });
      const cortado = await enviar('admin', campos(), { conteudo: PDF }, { 'Content-Length': String(corpo.length + 50) });
      expect(cortado.status).toBe(400);
      expect((await cortado.json()).erro).toMatch(/incompleto/);
      expect((await enviar('admin', campos(), { conteudo: PDF }, { 'Content-Length': String(corpo.length - 10) })).status).toBe(400);
      expect((await enviar('admin', campos(), { conteudo: PDF }, { 'Content-Length': 'abc' })).status).toBe(400);
      expect(await contarDocumentos()).toBe(antes);
    });

    it('envio válido SEM Content-Length (corpo em fluxo, como chunked) é aceito e gravado íntegro', async () => {
      const { corpo, tipo } = await multipart(campos({ titulo: 'Enviado em partes' }), { conteudo: PNG, nome: 'partes.png', tipo: 'image/png' });
      const r = await enviarFluxo('gestor', fluxoDe(corpo, 7), { 'Content-Type': tipo });
      expect(r.status).toBe(201);
      const d = await r.json() as Documento;
      expect(d).toMatchObject({ titulo: 'Enviado em partes', mime: 'image/png', tamanhoBytes: PNG.length, sha256: calcularSha256(PNG) });
      expect(Buffer.from((await conteudoDe(d.id)).dados).equals(PNG)).toBe(true);
      // Buffer comum sem o cabeçalho também passa.
      expect((await enviar('admin', campos(), { conteudo: PDF }, { 'Content-Length': null })).status).toBe(201);
    });

    it('excesso de bytes durante a leitura: 413 e a leitura para no limite (sem cabeçalho e com cabeçalho mentiroso)', async () => {
      const antes = await contarDocumentos();
      const { tipo } = await multipart(campos(), { conteudo: PDF });
      for (const declarado of [null, '1000']) {
        const fonte = fluxoInfinito();
        const r = await enviarFluxo('admin', fonte.fluxo, { 'Content-Type': tipo, ...(declarado ? { 'Content-Length': declarado } : {}) });
        expect(r.status, `Content-Length=${declarado}`).toBe(413);
        expect((await r.json()).detalhes).toHaveProperty('arquivo');
        // Parou logo depois do limite e cancelou a fonte (um fluxo sem fim nunca terminaria).
        expect(fonte.entregue()).toBeLessThanOrEqual(LIMITE_CORPO_UPLOAD + PEDACO);
        expect(fonte.cancelado()).toBe(true);
      }
      expect(await contarDocumentos()).toBe(antes);
    });

    it('formato do envio: JSON = 415; multipart quebrado = 400', async () => {
      const json = await colecao.POST(requisicao('/api/documentos', 'POST', 'admin', { json: campos() }));
      expect(json.status).toBe(415);
      const quebrado = Buffer.from('isto não é multipart');
      const r = await colecao.POST(new NextRequest(`${ORIGEM}/api/documentos`, {
        method: 'POST', body: quebrado,
        headers: { Origin: ORIGEM, cookie: `solaria_session=${cookies.admin}`, 'Content-Type': 'multipart/form-data; boundary=xyz', 'Content-Length': String(quebrado.length) },
      }));
      expect(r.status).toBe(400);
    });

    it('nome malicioso: caminho, controle e aspas saem do nome gravado', async () => {
      const d = await novo({}, { conteudo: PDF, nome: '../../etc/pass"wd\r\nSet-Cookie: x=1.pdf' });
      expect(d.nomeArquivo).not.toMatch(/[/\\\r\n"]/);
      expect(d.nomeArquivo.endsWith('.pdf')).toBe(true);
    });
  });

  describe('3. Listagem e metadados', () => {
    it('filtra por usina, licença e condicionante; nunca devolve o conteúdo', async () => {
      const soUsina = await novo({ usinaId: usinaB, titulo: 'Só da usina B' });
      const daLicenca = await novo({ usinaId: usinaB, licencaId: licencaB, titulo: 'Da licença B' });
      const daCond = await novo({ usinaId: usinaB, licencaId: licencaB, condicionanteId: condB, titulo: 'Da condicionante B' });
      const ids = async (q: string) => ((await (await listar('consulta', q)).json()) as Documento[]).map((d) => d.id).sort();
      expect(await ids(`?usinaId=${usinaB}`)).toEqual([soUsina.id, daLicenca.id, daCond.id].sort());
      expect(await ids(`?licencaId=${licencaB}`)).toEqual([daLicenca.id, daCond.id].sort());
      expect(await ids(`?condicionanteId=${condB}`)).toEqual([daCond.id]);
      const lista = await (await listar('consulta', `?usinaId=${usinaB}`)).json() as Record<string, unknown>[];
      for (const d of lista) expect(Object.keys(d)).not.toContain('dados');
    });

    it('identificadores inválidos: 400; documento inexistente: 404', async () => {
      expect((await listar('admin', '?usinaId=abc')).status).toBe(400);
      expect((await listar('admin', '?licencaId=abc')).status).toBe(400);
      expect((await listar('admin', '?condicionanteId=abc')).status).toBe(400);
      expect((await obter('admin', 'abc')).status).toBe(400);
      expect((await obter('admin', NAO_EXISTE)).status).toBe(404);
      expect((await baixar('admin', NAO_EXISTE)).status).toBe(404);
      expect((await editar('admin', NAO_EXISTE, { titulo: 'Novo título' })).status).toBe(404);
      expect((await excluir('admin', NAO_EXISTE)).status).toBe(404);
    });
  });

  describe('4. Edição de metadados', () => {
    it('título, tipo e validade mudam; o arquivo continua o mesmo', async () => {
      const d = await novo({ validade: '2027-01-01' });
      const r = await editar('gestor', d.id, { titulo: 'Laudo revisado', tipo: 'laudo', validade: null });
      expect(r.status).toBe(200);
      const editado = await r.json() as Documento;
      expect(editado).toMatchObject({ titulo: 'Laudo revisado', tipo: 'laudo', sha256: d.sha256, nomeArquivo: d.nomeArquivo });
      expect(editado.validade).toBeUndefined();
      expect(new Date(editado.atualizadoEm).getTime()).toBeGreaterThanOrEqual(new Date(d.atualizadoEm).getTime());
      expect(Buffer.from((await conteudoDe(d.id)).dados).equals(PDF)).toBe(true);
    });

    it('corpo vazio ou campos não editáveis (arquivo, vínculos, hash): 422, nada muda', async () => {
      const d = await novo();
      expect((await editar('admin', d.id, {})).status).toBe(422);
      for (const proibido of [{ nomeArquivo: 'x.pdf' }, { usinaId: usinaB }, { sha256: 'a'.repeat(64) }, { mime: 'image/png' }, { titulo: 'Válido', licencaId: licencaA }]) {
        expect((await editar('admin', d.id, proibido)).status, JSON.stringify(proibido)).toBe(422);
      }
      expect((await editar('admin', d.id, { titulo: 'a' })).status).toBe(422);
      expect(await metadadosDe(d.id)).toMatchObject({ titulo: d.titulo, usinaId: usinaA, nomeArquivo: d.nomeArquivo, licencaId: null });
    });
  });

  describe('5. Exclusão', () => {
    it('apaga metadados e arquivo juntos e registra a atividade', async () => {
      const d = await novo({ titulo: 'Para excluir' });
      const r = await excluir('admin', d.id);
      expect(r.status).toBe(200);
      expect(await metadadosDe(d.id)).toBeUndefined();
      expect(await conteudoDe(d.id)).toBeUndefined();
      expect((await ultimaAtividade()).descricao).toContain('Excluiu o documento Para excluir');
      expect((await excluir('admin', d.id)).status).toBe(404);
    });
  });

  describe('6. Download', () => {
    it('devolve os mesmos bytes com cabeçalhos seguros', async () => {
      const d = await novo({}, { conteudo: PNG, nome: 'Usina Março "final".png', tipo: 'image/png' });
      const r = await baixar('consulta', d.id);
      expect(r.status).toBe(200);
      expect(Buffer.from(await r.arrayBuffer()).equals(PNG)).toBe(true);
      const h = r.headers;
      expect(h.get('content-type')).toBe('image/png');
      expect(h.get('content-length')).toBe(String(PNG.length));
      expect(h.get('content-disposition')).toMatch(/^attachment; filename="[^"]+"; filename\*=UTF-8''/);
      expect(h.get('x-content-type-options')).toBe('nosniff');
      expect(h.get('content-security-policy')).toBe("sandbox; default-src 'none'");
      expect(h.get('cache-control')).toBe('private, no-store');
      expect(h.get('cross-origin-resource-policy')).toBe('same-origin');
    });

    it('o proxy aplica a CSP de sandbox no download (e mantém a CSP normal nas outras rotas)', async () => {
      const { proxy } = await import('@/proxy');
      const csp = async (caminho: string) => (await proxy(requisicao(caminho, 'GET', 'consulta'))).headers.get('content-security-policy');
      expect(await csp(`/api/documentos/${NAO_EXISTE}/arquivo`)).toBe("sandbox; default-src 'none'");
      expect(await csp(`/api/documentos/${NAO_EXISTE}`)).toMatch(/script-src 'self' 'nonce-/);
      expect(await csp('/dashboard')).toMatch(/script-src 'self' 'nonce-/);
    });

    it('Content-Disposition nunca deixa passar aspas, quebras de linha ou ponto e vírgula', () => {
      const v = contentDisposition('a"b\r\nSet-Cookie: x=1;c%d\\e/ção.pdf');
      expect(v).not.toMatch(/[\r\n]/);
      const reserva = v.match(/filename="([^"]*)"/)?.[1] ?? '';
      expect(reserva).toMatch(/^[\x20-\x7e]+$/);
      expect(reserva).not.toMatch(/[";\\/%]/);
      expect(decodeURIComponent(v.split("filename*=UTF-8''")[1])).toBe('a"b\r\nSet-Cookie: x=1;c%d\\e/ção.pdf');
      expect(contentDisposition('ção.pdf')).toContain('filename="cao.pdf"');
    });

    it('conteúdo corrompido no banco: 500 genérico, nenhum byte entregue', async () => {
      const d = await novo({ titulo: 'Vai corromper' });
      // Simula corrupção fora da aplicação: desliga a trava de imutabilidade só nesta transação.
      await banco.transaction(async (tx) => {
        await tx.execute(orm.sql`ALTER TABLE documentos_conteudo DISABLE TRIGGER documentos_conteudo_conferir`);
        const alterado = Buffer.from(PDF); alterado[alterado.length - 2] ^= 0xff;
        await tx.update(schema.documentosConteudo).set({ dados: alterado }).where(orm.eq(schema.documentosConteudo.documentoId, d.id));
        await tx.execute(orm.sql`ALTER TABLE documentos_conteudo ENABLE TRIGGER documentos_conteudo_conferir`);
      });
      const original = console.error;
      const registros: unknown[] = [];
      console.error = (...a: unknown[]) => { registros.push(a); };
      try {
        const r = await baixar('admin', d.id);
        expect(r.status).toBe(500);
        expect(r.headers.get('content-disposition')).toBeNull();
        expect((await r.json()).erro).toMatch(/administrador/);
      } finally { console.error = original; }
      expect(JSON.stringify(registros)).toContain(d.id);
    });
  });

  describe('7. Exclusão de quem tem documentos (409, não 500)', () => {
    it('usina com documentos: 409 com mensagem clara, nada apagado', async () => {
      const sufixo = randomBytes(3).toString('hex');
      const [u] = await banco.insert(schema.usinas).values({ nome: `Usina com doc ${sufixo}`, localizacao: 'Teste, PE', capacidadeKwp: 5, status: 'ativa' }).returning();
      ids.usinas.push(u.id);
      const d = await novo({ usinaId: u.id });
      const r = await usinaRota.DELETE(requisicao(`/api/usinas/${u.id}`, 'DELETE', 'admin'), ctx(u.id));
      expect(r.status).toBe(409);
      expect((await r.json()).erro).toBe('Exclua antes os documentos desta usina (ou apenas inative-a)');
      expect(await metadadosDe(d.id)).toBeTruthy();
    });

    it('regressão: banco SEM a tabela documentos (0003 pendente) continua excluindo usinas como antes', async () => {
      // Simula o banco principal antes da 0003: as tabelas saem do caminho só durante este teste.
      const renomear = (pares: [string, string][]) => banco.transaction(async (tx) => {
        for (const [de, para] of pares) await tx.execute(orm.sql.raw(`ALTER TABLE "${de}" RENAME TO "${para}"`));
      });
      const sufixo = randomBytes(3).toString('hex');
      const [livre, comLicenca] = await banco.insert(schema.usinas).values([
        { nome: `Usina sem 0003 livre ${sufixo}`, localizacao: 'Teste, PE', capacidadeKwp: 5, status: 'ativa' },
        { nome: `Usina sem 0003 lic ${sufixo}`, localizacao: 'Teste, PE', capacidadeKwp: 5, status: 'ativa' },
      ]).returning();
      ids.usinas.push(livre.id, comLicenca.id);
      await banco.insert(schema.licencas).values({ usinaId: comLicenca.id, tipo: 'Licença de Operação', emissor: 'Órgão', numero: `LO-${sufixo}`, dataValidade: '2031-01-01' });
      await renomear([['documentos_conteudo', 'zz_lote14_conteudo'], ['documentos', 'zz_lote14_documentos']]);
      try {
        const [{ tabela }] = (await banco.execute<{ tabela: string | null }>(orm.sql`SELECT to_regclass('public.documentos')::text AS tabela`)).rows;
        expect(tabela).toBeNull();
        const r = await usinaRota.DELETE(requisicao(`/api/usinas/${livre.id}`, 'DELETE', 'admin'), ctx(livre.id));
        expect(r.status).toBe(200);
        expect((await banco.select().from(schema.usinas).where(orm.eq(schema.usinas.id, livre.id)))).toHaveLength(0);
        const bloqueada = await usinaRota.DELETE(requisicao(`/api/usinas/${comLicenca.id}`, 'DELETE', 'admin'), ctx(comLicenca.id));
        expect(bloqueada.status).toBe(409);
        expect((await bloqueada.json()).erro).toBe('Exclua antes as licenças e manutenções desta usina (ou apenas inative-a)');
      } finally {
        await renomear([['zz_lote14_documentos', 'documentos'], ['zz_lote14_conteudo', 'documentos_conteudo']]);
      }
    });

    it('licença com documentos (chave estrangeira, 23503 ou 23001): 409 citando documentos', async () => {
      const [l] = await banco.insert(schema.licencas).values({ usinaId: usinaA, tipo: 'Licença de Instalação', emissor: 'Órgão', numero: `LI-${randomBytes(3).toString('hex')}`, dataValidade: '2031-01-01' }).returning();
      await novo({ licencaId: l.id });
      const r = await licencaRota.DELETE(requisicao(`/api/licencas/${l.id}`, 'DELETE', 'admin'), ctx(l.id));
      expect(r.status).toBe(409);
      expect((await r.json()).erro).toBe('Exclua antes os documentos desta licença');
    });

    it('condicionante com documentos: 409 citando documentos', async () => {
      const [c] = await banco.insert(schema.condicionantes).values({
        licencaId: licencaA, codigo: `DX-${randomBytes(3).toString('hex')}`, descricao: 'Relatório', categoria: 'relatorio', responsavel: 'Equipe',
        periodicidade: 'anual', prazoInicial: '2027-01-01', prazo: '2027-01-01',
      }).returning();
      await novo({ licencaId: licencaA, condicionanteId: c.id });
      const r = await condicionanteRota.DELETE(requisicao(`/api/condicionantes/${c.id}`, 'DELETE', 'admin'), ctx(c.id));
      expect(r.status).toBe(409);
      expect((await r.json()).erro).toBe('Exclua antes os documentos desta condicionante');
    });
  });
});
