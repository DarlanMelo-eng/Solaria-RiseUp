import { readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { aplicarConfirmado } from '@/frontend/hooks/useApi';
import { meioDia } from '@/frontend/hooks/useAlertas';
import { _paraTestes } from '@/frontend/hooks/useHoje';
import { LicencasView } from '@/frontend/components/licencas-view';
import { ManutencoesView } from '@/frontend/components/manutencoes-view';
import type { Condicionante, Documento, Licenca, Manutencao, Sessao, Usina } from '@/shared/types/solar';
import { montarAlertas } from '@/shared/utils/alertas';
import { filtrarCondicionantes, resumirCondicionantes } from '@/shared/utils/condicionantes';
import { diasAte, hojeISO } from '@/shared/utils/datas';
import { filtrarDocumentos } from '@/shared/utils/documentos';

/*
 * Lote 17: estabilidade. Cache após mutações, virada do dia, escopo "só usinas ativas" nos filtros de
 * pendência e travas contra regressões de produção (CSP com nonce) e de requisições inúteis (prefetch).
 */

const esperar = (ms = 0) => new Promise((r) => setTimeout(r, ms));

/** Uma "tela" montada (observador) e um servidor que responde devagar só na leitura escolhida. */
function cenario(inicial: { ids: string[] }, lenta: number) {
  const qc = new QueryClient();
  let servidor = structuredClone(inicial);
  let leituras = 0;
  let liberar: () => void = () => {};
  const queryFn = () => {
    leituras++;
    const foto = structuredClone(servidor);
    return leituras === lenta ? new Promise<typeof inicial>((r) => { liberar = () => r(foto); }) : Promise.resolve(foto);
  };
  const tela = new QueryObserver(qc, { queryKey: ['dados'], queryFn });
  const parar = tela.subscribe(() => undefined);
  return {
    qc, parar,
    leituras: () => leituras,
    liberar: () => liberar(),
    servidor: (novo: { ids: string[] }) => { servidor = novo; },
    ids: () => qc.getQueryData<{ ids: string[] }>(['dados'])?.ids,
  };
}

describe('Cache: alteração confirmada nunca é apagada por uma leitura antiga', () => {
  it('cadastro durante a revalidação: a resposta antiga é descartada e uma nova leitura confirma', async () => {
    const c = cenario({ ids: ['a'] }, 2);
    await esperar();
    void c.qc.refetchQueries({ queryKey: ['dados'] }); // "Atualizar dados": leitura lenta começa
    c.servidor({ ids: ['a', 'nova'] });
    await aplicarConfirmado<{ ids: string[] }>(c.qc, ['dados'], (d) => ({ ids: [...d.ids, 'nova'] }));
    expect(c.ids()).toEqual(['a', 'nova']);
    c.liberar(); await esperar(10);
    expect(c.ids()).toEqual(['a', 'nova']);
    expect(c.leituras()).toBe(3); // a cancelada foi substituída por uma leitura que já vê o cadastro
    c.parar();
  });

  it('edição e exclusão durante a revalidação', async () => {
    const c = cenario({ ids: ['a', 'b', 'c'] }, 2);
    await esperar();
    void c.qc.refetchQueries({ queryKey: ['dados'] });
    c.servidor({ ids: ['a', 'B'] });
    await aplicarConfirmado<{ ids: string[] }>(c.qc, ['dados'], (d) => ({ ids: d.ids.map((x) => (x === 'b' ? 'B' : x)) }));
    await aplicarConfirmado<{ ids: string[] }>(c.qc, ['dados'], (d) => ({ ids: d.ids.filter((x) => x !== 'c') }));
    c.liberar(); await esperar(10);
    expect(c.ids()).toEqual(['a', 'B']);
    c.parar();
  });

  it('várias operações ao mesmo tempo: todas entram', async () => {
    const c = cenario({ ids: [] }, 99);
    await esperar();
    await Promise.all(['x', 'y', 'z'].map((id) => aplicarConfirmado<{ ids: string[] }>(c.qc, ['dados'], (d) => ({ ids: [...d.ids, id] }))));
    expect(c.ids()?.sort()).toEqual(['x', 'y', 'z']);
    c.parar();
  });

  it('sem leitura em andamento: aplica e NÃO faz requisição a mais', async () => {
    const c = cenario({ ids: ['a'] }, 99);
    await esperar();
    const antes = c.leituras();
    await aplicarConfirmado<{ ids: string[] }>(c.qc, ['dados'], (d) => ({ ids: [...d.ids, 'b'] }));
    await esperar(10);
    expect(c.ids()).toEqual(['a', 'b']);
    expect(c.leituras()).toBe(antes);
    c.parar();
  });
});

describe('Virada do dia', () => {
  it('o temporizador dispara logo depois da próxima meia-noite (hora local)', () => {
    expect(_paraTestes.msAteAmanha(new Date(2026, 11, 3, 23, 59, 0))).toBe(61_000);
    expect(_paraTestes.msAteAmanha(new Date(2026, 11, 4, 0, 0, 0))).toBe(86_401_000);
  });
  it('meioDia(hoje) dá o mesmo dia para o cálculo de prazos; ao virar o dia, "vence amanhã" vira "vence hoje"', () => {
    expect(hojeISO(meioDia('2026-12-03'))).toBe('2026-12-03');
    expect(diasAte('2026-12-04', meioDia('2026-12-03'))).toBe(1);
    expect(diasAte('2026-12-04', meioDia('2026-12-04'))).toBe(0);
    const usinas: Usina[] = [{ id: 'u', nome: 'U', localizacao: 'Recife, PE', capacidadeKwp: 1, status: 'ativa' }];
    const m: Manutencao = { id: 'm', usinaId: 'u', titulo: 'T', responsavel: 'E', prazo: '2026-12-03', prioridade: 'baixa', status: 'pendente' };
    const f = { usinas, licencas: [], manutencoes: [m], condicionantes: [], documentos: [] };
    expect(montarAlertas(f, meioDia('2026-12-03'))[0].gravidade).toBe('atencao');
    expect(montarAlertas(f, meioDia('2026-12-04'))[0].gravidade).toBe('critica');
  });
});

describe('Filtros de pendência: só usinas ativas (como os indicadores); "Todas" mostra o histórico', () => {
  const usinas: Usina[] = [
    { id: 'u1', nome: 'Ativa', localizacao: 'Recife, PE', capacidadeKwp: 1, status: 'ativa' },
    { id: 'u2', nome: 'Parada', localizacao: 'Recife, PE', capacidadeKwp: 1, status: 'inativa' },
  ];
  const usinasPorId = new Map(usinas.map((u) => [u.id, u]));
  const licencas: Licenca[] = [
    { id: 'l1', usinaId: 'u1', tipo: 'LO', emissor: 'E', numero: 'ATIVA-1', dataValidade: '2020-01-01' },
    { id: 'l2', usinaId: 'u2', tipo: 'LO', emissor: 'E', numero: 'PARADA-1', dataValidade: '2020-01-01' },
  ];
  const licencasPorId = new Map(licencas.map((l) => [l.id, l]));
  const cond = (id: string, licencaId: string): Condicionante => ({
    id, licencaId, codigo: id, descricao: 'd', categoria: 'outro', responsavel: 'r', periodicidade: 'unica',
    prazoInicial: '2020-01-01', prazo: '2020-01-01', calendario: 1, ciclo: 0, status: 'pendente', criadoEm: '', atualizadoEm: '',
  });
  const conds = [cond('ca', 'l1'), cond('cp', 'l2')];

  it('condicionantes: "vencida" e "acompanhadas" excluem a usina inativa; "Todas" não; resumo idem', () => {
    const ids = (situacao: '' | 'vencida' | 'acompanhadas') => filtrarCondicionantes(conds, { situacao }, licencasPorId, usinasPorId).map((c) => c.id);
    expect(ids('vencida')).toEqual(['ca']);
    expect(ids('acompanhadas')).toEqual(['ca']);
    expect(ids('').sort()).toEqual(['ca', 'cp']);
    const r = resumirCondicionantes(conds, new Date(), (c) => usinasPorId.get(licencasPorId.get(c.licencaId)!.usinaId)!.status === 'ativa');
    expect(r).toMatchObject({ total: 2, vencidas: 1 });
  });

  it('condicionantes em dia: contador e filtro excluem usina inativa', () => {
    const futuras = conds.map(c => ({ ...c, prazo: '2030-01-01', prazoInicial: '2030-01-01' }));
    const agora = meioDia('2026-11-26');
    expect(filtrarCondicionantes(futuras, { situacao: 'em_dia' }, licencasPorId, usinasPorId, agora).map(c => c.id)).toEqual(['ca']);
    expect(filtrarCondicionantes(futuras, {}, licencasPorId, usinasPorId, agora)).toHaveLength(2);
  });

  it('documentos: validade vencida exclui a usina inativa; sem filtro de validade, aparece', () => {
    const doc = (id: string, usinaId: string): Documento => ({
      id, usinaId, titulo: id, tipo: 'laudo', nomeArquivo: 'a.pdf', mime: 'application/pdf', tamanhoBytes: 1, sha256: 'a'.repeat(64),
      validade: '2020-01-01', enviadoPor: 'p', enviadoPorNome: 'P', criadoEm: '', atualizadoEm: '',
    });
    const base = { busca: '', tipo: '' as const, usinaId: '', licencaId: '', condicionanteId: '', usinasInativas: new Set(['u2']) };
    const lista = [doc('da', 'u1'), doc('dp', 'u2')];
    expect(filtrarDocumentos(lista, { ...base, validade: 'vencida' }).map((d) => d.id)).toEqual(['da']);
    expect(filtrarDocumentos(lista, base).map((d) => d.id).sort()).toEqual(['da', 'dp']);
  });

  function renderizar(el: ReturnType<typeof createElement>, manutencoes: Manutencao[] = []) {
    const qc = new QueryClient();
    qc.setQueryData(['dados'], { usinas, licencas, manutencoes, condicionantes: [] });
    qc.setQueryData<Sessao>(['sessao'], { email: 'a@b.c', nome: 'A', papel: 'consulta' });
    return renderToStaticMarkup(createElement(QueryClientProvider, { client: qc }, el));
  }
  it('licenças: "Expiradas" mostra só a da usina ativa e avisa; "Todas" mostra as duas; indicador conta 1', () => {
    const expiradas = renderizar(createElement(LicencasView, { statusInicial: 'expirada' }));
    expect(expiradas).toContain('ATIVA-1');
    expect(expiradas).not.toContain('PARADA-1');
    expect(expiradas).toContain('só de usinas ativas');
    // Lote 18: o indicador virou a contagem dentro do segmento "Expiradas" do filtro (antes, um cartão).
    expect(expiradas).toMatch(/Expiradas<span[^>]*>1<\/span>/);
    const todas = renderizar(createElement(LicencasView, { statusInicial: 'todas' }));
    expect(todas).toContain('ATIVA-1');
    expect(todas).toContain('PARADA-1');
  });
  it('manutenções: "Atrasadas" mostra só a da usina ativa; "Todas" mostra as duas', () => {
    const m = (id: string, usinaId: string): Manutencao => ({ id, usinaId, titulo: `Serviço ${id}`, responsavel: 'E', prazo: '2020-01-01', prioridade: 'alta', status: 'pendente' });
    const lista = [m('ativa', 'u1'), m('parada', 'u2')];
    const atrasadas = renderizar(createElement(ManutencoesView, { situacaoInicial: 'atrasadas' }), lista);
    expect(atrasadas).toContain('Serviço ativa');
    expect(atrasadas).not.toContain('Serviço parada');
    const todas = renderizar(createElement(ManutencoesView, { situacaoInicial: 'todas' }), lista);
    expect(todas).toContain('Serviço parada');
  });
});

describe('Travas contra regressões de produção', () => {
  const ler = (f: string) => readFileSync(path.resolve(__dirname, '..', f), 'utf8');
  it('layout raiz renderiza por requisição: sem isso a CSP com nonce bloqueia os scripts das páginas estáticas em produção', () => {
    expect(ler('app/layout.tsx')).toMatch(/await connection\(\)/);
    expect(ler('proxy.ts')).toMatch(/'nonce-\$\{nonce\}' 'strict-dynamic'/);
  });
  it('área logada: todo Link declara prefetch (menu completo; demais desligado)', () => {
    for (const f of ['frontend/components/shell.tsx', 'app/(app)/dashboard/page.tsx', 'app/(app)/alertas/page.tsx', 'frontend/components/licencas-view.tsx',
      'frontend/components/condicionantes-view.tsx', 'frontend/components/manutencoes-view.tsx', 'frontend/components/documentos-view.tsx', 'app/(app)/usinas/page.tsx', 'app/(app)/usinas/[id]/page.tsx']) {
      const fonte = ts.createSourceFile(f, ler(f), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      const invalidos: string[] = [];
      function visitar(no: ts.Node) {
        if ((ts.isJsxOpeningElement(no) || ts.isJsxSelfClosingElement(no)) && no.tagName.getText(fonte) === 'Link') {
          const prop = no.attributes.properties.find((a): a is ts.JsxAttribute => ts.isJsxAttribute(a) && a.name.getText(fonte) === 'prefetch');
          let pai: ts.Node | undefined = no.parent;
          while (pai && !ts.isFunctionDeclaration(pai)) pai = pai.parent;
          const menu = f === 'frontend/components/shell.tsx' && pai && ts.isFunctionDeclaration(pai) && pai.name?.text === 'Navegacao';
          const inicial = prop?.initializer;
          const valido = prop && (menu ? !inicial || (ts.isJsxExpression(inicial) && inicial.expression?.kind === ts.SyntaxKind.TrueKeyword)
            : inicial && ts.isJsxExpression(inicial) && inicial.expression?.kind === ts.SyntaxKind.FalseKeyword);
          if (!valido) invalidos.push(no.getText(fonte));
        }
        ts.forEachChild(no, visitar);
      }
      visitar(fonte);
      expect(invalidos, f).toEqual([]);
    }
  });
});
