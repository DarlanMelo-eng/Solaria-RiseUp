'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ClipboardCheck, Download, FileText, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { ErroCarga, Badge, BadgeLicenca, Button, Card, Confirmar, FiltroSegmentado, IconButton, cx, inputCls, filtroCls, Skeleton, Vazio } from './ui';
import { LicencaModal } from './formularios';
import { Paginacao } from './paginacao';
import { useDados, useExcluirLicenca, useSessao } from '@/frontend/hooks/useApi';
import { meioDia } from '@/frontend/hooks/useAlertas';
import { useHoje } from '@/frontend/hooks/useHoje';
import { pode } from '@/shared/lib/permissoes';
import { baixarCsv } from '@/shared/utils/csv';
import { calcularStatusLicenca, descreverPrazo, diasAte, formatarData } from '@/shared/utils/datas';
import type { Licenca, StatusLicenca } from '@/shared/types/solar';
import { situacaoCondicionante } from '@/shared/utils/periodicidade';
import { contar } from '@/shared/utils/texto';

type Filtro = StatusLicenca | 'todas';

/** O que fazer com a licença agora, em linguagem direta. */
function proximaAcao(situacao: StatusLicenca, condicionantesVencidas: number, usinaAtiva: boolean): { texto: string; tom: 'critico' | 'atencao' | 'neutro' } {
  if (!usinaAtiva) return { texto: 'Usina inativa: somente consulta', tom: 'neutro' };
  if (situacao === 'expirada') return { texto: 'Renovar a licença', tom: 'critico' };
  if (condicionantesVencidas > 0) return { texto: `Cumprir ${contar(condicionantesVencidas, 'condicionante vencida', 'condicionantes vencidas')}`, tom: 'critico' };
  if (situacao === 'proximo_vencimento') return { texto: 'Preparar a renovação', tom: 'atencao' };
  return { texto: 'Nenhuma ação agora', tom: 'neutro' };
}

/** Lista de licenças. Com `usinaId`, mostra só aquela usina (aba da usina); sem, mostra todas (/licencas). */
export function LicencasView({ usinaId, statusInicial = 'todas' }: { usinaId?: string; statusInicial?: Filtro }) {
  const { data: sessao } = useSessao();
  const { usinas, licencas, condicionantes, carregando, erro, recarregar } = useDados();
  const excluir = useExcluirLicenca();
  const [busca, setBusca] = useState('');
  const [pagina, setPagina] = useState(1);
  const porPagina = 15;
  const [status, setStatus] = useState<Filtro>(statusInicial);
  const [filtroUsina, setFiltroUsina] = useState('');
  const [modal, setModal] = useState<{ item?: Licenca } | null>(null);
  const [apagar, setApagar] = useState<Licenca | null>(null);

  // Data de hoje que muda à meia-noite: situações e prazos se recalculam sem recarregar (Lote 17/18).
  const hoje = useHoje();
  const agora = useMemo(() => meioDia(hoje), [hoje]);
  const usinasPorId = useMemo(() => new Map(usinas.map((u) => [u.id, u])), [usinas]);
  const ativas = useMemo(() => usinas.filter((u) => u.status === 'ativa'), [usinas]);
  const usinaAtual = usinaId ? usinasPorId.get(usinaId) : undefined;
  // Atalho para as condicionantes de cada licença: quantas estão em acompanhamento e quantas vencidas.
  const condicionantesPorLicenca = useMemo(() => {
    const mapa = new Map<string, { abertas: number; vencidas: number }>();
    for (const c of condicionantes) {
      const s = situacaoCondicionante(c, agora);
      if (s === 'cumprida' || s === 'encerrada') continue;
      const atual = mapa.get(c.licencaId) ?? { abertas: 0, vencidas: 0 };
      atual.abertas++;
      if (s === 'vencida') atual.vencidas++;
      mapa.set(c.licencaId, atual);
    }
    return mapa;
  }, [condicionantes, agora]);
  const podeCriar = pode(sessao?.papel, 'escrever') && (usinaId ? usinaAtual?.status === 'ativa' : ativas.length > 0);

  const linhas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return licencas
      .filter((l) => (usinaId ?? (filtroUsina || l.usinaId)) === l.usinaId)
      // Situações de pendência contam só usinas ativas, como os alertas; "Todas" mostra também as inativas.
      .filter((l) => status === 'todas' || (calcularStatusLicenca(l.dataValidade, agora) === status && usinasPorId.get(l.usinaId)?.status === 'ativa'))
      .filter((l) => !q || [l.tipo, l.numero, l.emissor, usinasPorId.get(l.usinaId)?.nome ?? ''].some((c) => c.toLowerCase().includes(q)))
      .sort((a, b) => (diasAte(a.dataValidade, agora) ?? -9999) - (diasAte(b.dataValidade, agora) ?? -9999));
  }, [licencas, busca, status, filtroUsina, usinaId, usinasPorId, agora]);
  const paginaAtual = Math.min(pagina, Math.max(1, Math.ceil(linhas.length / porPagina)));
  const visiveis = linhas.slice((paginaAtual - 1) * porPagina, paginaAtual * porPagina);

  if (erro) return <ErroCarga onTentar={recarregar} />;

  // Contagens no mesmo escopo da lista (a aba da usina conta só aquela usina).
  const doEscopo = licencas.filter((l) => !usinaId || l.usinaId === usinaId);
  const contagemEscopo = doEscopo.length;
  const dasAtivas = doEscopo.filter((l) => usinasPorId.get(l.usinaId)?.status === 'ativa');
  const totalExpiradas = dasAtivas.filter((l) => calcularStatusLicenca(l.dataValidade, agora) === 'expirada').length;
  const totalProximas = dasAtivas.filter((l) => calcularStatusLicenca(l.dataValidade, agora) === 'proximo_vencimento').length;
  const totalValidas = dasAtivas.filter((l) => calcularStatusLicenca(l.dataValidade, agora) === 'valida').length;

  const exportar = () =>
    baixarCsv('licencas.csv', ['Usina', 'Tipo', 'Emissor', 'Número', 'Validade', 'Situação'],
      linhas.map((l) => [usinasPorId.get(l.usinaId)?.nome ?? '', l.tipo, l.emissor, l.numero, formatarData(l.dataValidade), calcularStatusLicenca(l.dataValidade, agora)]));

  return (
    <>
      <FiltroSegmentado<Filtro> rotulo="Situação das licenças" className="mb-3" valor={status} aoMudar={(v) => { setStatus(v); setPagina(1); }}
        opcoes={[
          { valor: 'todas', rotulo: 'Todas', total: carregando ? undefined : contagemEscopo },
          { valor: 'expirada', rotulo: 'Expiradas', total: carregando ? undefined : totalExpiradas, tom: 'critico', dica: 'Validade já passou (usinas ativas)' },
          { valor: 'proximo_vencimento', rotulo: 'Vencem em breve', total: carregando ? undefined : totalProximas, tom: 'atencao', dica: 'Até 15 dias para vencer (usinas ativas)' },
          { valor: 'valida', rotulo: 'Válidas', total: carregando ? undefined : totalValidas, tom: 'ok', dica: 'Prazo regular (usinas ativas)' },
        ]} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-slate-400" aria-hidden />
          <input aria-label="Buscar licenças" placeholder="Buscar por tipo, número, emissor…" value={busca} onChange={(e) => { setBusca(e.target.value); setPagina(1); }} className={`${inputCls} pl-9`} />
        </div>
        {!usinaId && (
          <select aria-label="Filtrar por usina" value={filtroUsina} onChange={(e) => { setFiltroUsina(e.target.value); setPagina(1); }} className={`${filtroCls}`}>
            <option value="">Todas as usinas</option>
            {usinas.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
          </select>
        )}
        <Button onClick={exportar} disabled={!linhas.length}><Download className="size-4" aria-hidden />CSV</Button>
        {podeCriar && <Button variante="primario" onClick={() => setModal({})}><Plus className="size-4" aria-hidden />Nova licença</Button>}
      </div>

      <p className="mb-3 text-xs text-slate-500" aria-live="polite">{carregando ? 'Carregando licenças…' : `${contar(linhas.length, 'licença exibida', 'licenças exibidas')}`}
        {!carregando && status !== 'todas' && ' · só de usinas ativas, como nos alertas (escolha "Todas" para ver as inativas)'}</p>
      <Card className="relative overflow-x-auto">
        {carregando ? (
          <div className="space-y-3 p-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : linhas.length === 0 ? (
          <Vazio titulo="Nenhuma licença encontrada" texto={licencas.length ? 'Ajuste a busca ou os filtros.' : 'Cadastre a primeira licença para acompanhar os vencimentos.'} />
        ) : (
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Licença</th>
                {!usinaId && <th className="px-4 py-3">Usina</th>}
                <th className="px-4 py-3">Emissor</th>
                <th className="px-4 py-3">Validade</th>
                <th className="px-4 py-3">Situação e próxima ação</th>
                <th className="px-4 py-3">Condicionantes</th>
                <th className="w-32 px-4 py-3"><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visiveis.map((l) => {
                const usina = usinasPorId.get(l.usinaId);
                const editavel = usina?.status === 'ativa';
                const situacao = calcularStatusLicenca(l.dataValidade, agora);
                const acao = proximaAcao(situacao, condicionantesPorLicenca.get(l.id)?.vencidas ?? 0, editavel);
                return (
                  <tr key={l.id} className={cx('transition-colors hover:bg-slate-50', !editavel && 'text-slate-500')}>
                    <td className={cx('px-4 py-3', editavel && situacao === 'expirada' && 'shadow-[inset_4px_0_0_#ef4444]', editavel && situacao === 'proximo_vencimento' && 'shadow-[inset_4px_0_0_#fbbf24]')}>
                      <p className="font-medium text-slate-900">{l.tipo}</p>
                      <p className="text-xs text-slate-500">{l.numero}{l.observacao && ` · ${l.observacao}`}</p>
                    </td>
                    {!usinaId && (
                      <td className="px-4 py-3">
                        <Link prefetch={false} href={`/usinas/${l.usinaId}?aba=licencas`} className="font-medium text-amber-700 hover:underline">{usina?.nome}</Link>
                        {!editavel && <Badge cor="cinza">Inativa</Badge>}
                      </td>
                    )}
                    <td className="px-4 py-3 text-slate-600">{l.emissor}</td>
                    <td className="px-4 py-3">
                      <p>{formatarData(l.dataValidade)}</p>
                      <p className="text-xs text-slate-500">{descreverPrazo(l.dataValidade, agora)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <BadgeLicenca status={situacao} />
                      <p className={cx('mt-1 text-xs', acao.tom === 'critico' ? 'font-medium text-red-700' : acao.tom === 'atencao' ? 'text-amber-800' : 'text-slate-500')}>{acao.texto}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Link prefetch={false} href={`/condicionantes?licenca=${l.id}`} className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 hover:underline"
                        aria-label={`Condicionantes de ${l.numero}`}>
                        <ClipboardCheck className="size-4" aria-hidden />
                        {contar(condicionantesPorLicenca.get(l.id)?.abertas ?? 0, 'em acompanhamento', 'em acompanhamento')}
                      </Link>
                      {(condicionantesPorLicenca.get(l.id)?.vencidas ?? 0) > 0 && (
                        <span className="mt-1 block"><Badge cor="vermelho">{contar(condicionantesPorLicenca.get(l.id)!.vencidas, 'vencida', 'vencidas')}</Badge></span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <Link prefetch={false} href={`/documentos?licenca=${l.id}`} aria-label={`Documentos de ${l.numero}`} title={`Documentos de ${l.numero}`}
                        className="inline-block rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"><FileText className="size-4" aria-hidden /></Link>
                      {editavel && pode(sessao?.papel, 'escrever') && <IconButton rotulo={`Editar ${l.numero}`} onClick={() => setModal({ item: l })}><Pencil className="size-4" /></IconButton>}
                      {editavel && pode(sessao?.papel, 'excluir') && <IconButton rotulo={`Excluir ${l.numero}`} onClick={() => setApagar(l)}><Trash2 className="size-4" /></IconButton>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      <Paginacao pagina={paginaAtual} total={linhas.length} porPagina={porPagina} aoMudar={setPagina} />
      {modal && <LicencaModal item={modal.item} usinas={usinaId ? usinas : ativas} usinaId={usinaId} onFechar={() => setModal(null)} />}
      {apagar && (
        <Confirmar perigo titulo="Excluir licença" rotulo="Excluir" carregando={excluir.isPending}
          mensagem={`Excluir "${apagar.tipo}" (${apagar.numero})? Essa ação não pode ser desfeita.`}
          onFechar={() => setApagar(null)}
          onConfirmar={() => excluir.mutate(apagar.id, { onSuccess: () => setApagar(null) })} />
      )}
    </>
  );
}
