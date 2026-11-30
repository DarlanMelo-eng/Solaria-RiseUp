import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectarTipo, TAMANHO_MAXIMO_DOCUMENTO } from '@/backend/lib/armazenamento';
import { MIMES_DOCUMENTO, tipoDocumentoEnum } from '@/backend/lib/db/schema';
import { ApiError, api, atualizarCacheDocumentos, baixarDocumento } from '@/frontend/hooks/useApi';
import { DocumentosView } from '@/frontend/components/documentos-view';
import type { Condicionante, DadosOperacionais, Documento, Licenca, Papel, Sessao, Usina } from '@/shared/types/solar';
import {
  criarConferenciaArquivo, detectarFormato, ERRO_LEITURA_ARQUIVO, filtrarDocumentos, formatarTamanho, situacaoValidade, vinculoInicial, type FiltrosDocumento, ROTULO_FORMATO, sugerirTitulo, TAMANHO_MAXIMO_ARQUIVO, TIPOS_DOCUMENTO, validarArquivo,
} from '@/shared/utils/documentos';

/*
 * Interface de documentos (Lote 15), sem banco: regras do navegador alinhadas às do servidor,
 * envio multipart e download pela api, e a tela renderizada com dados reais de cada perfil.
 * As rotas da API e o banco estão cobertos em documentos-api.test.ts (Lote 14).
 */

const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
const HTML = new TextEncoder().encode('<html><script>alert(1)</script>');

afterEach(() => { vi.unstubAllGlobals(); });

describe('Documentos no navegador: mesmas regras do servidor', () => {
  it('limite, formatos e tipos são os mesmos do servidor e do banco', () => {
    expect(TAMANHO_MAXIMO_ARQUIVO).toBe(TAMANHO_MAXIMO_DOCUMENTO);
    expect(Object.keys(ROTULO_FORMATO).sort()).toEqual([...MIMES_DOCUMENTO].sort());
    expect([...TIPOS_DOCUMENTO]).toEqual(tipoDocumentoEnum.enumValues);
  });

  it('detecta o formato pelos primeiros bytes, igual ao servidor', () => {
    for (const amostra of [PDF, PNG, JPEG, HTML, new Uint8Array(0), new Uint8Array([0x25, 0x50])]) {
      expect(detectarFormato(amostra)).toBe(detectarTipo(amostra));
    }
    expect(detectarFormato(PNG)).toBe('image/png');
  });

  it('validarArquivo avisa antes do envio: vazio, acima de 8 MB e conteúdo que não é PDF/PNG/JPEG', async () => {
    expect(await validarArquivo(new Blob([]))).toMatch(/vazio/);
    expect(await validarArquivo(new Blob([new Uint8Array(TAMANHO_MAXIMO_ARQUIVO + 1)]))).toMatch(/limite é 8 MB/);
    expect(await validarArquivo(new Blob([HTML], { type: 'application/pdf' }))).toMatch(/PDF, PNG ou JPEG/);
    const limite = new Uint8Array(TAMANHO_MAXIMO_ARQUIVO); limite.set(PDF);
    expect(await validarArquivo(new Blob([limite]))).toBeNull();
    expect(await validarArquivo(new Blob([JPEG], { type: 'text/plain' }))).toBeNull();
  });

  it('tamanho legível e título sugerido a partir do nome do arquivo', () => {
    expect(formatarTamanho(512)).toBe('512 B');
    expect(formatarTamanho(2048)).toBe('2 KB');
    expect(formatarTamanho(TAMANHO_MAXIMO_ARQUIVO)).toBe('8 MB');
    expect(formatarTamanho(1.5 * 1024 * 1024)).toBe('1,5 MB');
    expect(sugerirTitulo('laudo_termografia-2026.pdf')).toBe('laudo termografia 2026');
  });
});

const doc = (p: Partial<Documento> & { id: string }): Documento => ({
  usinaId: 'u1', titulo: 'Documento', tipo: 'outro', nomeArquivo: 'arquivo.pdf', mime: 'application/pdf', tamanhoBytes: 1000,
  sha256: 'a'.repeat(64), enviadoPor: 'p1', enviadoPorNome: 'Ana', criadoEm: '2026-11-01T10:00:00.000Z', atualizadoEm: '2026-11-01T10:00:00.000Z', ...p,
});

describe('Filtros da lista de documentos', () => {
  const lista = [
    doc({ id: '1', titulo: 'LO principal', tipo: 'licenca', licencaId: 'l1', criadoEm: '2026-11-03T10:00:00.000Z' }),
    doc({ id: '2', titulo: 'Comprovante C-01', tipo: 'comprovante', licencaId: 'l1', condicionanteId: 'c1', criadoEm: '2026-11-05T10:00:00.000Z' }),
    doc({ id: '3', titulo: 'Foto do inversor', usinaId: 'u2', mime: 'image/png', nomeArquivo: 'inversor.png', enviadoPorNome: 'Bruno' }),
  ];
  const vazio: FiltrosDocumento = { busca: '', tipo: '', usinaId: '', licencaId: '', condicionanteId: '' };
  const ids = (f: Partial<FiltrosDocumento>, nome?: (d: Documento) => string) => filtrarDocumentos(lista, { ...vazio, ...f }, nome).map((d) => d.id);

  it('mais recentes primeiro e cada filtro restringe pelo vínculo', () => {
    expect(ids({})).toEqual(['2', '1', '3']);
    expect(ids({ usinaId: 'u1' })).toEqual(['2', '1']);
    expect(ids({ licencaId: 'l1' })).toEqual(['2', '1']);
    expect(ids({ condicionanteId: 'c1' })).toEqual(['2']);
    expect(ids({ tipo: 'licenca' })).toEqual(['1']);
  });
  it('a busca olha título, nome do arquivo, quem enviou e o vínculo, sem diferenciar maiúsculas', () => {
    expect(ids({ busca: 'INVERSOR.PNG' })).toEqual(['3']);
    expect(ids({ busca: 'bruno' })).toEqual(['3']);
    expect(ids({ busca: 'LO-55' }, (d) => (d.licencaId ? 'LO-55' : ''))).toEqual(['2', '1']);
  });
});

/** Respostas falsas para o fetch, sem rede. */
function stubFetch(resposta: Response) {
  const chamadas: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => { chamadas.push({ url, init }); return resposta; }));
  return chamadas;
}
function stubJanela() {
  const replace = vi.fn();
  vi.stubGlobal('window', { location: { origin: 'http://localhost:3000', pathname: '/documentos', search: '?licenca=x', replace } });
  return replace;
}

describe('api(): envio de arquivo e sessão expirada', () => {
  it('FormData vai como multipart (sem forçar JSON); JSON continua JSON', async () => {
    const chamadas = stubFetch(new Response('{}', { status: 201 }));
    const form = new FormData();
    form.set('arquivo', new Blob([PDF]), 'a.pdf');
    await api('/api/documentos', { method: 'POST', body: form });
    expect(new Headers(chamadas[0].init.headers).has('Content-Type')).toBe(false);
    expect(chamadas[0].init.body).toBe(form);
    await api('/api/documentos/1', { method: 'PATCH', json: { titulo: 'x' } });
    expect(new Headers(chamadas[1].init.headers).get('Content-Type')).toBe('application/json');
  });

  it('erro de campo do servidor chega como ApiError com detalhes (vão para o formulário)', async () => {
    stubFetch(new Response(JSON.stringify({ erro: 'O arquivo passa de 8 MB', detalhes: { arquivo: 'O arquivo passa de 8 MB' } }), { status: 413 }));
    const e = await api('/api/documentos', { method: 'POST', body: new FormData() }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ status: 413, detalhes: { arquivo: 'O arquivo passa de 8 MB' } });
  });

  it('sessão expirada durante o envio: volta ao login guardando a página atual', async () => {
    stubFetch(new Response(JSON.stringify({ erro: 'Não autenticado' }), { status: 401 }));
    const replace = stubJanela();
    await expect(api('/api/documentos', { method: 'POST', body: new FormData() })).rejects.toMatchObject({ status: 401 });
    expect(String(replace.mock.calls[0][0])).toBe('http://localhost:3000/login?next=%2Fdocumentos%3Flicenca%3Dx');
  });

  it('download: sessão expirada volta ao login; arquivo que não confere mostra a mensagem do servidor', async () => {
    stubFetch(new Response(null, { status: 401 }));
    const replace = stubJanela();
    await expect(baixarDocumento({ id: '1', nomeArquivo: 'a.pdf' })).rejects.toMatchObject({ status: 401 });
    expect(replace).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
    const chamadas = stubFetch(new Response(JSON.stringify({ erro: 'Não foi possível entregar este arquivo. Avise o administrador' }), { status: 500 }));
    await expect(baixarDocumento({ id: 'abc', nomeArquivo: 'a.pdf' })).rejects.toMatchObject({ status: 500, message: /administrador/ });
    expect(chamadas[0].url).toBe('/api/documentos/abc/arquivo');
  });
});

describe('Tela de documentos por perfil (renderizada com os dados das consultas)', () => {
  const usinas: Usina[] = [
    { id: 'u1', nome: 'Usina Ativa', localizacao: 'Recife, PE', capacidadeKwp: 10, status: 'ativa' },
    { id: 'u2', nome: 'Usina Parada', localizacao: 'Caruaru, PE', capacidadeKwp: 5, status: 'inativa' },
  ];
  const licencas: Licenca[] = [{ id: 'l1', usinaId: 'u1', tipo: 'Licença de Operação Ambiental', emissor: 'Órgão', numero: 'LO-55', dataValidade: '2030-01-01' }];
  const condicionantes: Condicionante[] = [];
  const documentos = [
    doc({ id: 'd1', titulo: 'Laudo da ativa', licencaId: 'l1', validade: '2020-01-01' }),
    doc({ id: 'd2', titulo: 'Arquivo da parada', usinaId: 'u2' }),
  ];
  function renderizar(papel: Papel, usinaId?: string, lista: Documento[] = documentos) {
    const qc = new QueryClient();
    const dados: DadosOperacionais = { usinas, licencas, manutencoes: [], condicionantes };
    qc.setQueryData(['dados'], dados);
    qc.setQueryData(['documentos'], lista);
    qc.setQueryData<Sessao>(['sessao'], { email: 'x@y.z', nome: 'Pessoa', papel });
    return renderToStaticMarkup(createElement(QueryClientProvider, { client: qc }, createElement(DocumentosView, { usinaId })));
  }

  it('consulta: vê e baixa, mas não envia, não edita e não exclui', () => {
    const html = renderizar('consulta');
    expect(html).toContain('Laudo da ativa');
    expect(html).toContain('aria-label="Baixar Laudo da ativa"');
    expect(html).not.toContain('Enviar documento');
    expect(html).not.toContain('Editar Laudo da ativa');
    expect(html).not.toContain('Excluir Laudo da ativa');
  });

  it('gestor: envia, edita e exclui só na usina ativa; a usina inativa fica somente leitura', () => {
    const html = renderizar('gestor');
    expect(html).toContain('Enviar documento');
    expect(html).toContain('aria-label="Editar Laudo da ativa"');
    expect(html).toContain('aria-label="Excluir Laudo da ativa"');
    expect(html).toContain('aria-label="Baixar Arquivo da parada"');
    expect(html).not.toContain('Editar Arquivo da parada');
    expect(html).not.toContain('Excluir Arquivo da parada');
  });

  it('mostra nome, formato, tamanho, vínculo e validade vencida, sem nenhum conteúdo binário', () => {
    const html = renderizar('admin');
    expect(html).toContain('arquivo.pdf');
    expect(html).toContain('PDF · 1000 B');
    expect(html).toContain('Licença de Operação Ambiental · LO-55');
    expect(html).toContain('Vencida');
    expect(html).not.toMatch(/sha256|base64|%PDF/);
  });

  it('aba da usina: só os documentos dela; usina inativa sem botão de envio; lista vazia com orientação', () => {
    const daAtiva = renderizar('admin', 'u1');
    expect(daAtiva).toContain('Laudo da ativa');
    expect(daAtiva).not.toContain('Arquivo da parada');
    expect(renderizar('admin', 'u2')).not.toContain('Enviar documento');
    const vazia = renderizar('gestor', 'u1', []);
    expect(vazia).toContain('Nenhum documento enviado');
    expect(vazia).toContain('PDF, PNG ou JPEG (até 8 MB)');
  });
});

describe('Lote 16: correções do Lote 15 (regressão)', () => {
  it('vínculo inicial do envio: licença de usina inativa não entra escondida no formulário', () => {
    const ativas = [{ id: 'u1' }];
    const licencas = [{ id: 'l1', usinaId: 'u1' }, { id: 'l2', usinaId: 'u2' }];
    const conds = [{ id: 'c1', licencaId: 'l1' }, { id: 'c2', licencaId: 'l2' }];
    // Atalho de uma licença da usina INATIVA u2: nada pré-preenchido.
    expect(vinculoInicial({ licencaId: 'l2', condicionanteId: 'c2' }, ativas, licencas, conds)).toEqual({});
    expect(vinculoInicial({ usinaId: 'u2', licencaId: 'l2' }, ativas, licencas, conds)).toEqual({});
    // Licença ativa: usina deduzida da licença; condicionante de outra licença é descartada.
    expect(vinculoInicial({ licencaId: 'l1', condicionanteId: 'c1' }, ativas, licencas, conds)).toEqual({ usinaId: 'u1', licencaId: 'l1', condicionanteId: 'c1' });
    expect(vinculoInicial({ licencaId: 'l1', condicionanteId: 'c2' }, ativas, licencas, conds)).toEqual({ usinaId: 'u1', licencaId: 'l1' });
    // Licença de outra usina que a filtrada: fica só a usina.
    expect(vinculoInicial({ usinaId: 'u1', licencaId: 'l2' }, ativas, licencas, conds)).toEqual({ usinaId: 'u1' });
  });

  it('seleção rápida de arquivos: a conferência antiga que termina depois NÃO vale', async () => {
    const pendentes = new Map<Blob, (r: string | null) => void>();
    const c = criarConferenciaArquivo((b) => new Promise((resolver) => pendentes.set(b, resolver)));
    const lento = new Blob(['a']);
    const rapido = new Blob(['b']);
    const r1 = c.conferir(lento);
    const r2 = c.conferir(rapido);
    pendentes.get(rapido)!(null);
    pendentes.get(lento)!('Envie um PDF, PNG ou JPEG');
    expect(await r2).toEqual({ atual: true, problema: null });
    expect(await r1).toEqual({ atual: false, problema: 'Envie um PDF, PNG ou JPEG' });
    // Limpar a seleção também invalida o que estava em andamento.
    const r3 = c.conferir(lento);
    c.descartar();
    pendentes.get(lento)!(null);
    expect((await r3).atual).toBe(false);
  });

  it('falha de leitura do arquivo vira mensagem no campo (sem erro sem tratamento)', async () => {
    const ilegivel = { size: 100, slice: () => ({ arrayBuffer: () => Promise.reject(new DOMException('NotReadableError')) }) } as unknown as Blob;
    await expect(validarArquivo(ilegivel)).resolves.toBe(ERRO_LEITURA_ARQUIVO);
  });

  it('falha de rede (ou arquivo ilegível no envio): ApiError em português, status 0', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    const e = await api('/api/documentos', { method: 'POST', body: new FormData() }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ status: 0, message: /Não foi possível concluir a operação/ });
    await expect(baixarDocumento({ id: '1', nomeArquivo: 'a.pdf' })).rejects.toMatchObject({ status: 0 });
  });

  it('cache: envio confirmado enquanto a lista ainda carrega não some da tela', async () => {
    const qc = new QueryClient();
    let leituras = 0;
    let servidor: Documento[] = [];
    let liberar: () => void = () => {};
    // 1ª leitura começa ANTES do envio e responde a lista antiga, devagar.
    const queryFn = () => {
      leituras++;
      const instantanea = [...servidor];
      return leituras === 1 ? new Promise<Documento[]>((r) => { liberar = () => r(instantanea); }) : Promise.resolve(instantanea);
    };
    // A tela de documentos montada (observador), como no navegador: dispara a 1ª leitura.
    const tela = new QueryObserver(qc, { queryKey: ['documentos'], queryFn });
    const parar = tela.subscribe(() => undefined);
    expect(leituras).toBe(1);
    // O envio termina no servidor e o cache é atualizado.
    const novo = doc({ id: 'novo', titulo: 'Recém-enviado' });
    servidor = [novo];
    await atualizarCacheDocumentos(qc, (lista) => [...lista, novo]);
    liberar(); // a resposta antiga chega tarde: foi cancelada e não pode sobrescrever
    await new Promise((r) => setTimeout(r, 0));
    expect(qc.getQueryData<Documento[]>(['documentos'])?.map((d) => d.id)).toEqual(['novo']);
    expect(leituras).toBe(2);
    parar();
  });

  it('cache: com a lista já carregada, aplica o resultado sem buscar de novo', async () => {
    const qc = new QueryClient();
    let leituras = 0;
    const opcoes = { queryKey: ['documentos'], staleTime: Infinity, queryFn: async () => { leituras++; return [doc({ id: 'a' })]; } };
    await qc.fetchQuery(opcoes);
    const tela = new QueryObserver(qc, opcoes);
    const parar = tela.subscribe(() => undefined);
    try {
      await atualizarCacheDocumentos(qc, (lista) => lista.filter((d) => d.id !== 'a'));
      await new Promise((r) => setTimeout(r, 0));
      expect(qc.getQueryData(['documentos'])).toEqual([]);
      expect(leituras).toBe(1);
    } finally { parar(); qc.clear(); }
  });

  it('filtro de validade usa o mesmo critério dos alertas (15 dias, hoje = a vencer)', () => {
    const agora = new Date(2026, 10, 26, 12);
    expect(situacaoValidade(undefined, agora)).toBe('sem_validade');
    expect(situacaoValidade('2026-11-25', agora)).toBe('vencida');
    expect(situacaoValidade('2026-11-26', agora)).toBe('a_vencer');
    expect(situacaoValidade('2026-12-11', agora)).toBe('a_vencer');
    expect(situacaoValidade('2026-12-12', agora)).toBe('em_dia');
    const lista = [doc({ id: 'v', validade: '2026-11-01' }), doc({ id: 's' }), doc({ id: 'b', validade: '2026-12-01' })];
    const base: FiltrosDocumento = { busca: '', tipo: '', usinaId: '', licencaId: '', condicionanteId: '' };
    expect(filtrarDocumentos(lista, { ...base, validade: 'vencida' }, undefined, agora).map((d) => d.id)).toEqual(['v']);
    expect(filtrarDocumentos(lista, { ...base, validade: 'a_vencer' }, undefined, agora).map((d) => d.id)).toEqual(['b']);
    expect(filtrarDocumentos(lista, { ...base, validade: 'sem_validade' }, undefined, agora).map((d) => d.id)).toEqual(['s']);
  });

  it('atalho de licença: a lista abre filtrada e oferece "Limpar filtros"', () => {
    const qc = new QueryClient();
    const usinas: Usina[] = [{ id: 'u1', nome: 'Usina Ativa', localizacao: 'Recife, PE', capacidadeKwp: 10, status: 'ativa' }, { id: 'u3', nome: 'Outra', localizacao: 'Recife, PE', capacidadeKwp: 1, status: 'ativa' }];
    const licencas: Licenca[] = [{ id: 'l1', usinaId: 'u1', tipo: 'LO', emissor: 'Órgão', numero: 'LO-55', dataValidade: '2030-01-01' }];
    qc.setQueryData(['dados'], { usinas, licencas, manutencoes: [], condicionantes: [] });
    qc.setQueryData(['documentos'], [doc({ id: 'x', titulo: 'Da licença', licencaId: 'l1' }), doc({ id: 'y', titulo: 'De outra usina', usinaId: 'u3' })]);
    qc.setQueryData<Sessao>(['sessao'], { email: 'x@y.z', nome: 'P', papel: 'gestor' });
    const html = renderToStaticMarkup(createElement(QueryClientProvider, { client: qc }, createElement(DocumentosView, { licencaInicial: 'l1' })));
    expect(html).toContain('Da licença');
    expect(html).not.toContain('De outra usina');
    expect(html).toContain('Limpar filtros');
  });
});
