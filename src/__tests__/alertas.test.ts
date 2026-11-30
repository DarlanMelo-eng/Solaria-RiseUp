import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import Dashboard from '@/app/(app)/dashboard/page';
import { HojeInicial } from '@/frontend/hooks/useHoje';
import { useAlertas } from '@/frontend/hooks/useAlertas';
import type { Condicionante, DadosOperacionais, Documento, Licenca, Manutencao, Sessao, Usina } from '@/shared/types/solar';
import { LIMITE_DOCUMENTO_DIAS, montarAlertas, resumirAlertas, type FontesAlerta } from '@/shared/utils/alertas';
import { hojeISO, LIMITE_ALERTA_DIAS, LIMITE_MANUTENCAO_DIAS } from '@/shared/utils/datas';
import { vencimentoDoCiclo } from '@/shared/utils/periodicidade';

/*
 * Lote 16: regra única de alertas (licenças, condicionantes, documentos e manutenções), usada pelo
 * dashboard, /alertas, sino, contador do menu e página da usina. Sem banco: dados em memória.
 */

const AGORA = new Date(2026, 10, 26, 10, 0, 0); // 26/11/2026, 10h, fuso local
const dia = (n: number) => {
  const d = new Date(AGORA); d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const ATIVA: Usina = { id: 'u1', nome: 'Usina Ativa', localizacao: 'Recife, PE', capacidadeKwp: 10, status: 'ativa' };
const INATIVA: Usina = { id: 'u2', nome: 'Usina Parada', localizacao: 'Caruaru, PE', capacidadeKwp: 5, status: 'inativa' };
const lic = (id: string, validade: string, usinaId = 'u1'): Licenca => ({ id, usinaId, tipo: 'LO', emissor: 'Órgão', numero: `N-${id}`, dataValidade: validade });
const man = (id: string, prazo: string, p: Partial<Manutencao> = {}): Manutencao => ({ id, usinaId: 'u1', titulo: `M ${id}`, responsavel: 'Eu', prazo, prioridade: 'media', status: 'pendente', ...p });
const cond = (id: string, prazo: string, p: Partial<Condicionante> = {}): Condicionante => ({
  id, licencaId: 'base', codigo: `C-${id}`, descricao: 'x', categoria: 'relatorio', responsavel: 'Eu', periodicidade: 'unica',
  prazoInicial: prazo, prazo, calendario: 1, ciclo: 0, status: 'pendente', criadoEm: '', atualizadoEm: '', ...p,
});
const doc = (id: string, validade: string | undefined, usinaId = 'u1'): Documento => ({
  id, usinaId, titulo: `Doc ${id}`, tipo: 'laudo', nomeArquivo: 'a.pdf', mime: 'application/pdf', tamanhoBytes: 1, sha256: 'a'.repeat(64),
  validade, enviadoPor: 'p', enviadoPorNome: 'Ana', criadoEm: '', atualizadoEm: '',
});
// Licença "base" válida (não gera alerta) para pendurar condicionantes.
const BASE = lic('base', dia(400));
const fontes = (f: Partial<FontesAlerta>): FontesAlerta => ({ usinas: [ATIVA, INATIVA], licencas: [BASE], manutencoes: [], condicionantes: [], documentos: [], ...f });
const gerar = (f: Partial<FontesAlerta>) => montarAlertas(fontes(f), AGORA);
const unico = (f: Partial<FontesAlerta>) => {
  const a = gerar(f);
  return a.length ? a[0].gravidade : 'nenhum';
};

describe('Limites de vencimento (incluindo hoje)', () => {
  it('licença: vencida = crítico; hoje e até 15 dias = atenção; 16 dias = sem alerta', () => {
    expect(unico({ licencas: [BASE, lic('l', dia(-1))] })).toBe('critica');
    expect(unico({ licencas: [BASE, lic('l', dia(0))] })).toBe('atencao');
    expect(unico({ licencas: [BASE, lic('l', dia(LIMITE_ALERTA_DIAS))] })).toBe('atencao');
    expect(unico({ licencas: [BASE, lic('l', dia(LIMITE_ALERTA_DIAS + 1))] })).toBe('nenhum');
  });
  it('condicionante: mesmo limite das licenças', () => {
    expect(unico({ condicionantes: [cond('c', dia(-1))] })).toBe('critica');
    expect(unico({ condicionantes: [cond('c', dia(0))] })).toBe('atencao');
    expect(unico({ condicionantes: [cond('c', dia(15))] })).toBe('atencao');
    expect(unico({ condicionantes: [cond('c', dia(16))] })).toBe('nenhum');
  });
  it('documento: 15 dias (decisão documentada; não havia limite próprio)', () => {
    expect(LIMITE_DOCUMENTO_DIAS).toBe(15);
    expect(unico({ documentos: [doc('d', dia(-1))] })).toBe('critica');
    expect(unico({ documentos: [doc('d', dia(0))] })).toBe('atencao');
    expect(unico({ documentos: [doc('d', dia(15))] })).toBe('atencao');
    expect(unico({ documentos: [doc('d', dia(16))] })).toBe('nenhum');
  });
  it('manutenção: atrasada = crítico; hoje e até 7 dias = atenção; 8 dias = sem alerta', () => {
    expect(unico({ manutencoes: [man('m', dia(-1))] })).toBe('critica');
    expect(unico({ manutencoes: [man('m', dia(0))] })).toBe('atencao');
    expect(unico({ manutencoes: [man('m', dia(LIMITE_MANUTENCAO_DIAS))] })).toBe('atencao');
    expect(unico({ manutencoes: [man('m', dia(LIMITE_MANUTENCAO_DIAS + 1))] })).toBe('nenhum');
  });
  it('data inválida conta como vencida (falha segura) e vem primeiro', () => {
    const a = gerar({ documentos: [doc('d', '2026-02-31')], manutencoes: [man('m', dia(-30))] });
    expect(a.map((x) => [x.tipo, x.gravidade])).toEqual([['documento', 'critica'], ['manutencao', 'critica']]);
  });
});

describe('O que NÃO gera alerta', () => {
  it('usina inativa: nenhum tipo', () => {
    const licInativa = lic('li', dia(-5), 'u2');
    expect(gerar({
      licencas: [BASE, licInativa], manutencoes: [man('m', dia(-5), { usinaId: 'u2' })],
      condicionantes: [cond('c', dia(-5), { licencaId: 'li' })], documentos: [doc('d', dia(-5), 'u2')],
    })).toEqual([]);
  });
  it('manutenção concluída, condicionante cumprida ou encerrada, documento sem validade', () => {
    expect(gerar({
      manutencoes: [man('m', dia(-5), { status: 'concluida', concluidaEm: dia(-6) })],
      condicionantes: [cond('c1', dia(-5), { status: 'cumprida' }), cond('c2', dia(-5), { status: 'encerrada' })],
      documentos: [doc('d', undefined)],
    })).toEqual([]);
  });
  it('condicionante em andamento continua gerando alerta', () => {
    expect(unico({ condicionantes: [cond('c', dia(-2), { status: 'em_andamento' })] })).toBe('critica');
  });
});

describe('Condicionantes recorrentes', () => {
  it('cumprido o período, o alerta some; volta sozinho quando o próximo vencimento se aproxima', () => {
    const inicial = dia(-1);
    const vencida = cond('r', inicial, { periodicidade: 'mensal' });
    expect(unico({ condicionantes: [vencida] })).toBe('critica');
    // Depois do cumprimento a API avança o ciclo: próximo vencimento = âncora + 1 mês.
    const proximo = vencimentoDoCiclo(inicial, 'mensal', 1);
    const cumprida = { ...vencida, ciclo: 1, prazo: proximo, ultimoCumprimentoEm: dia(0) };
    expect(gerar({ condicionantes: [cumprida] })).toEqual([]);
    // Duas semanas depois, o novo período está a menos de 15 dias: alerta de novo.
    const depois = new Date(AGORA); depois.setDate(depois.getDate() + 16);
    const a = montarAlertas(fontes({ condicionantes: [cumprida] }), depois);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ tipo: 'condicionante', gravidade: 'atencao' });
    expect(a[0].detalhe).toContain('vencimento do período');
  });
});

describe('Classificação e consistência', () => {
  const todas = gerar({
    licencas: [BASE, lic('l1', dia(3)), lic('l2', dia(-10))],
    condicionantes: [cond('c1', dia(-2)), cond('c2', dia(1))],
    documentos: [doc('d1', dia(-1)), doc('d2', dia(14)), doc('d3', undefined)],
    manutencoes: [man('m1', dia(-20)), man('m2', dia(0))],
  });
  it('críticos primeiro; depois o prazo mais urgente', () => {
    expect(todas.map((a) => `${a.gravidade}:${a.id}`)).toEqual([
      'critica:m-m1', 'critica:l-l2', 'critica:c-c1', 'critica:d-d1',
      'atencao:m-m2', 'atencao:c-c2', 'atencao:l-l1', 'atencao:d-d2',
    ]);
  });
  it('o resumo sai da mesma lista (dashboard = /alertas = sino = menu)', () => {
    const r = resumirAlertas(todas);
    expect(r).toMatchObject({ total: 8, criticos: 4, atencao: 4 });
    expect(r.porTipo).toEqual({
      licenca: { critica: 1, atencao: 1 }, condicionante: { critica: 1, atencao: 1 },
      documento: { critica: 1, atencao: 1 }, manutencao: { critica: 1, atencao: 1 },
    });
  });
  it('cada alerta leva à tela certa, já filtrada', () => {
    const href = Object.fromEntries(todas.map((a) => [a.id, a.href]));
    expect(href['c-c1']).toBe('/condicionantes?licenca=base&situacao=vencida');
    expect(href['c-c2']).toBe('/condicionantes?licenca=base&situacao=a_vencer');
    expect(href['d-d1']).toBe('/usinas/u1?aba=documentos');
    expect(href['l-l2']).toBe('/usinas/u1?aba=licencas');
    expect(href['m-m1']).toBe('/usinas/u1?aba=manutencoes');
  });
});

describe('Uma lógica só, sem dependência circular', () => {
  const ler = (f: string) => readFileSync(path.resolve(__dirname, '..', f), 'utf8');
  it('datas.ts não importa periodicidade nem alertas; periodicidade não importa alertas', () => {
    expect(ler('shared/utils/datas.ts')).not.toMatch(/from '\.\/(periodicidade|alertas)'|@\/shared\/utils\/(periodicidade|alertas)/);
    expect(ler('shared/utils/periodicidade.ts')).not.toMatch(/alertas/);
    expect(ler('shared/utils/datas.ts')).not.toMatch(/export function montarAlertas/);
  });
  it('dashboard, /alertas, sino/menu e página da usina usam o mesmo hook (nenhum calcula por conta própria)', () => {
    for (const f of ['app/(app)/dashboard/page.tsx', 'app/(app)/alertas/page.tsx', 'frontend/components/shell.tsx', 'app/(app)/usinas/[id]/page.tsx']) {
      const codigo = ler(f);
      expect(codigo, f).toContain("from '@/frontend/hooks/useAlertas'");
      expect(codigo, f).not.toMatch(/montarAlertas\(/);
    }
  });
});

describe('Dashboard: indicadores e estados', () => {
  const usinas = [ATIVA, INATIVA];
  const licencas = [BASE, lic('l1', dia(-3))];
  const condicionantes = [cond('c1', dia(-2)), cond('c2', dia(5)), cond('c3', dia(60)), cond('c4', dia(-9), { status: 'cumprida' })];
  const documentos = [doc('d1', dia(-1)), doc('d2', undefined), doc('d3', dia(-1), 'u2')];
  function renderizar(opcoes: { semDocumentos?: boolean; vazio?: boolean } = {}) {
    const qc = new QueryClient();
    const dados: DadosOperacionais = opcoes.vazio ? { usinas: [ATIVA], licencas: [], manutencoes: [], condicionantes: [] } : { usinas, licencas, manutencoes: [], condicionantes };
    qc.setQueryData(['dados'], dados);
    if (!opcoes.semDocumentos) qc.setQueryData(['documentos'], opcoes.vazio ? [] : documentos);
    qc.setQueryData(['atividades'], []);
    qc.setQueryData<Sessao>(['sessao'], { email: 'a@b.c', nome: 'Ana Souza', papel: 'gestor' });
    return renderToStaticMarkup(createElement(HojeInicial, { valor: hojeISO(AGORA) }, createElement(QueryClientProvider, { client: qc }, createElement(Dashboard))));
  }

  it('mantém alertas de manutenção quando os documentos falham', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false } } });
    const tarefa: Manutencao = { id: 'm-parcial', usinaId: ATIVA.id, titulo: 'Manutenção urgente', responsavel: 'Equipe', prazo: dia(-1), prioridade: 'alta', status: 'pendente' };
    qc.setQueryData(['dados'], { usinas: [ATIVA], licencas: [], manutencoes: [tarefa], condicionantes: [] });
    qc.getQueryCache().build(qc, { queryKey: ['documentos'] }).setState({ status: 'error', error: new Error('Documentos indisponíveis') });
    function Painel() { const resultado = useAlertas(); return createElement('div', null, String(resultado.erro), resultado.alertas.map(a => a.titulo).join(',')); }
    const html = renderToStaticMarkup(createElement(HojeInicial, { valor: hojeISO(AGORA) }, createElement(QueryClientProvider, { client: qc }, createElement(Painel))));
    expect(html).toContain('true');
    expect(html).toContain('Manutenção urgente');
  });

  it('enquanto algo carrega, NÃO diz "Tudo em dia"', () => {
    const html = renderizar({ semDocumentos: true });
    expect(html).not.toContain('Tudo em dia');
    expect(html).toContain('aria-busy="true"');
  });
  it('sem pendências: "Tudo em dia"', () => {
    expect(renderizar({ vazio: true })).toContain('Tudo em dia');
  });
  it('condicionantes e documentos com números de usinas ativas e links filtrados', () => {
    const html = renderizar();
    // 3 acompanhadas (c1, c2, c3; c4 cumprida não conta); 1 vencida (c1); 1 vencendo (c2).
    expect(html).toMatch(/Condicionantes acompanhadas.*?>3<\/p>.*?1 vencida · 1 vencendo/s);
    expect(html).toContain('href="/condicionantes?situacao=vencida"');
    // 2 documentos das usinas ativas; um com validade vencida.
    expect(html).toMatch(/Documentos.*?>2<\/p>.*?1 validade vencida · 0 vencendo/s);
    expect(html).toContain('href="/documentos?validade=vencida"');
    // Pendências consolidadas: licença + condicionantes + documento = 4 (1 licença crítica, 1+1 condicionantes, 1 documento).
    expect(html).toMatch(/3 críticas<\/span> · 1 em atenção/);
    expect(html).toContain('href="/alertas?tipo=condicionante"');
    expect(html).toContain('href="/alertas?tipo=documento"');
    expect(html).not.toContain('Tudo em dia');
  });
});
