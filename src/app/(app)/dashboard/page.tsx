'use client';
import Link from 'next/link';
import { useMemo } from 'react';
import { ChevronRight, CircleCheck, ClipboardCheck, FileText, ShieldCheck, Sun, Wrench } from 'lucide-react';
import { Card, ErroCarga, PageHeader, Skeleton, Vazio, cx } from '@/frontend/components/ui';
import { useAtividades, useDados, useDocumentos, useSessao } from '@/frontend/hooks/useApi';
import { meioDia, useAlertas } from '@/frontend/hooks/useAlertas';
import { useHoje } from '@/frontend/hooks/useHoje';
import { resumirAlertas, ROTULO_TIPO_ALERTA, type TipoAlerta } from '@/shared/utils/alertas';
import { calcularStatusLicenca, formatarCapacidade, formatarDataHora, manutencaoAtrasada } from '@/shared/utils/datas';
import { situacaoCondicionante } from '@/shared/utils/periodicidade';
import { contar } from '@/shared/utils/texto';

type Area = { chave: string; href: string; titulo: string; valor: string; detalhe: string; Icone: typeof Sun; critica: number; atencao: number; extra?: React.ReactNode };

/** Uma área de conformidade: o número, o que está pendente e o caminho para resolver. */
function LinhaArea({ area }: { area: Area }) {
  const { href, titulo, valor, detalhe, Icone, critica, atencao, extra } = area;
  const estado = critica ? 'critica' : atencao ? 'atencao' : 'ok';
  return (
    <li>
      <Link prefetch={false} href={href} className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded-xl px-3 py-3.5 transition-colors hover:bg-slate-50 sm:px-4">
        <span className={cx('row-span-2 flex size-10 items-center justify-center rounded-xl',
          estado === 'critica' ? 'bg-red-50 text-red-600' : estado === 'atencao' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700')}>
          <Icone className="size-5" aria-hidden />
        </span>
        <p className="text-sm font-semibold text-slate-800">{titulo}</p>
        <p className="row-span-2 text-right text-2xl font-bold tabular-nums tracking-tight text-slate-900">{valor}</p>
        <p className={cx('text-xs', estado === 'critica' ? 'font-medium text-red-700' : estado === 'atencao' ? 'text-amber-800' : 'text-slate-500')}>{detalhe}</p>
        {extra && <div className="col-start-2 col-end-4 mt-1.5">{extra}</div>}
      </Link>
    </li>
  );
}

const ICONE_TIPO: Record<TipoAlerta, typeof Sun> = { licenca: ShieldCheck, condicionante: ClipboardCheck, documento: FileText, manutencao: Wrench };

export default function Dashboard() {
  const { data: sessao } = useSessao();
  const dados = useDados();
  const { usinas, licencas, manutencoes, condicionantes } = dados;
  const docs = useDocumentos();
  // Mesma lógica e mesmo cache do sino, do menu e de /alertas.
  const pendencias = useAlertas();
  const carregando = dados.carregando || docs.carregando;
  const erro = dados.erro || docs.erro;
  const atividades = useAtividades();
  const hoje = useHoje();

  const r = useMemo(() => {
    const ativas = usinas.filter((u) => u.status === 'ativa');
    const idsAtivos = new Set(ativas.map((u) => u.id));
    const licAtivas = licencas.filter((l) => idsAtivos.has(l.usinaId));
    const usinaDaLicenca = new Map(licencas.map((l) => [l.id, l.usinaId]));
    const manAbertas = manutencoes.filter((m) => idsAtivos.has(m.usinaId) && m.status !== 'concluida');
    const contagem = { valida: 0, proximo_vencimento: 0, expirada: 0 };
    const agora = meioDia(hoje); // muda na virada do dia
    licAtivas.forEach((l) => contagem[calcularStatusLicenca(l.dataValidade, agora)]++);
    return {
      ativas,
      contagem,
      totalLic: licAtivas.length,
      kwp: ativas.reduce((s, u) => s + u.capacidadeKwp, 0),
      abertas: manAbertas.length,
      atrasadas: manAbertas.filter((m) => manutencaoAtrasada(m, agora)).length,
      // Acompanhadas: pendentes ou em andamento (inclui as em dia), de usinas ativas.
      condAcompanhadas: condicionantes.filter((c) => {
        const usinaId = usinaDaLicenca.get(c.licencaId);
        const s = situacaoCondicionante(c, agora);
        return usinaId !== undefined && idsAtivos.has(usinaId) && s !== 'cumprida' && s !== 'encerrada';
      }).length,
    };
  }, [usinas, licencas, manutencoes, condicionantes, hoje]);
  const resumo = useMemo(() => resumirAlertas(pendencias.alertas), [pendencias.alertas]);

  if (erro) return <ErroCarga onTentar={pendencias.recarregar} />;
  const cond = resumo.porTipo.condicionante;
  const doc = resumo.porTipo.documento;
  const maior = Math.max(...r.ativas.map((u) => u.capacidadeKwp), 1);
  const pendentes = r.contagem.expirada + r.contagem.proximo_vencimento;

  const areas: Area[] = [
    {
      chave: 'licencas', Icone: ShieldCheck, titulo: 'Licenças com pendência', valor: String(pendentes),
      href: r.contagem.expirada ? '/licencas?status=expirada' : '/licencas?status=proximo_vencimento',
      detalhe: `${contar(r.contagem.expirada, 'expirada', 'expiradas')} · ${r.contagem.proximo_vencimento} vencendo`,
      critica: r.contagem.expirada, atencao: r.contagem.proximo_vencimento,
      extra: r.totalLic > 0 && (
        <div className="flex h-1.5 overflow-hidden rounded-full bg-slate-100" role="img"
          aria-label={`${r.contagem.valida} válidas, ${r.contagem.proximo_vencimento} vencem em breve, ${r.contagem.expirada} expiradas`}>
          <div className="bg-emerald-500" style={{ width: `${(r.contagem.valida / r.totalLic) * 100}%` }} />
          <div className="bg-amber-400" style={{ width: `${(r.contagem.proximo_vencimento / r.totalLic) * 100}%` }} />
          <div className="bg-red-500" style={{ width: `${(r.contagem.expirada / r.totalLic) * 100}%` }} />
        </div>
      ),
    },
    {
      chave: 'condicionantes', Icone: ClipboardCheck, titulo: 'Condicionantes acompanhadas', valor: String(r.condAcompanhadas),
      href: `/condicionantes?situacao=${cond.critica ? 'vencida' : cond.atencao ? 'a_vencer' : 'acompanhadas'}`,
      detalhe: `${contar(cond.critica, 'vencida', 'vencidas')} · ${cond.atencao} vencendo`, critica: cond.critica, atencao: cond.atencao,
    },
    {
      chave: 'documentos', Icone: FileText, titulo: 'Documentos', valor: String(docs.documentos.filter((d) => r.ativas.some((u) => u.id === d.usinaId)).length),
      href: doc.critica ? '/documentos?validade=vencida' : doc.atencao ? '/documentos?validade=a_vencer' : '/documentos',
      detalhe: doc.critica || doc.atencao ? `${contar(doc.critica, 'validade vencida', 'validades vencidas')} · ${doc.atencao} vencendo` : 'nenhuma validade pendente',
      critica: doc.critica, atencao: doc.atencao,
    },
    {
      chave: 'manutencoes', Icone: Wrench, titulo: 'Manutenções em aberto', valor: String(r.abertas),
      href: r.atrasadas ? '/manutencoes?situacao=atrasadas' : '/manutencoes?situacao=abertas',
      detalhe: `${contar(r.atrasadas, 'atrasada', 'atrasadas')} · ${resumo.porTipo.manutencao.atencao} próximas do prazo`, critica: r.atrasadas, atencao: resumo.porTipo.manutencao.atencao,
    },
  ];
  // Ordem por importância: o que tem pendência crítica primeiro, depois atenção; empates mantêm a ordem acima.
  const areasOrdenadas = areas.map((a, i) => ({ a, i })).sort((x, y) => y.a.critica - x.a.critica || y.a.atencao - x.a.atencao || x.i - y.i).map(({ a }) => a);
  const primeiroNome = sessao?.nome.split(' ')[0] ?? '';

  return (
    <>
      <PageHeader titulo={`Olá, ${primeiroNome}`.trim()} descricao="O que precisa de ação primeiro, depois a situação de cada área." />

      {!carregando && usinas.length === 0 && (
        <Card className="mb-5 border-amber-200 bg-amber-50 p-5">
          <h2 className="font-semibold text-slate-900">Comece por aqui</h2>
          <p className="mt-1 text-sm text-slate-600">Cadastre sua primeira usina. Depois, organize as licenças e programe as manutenções.</p>
          <Link prefetch={false} href="/usinas" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-amber-800 hover:underline">
            Abrir gestão de usinas <ChevronRight className="size-4" aria-hidden />
          </Link>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* 1. O que precisa de ação: o bloco mais largo e o primeiro da leitura. */}
        <Card className="min-w-0 p-5 sm:p-6 lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Requer atenção</h2>
              {!pendencias.carregando && pendencias.alertas.length > 0 && (
                <p className="mt-0.5 text-sm text-slate-500">
                  <span className="font-semibold text-red-600">{contar(resumo.criticos, 'crítica', 'críticas')}</span> · {resumo.atencao} em atenção
                </p>
              )}
            </div>
            <Link prefetch={false} href="/alertas" className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-semibold text-amber-700 hover:bg-amber-50">Ver todos os alertas <ChevronRight className="size-4" aria-hidden /></Link>
          </div>
          {pendencias.carregando ? (
            <div className="mt-4 space-y-2" aria-busy="true" aria-label="Carregando pendências">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
          ) : pendencias.alertas.length === 0 ? (
            <div className="mt-4 flex items-center gap-3 rounded-xl bg-emerald-50 p-4">
              <CircleCheck className="size-6 shrink-0 text-emerald-600" aria-hidden />
              <div><p className="font-semibold text-emerald-700">Tudo em dia</p><p className="text-sm text-slate-600">Nenhuma licença, condicionante, documento ou manutenção pendente nas usinas ativas.</p></div>
            </div>
          ) : (
            <>
              {/* Pendências por tipo: cada uma leva à central de alertas já filtrada. */}
              <ul className="mt-4 flex flex-wrap gap-1.5" aria-label="Pendências por tipo">
                {(Object.keys(ROTULO_TIPO_ALERTA) as TipoAlerta[]).map((t) => {
                  const n = resumo.porTipo[t].critica + resumo.porTipo[t].atencao;
                  if (!n) return null;
                  const Icone = ICONE_TIPO[t];
                  return (
                    <li key={t}>
                      <Link prefetch={false} href={`/alertas?tipo=${t}`} className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-colors',
                        resumo.porTipo[t].critica ? 'bg-red-50 text-red-700 hover:bg-red-100' : 'bg-amber-50 text-amber-800 hover:bg-amber-100')}>
                        <Icone className="size-3.5" aria-hidden />{ROTULO_TIPO_ALERTA[t]} {n}
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <ul className="mt-3 space-y-1.5">
                {pendencias.alertas.slice(0, 6).map((a) => {
                  const Icone = ICONE_TIPO[a.tipo];
                  const critica = a.gravidade === 'critica';
                  return (
                    <li key={a.id}>
                      <Link prefetch={false} href={a.href} className={cx('group flex items-center gap-3 rounded-xl border-l-4 bg-slate-50 py-2.5 pl-3 pr-2 transition-colors hover:bg-slate-100', critica ? 'border-red-500' : 'border-amber-400')}>
                        <Icone className={cx('size-4 shrink-0', critica ? 'text-red-500' : 'text-amber-500')} aria-label={`${ROTULO_TIPO_ALERTA[a.tipo]}, ${critica ? 'crítico' : 'atenção'}`} />
                        <span className="min-w-0 flex-1 text-sm"><span className="block truncate font-medium text-slate-800">{a.titulo}</span><span className="block truncate text-xs text-slate-500">{a.detalhe}</span></span>
                        <ChevronRight className="size-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5" aria-hidden />
                      </Link>
                    </li>
                  );
                })}
              </ul>
              {pendencias.alertas.length > 6 && <p className="mt-3 text-xs text-slate-500">Mais {pendencias.alertas.length - 6} na central de alertas.</p>}
            </>
          )}
        </Card>

        {/* 2. Operação: usinas e capacidade num só bloco. */}
        <Card className="min-w-0 p-5 sm:p-6">
          <h2 className="font-bold text-slate-900">Operação</h2>
          {carregando ? <Skeleton className="mt-4 h-40" /> : (
            <>
              <dl className="mt-4 grid grid-cols-2 gap-3">
                <Link prefetch={false} href="/usinas" className="rounded-xl bg-slate-50 p-3 transition-colors hover:bg-slate-100">
                  <dt className="text-xs text-slate-500">Usinas ativas</dt>
                  <dd className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{r.ativas.length}</dd>
                  <dd className="text-xs text-slate-500">de {contar(usinas.length, 'cadastrada', 'cadastradas')}</dd>
                </Link>
                <div className="rounded-xl bg-slate-50 p-3">
                  <dt className="text-xs text-slate-500">Capacidade em operação</dt>
                  <dd className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{formatarCapacidade(r.kwp)}</dd>
                  <dd className="text-xs text-slate-500">somando usinas ativas</dd>
                </div>
              </dl>
              <ul className="mt-5 space-y-3" aria-label="Capacidade por usina">
                {[...r.ativas].sort((a, b) => b.capacidadeKwp - a.capacidadeKwp).slice(0, 5).map((u) => (
                  <li key={u.id}>
                    <Link prefetch={false} href={`/usinas/${u.id}`} className="group block">
                      <div className="flex justify-between gap-2 text-sm"><span className="truncate font-medium text-slate-800 group-hover:text-amber-700">{u.nome}</span><span className="shrink-0 text-slate-500">{formatarCapacidade(u.capacidadeKwp)}</span></div>
                      <div className="mt-1 h-1.5 rounded-full bg-slate-100"><div className="h-full rounded-full bg-amber-400" style={{ width: `${(u.capacidadeKwp / maior) * 100}%` }} /></div>
                    </Link>
                  </li>
                ))}
                {r.ativas.length === 0 && <Vazio titulo="Nenhuma usina ativa" texto="Cadastre ou reative uma usina para começar o acompanhamento." />}
                {r.ativas.length > 5 && <li><Link prefetch={false} href="/usinas" className="text-sm font-semibold text-amber-700 hover:underline">Ver todas as {r.ativas.length} usinas</Link></li>}
              </ul>
            </>
          )}
        </Card>

        {/* 3. Situação por área, da mais crítica para a mais tranquila. */}
        <Card className="min-w-0 p-3 sm:p-4 lg:col-span-2">
          <h2 className="px-3 pt-2 font-bold text-slate-900 sm:px-4">Situação por área</h2>
          <p className="px-3 text-xs text-slate-500 sm:px-4">Somente usinas ativas. As áreas com pendência aparecem primeiro.</p>
          {carregando ? (
            <div className="mt-3 space-y-2 px-3" aria-busy="true">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16" />)}</div>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100">{areasOrdenadas.map((a) => <LinhaArea key={a.chave} area={a} />)}</ul>
          )}
        </Card>

        <Card className="min-w-0 p-5 sm:p-6">
          <h2 className="font-bold text-slate-900">Atividade recente</h2>
          <ul className="mt-3 space-y-3">
            {atividades.isPending && <Skeleton className="h-16" />}
            {!atividades.isPending && !atividades.data?.length && <li className="text-sm text-slate-500">As alterações realizadas no sistema aparecerão aqui.</li>}
            {atividades.data?.slice(0, 6).map((a) => (
              <li key={a.id} className="border-l-2 border-slate-200 pl-3 text-sm">
                <p className="text-slate-800"><span className="font-medium">{a.usuario}</span> · {a.descricao}</p>
                <p className="text-xs text-slate-500">{formatarDataHora(a.em)}</p>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
