'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { CalendarClock, CircleCheck, Download, Pencil, Plus, Search, Trash2, UserRound } from 'lucide-react';
import { Badge, BadgePrioridade, Button, Card, Confirmar, ErroCarga, FiltroSegmentado, IconButton, cx, inputCls, filtroCls, ROTULO_STATUS_MANUTENCAO, Skeleton } from './ui';
import { ManutencaoModal } from './formularios';
import { Paginacao } from './paginacao';
import { ordenarPorChave } from '@/shared/utils/ordenacao';
import { useDados, useEditarManutencao, useExcluirManutencao, useSessao } from '@/frontend/hooks/useApi';
import { meioDia } from '@/frontend/hooks/useAlertas';
import { useHoje } from '@/frontend/hooks/useHoje';
import { pode } from '@/shared/lib/permissoes';
import { baixarCsv } from '@/shared/utils/csv';
import { descreverPrazo, diasAte, formatarData, manutencaoAtrasada } from '@/shared/utils/datas';
import type { Manutencao, StatusManutencao } from '@/shared/types/solar';
import { contar } from '@/shared/utils/texto';

export type Situacao = 'todas' | 'abertas' | 'atrasadas' | 'concluidas';
const COLUNAS: StatusManutencao[] = ['pendente', 'em_andamento', 'concluida'];
const ORDEM_PRIORIDADE = { alta: 0, media: 1, baixa: 2 };
const FAIXA_PRIORIDADE = { alta: 'bg-red-500', media: 'bg-amber-400', baixa: 'bg-slate-300' };
const COR_COLUNA: Record<StatusManutencao, string> = { pendente: 'bg-slate-400', em_andamento: 'bg-sky-500', concluida: 'bg-emerald-500' };

/** Quadro de manutenções em colunas. Com `usinaId`, mostra só aquela usina (aba da usina). */
export function ManutencoesView({ usinaId, situacaoInicial = 'todas' }: { usinaId?: string; situacaoInicial?: Situacao }) {
  const { data: sessao } = useSessao();
  const { usinas, manutencoes, carregando, erro, recarregar } = useDados();
  const editar = useEditarManutencao();
  const excluir = useExcluirManutencao();
  const [busca, setBusca] = useState('');
  const [pagina, setPagina] = useState(1);
  const porPagina = 24;
  const [situacao, setSituacao] = useState<Situacao>(situacaoInicial);
  const [prioridade, setPrioridade] = useState('');
  const [filtroUsina, setFiltroUsina] = useState('');
  const [modal, setModal] = useState<{ item?: Manutencao } | null>(null);
  const [apagar, setApagar] = useState<Manutencao | null>(null);
  const [concluir, setConcluir] = useState<Manutencao | null>(null);

  const hoje = useHoje(); // muda à meia-noite: atrasadas e prazos se recalculam sozinhos
  const agora = useMemo(() => meioDia(hoje), [hoje]);
  const usinasPorId = useMemo(() => new Map(usinas.map((u) => [u.id, u])), [usinas]);
  const ativas = useMemo(() => usinas.filter((u) => u.status === 'ativa'), [usinas]);
  const usinaAtual = usinaId ? usinasPorId.get(usinaId) : undefined;
  const podeCriar = pode(sessao?.papel, 'escrever') && (usinaId ? usinaAtual?.status === 'ativa' : ativas.length > 0);

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const filtradas = manutencoes
      .filter((m) => (usinaId ?? (filtroUsina || m.usinaId)) === m.usinaId)
      .filter((m) => !prioridade || m.prioridade === prioridade)
      // Em aberto e atrasadas são pendências: só usinas ativas, como os alertas. Todas e concluídas mostram também as inativas.
      .filter((m) => situacao === 'todas' || (situacao === 'concluidas' ? m.status === 'concluida'
        : usinasPorId.get(m.usinaId)?.status === 'ativa' && (situacao === 'abertas' ? m.status !== 'concluida' : manutencaoAtrasada(m, agora))))
      .filter((m) => !q || [m.titulo, m.responsavel, usinasPorId.get(m.usinaId)?.nome ?? ''].some((c) => c.toLowerCase().includes(q)));
    // Prioridade e depois prazo. Os dias são calculados uma vez por item (ver ordenarPorChave):
    // dentro da comparação, 30 000 manutenções travavam a tela por cerca de 0,5 s a cada tecla.
    return ordenarPorChave(filtradas, (m) => [ORDEM_PRIORIDADE[m.prioridade], diasAte(m.prazo, agora) ?? -9999]);
  }, [manutencoes, busca, situacao, prioridade, filtroUsina, usinaId, usinasPorId, agora]);
  const paginaAtual = Math.min(pagina, Math.max(1, Math.ceil(lista.length / porPagina)));
  const visiveis = lista.slice((paginaAtual - 1) * porPagina, paginaAtual * porPagina);
  const resumo = useMemo(() => {
    const base = usinaId ? manutencoes.filter((m) => m.usinaId === usinaId) : manutencoes;
    return {
      total: base.length,
      abertas: base.filter((m) => m.status !== 'concluida' && usinasPorId.get(m.usinaId)?.status === 'ativa').length,
      atrasadas: base.filter((m) => manutencaoAtrasada(m, agora) && usinasPorId.get(m.usinaId)?.status === 'ativa').length,
      concluidas: base.filter((m) => m.status === 'concluida').length,
    };
  }, [manutencoes, usinaId, usinasPorId, agora]);

  if (erro) return <ErroCarga onTentar={recarregar} />;

  const mover = (m: Manutencao, status: StatusManutencao) => {
    if (status === m.status) return;
    if (status === 'concluida') setConcluir(m);
    else editar.mutate({ id: m.id, dados: { status } });
  };

  const exportar = () =>
    baixarCsv('manutencoes.csv', ['Usina', 'Título', 'Responsável', 'Prazo', 'Prioridade', 'Status'],
      lista.map((m) => [usinasPorId.get(m.usinaId)?.nome ?? '', m.titulo, m.responsavel, formatarData(m.prazo), m.prioridade, ROTULO_STATUS_MANUTENCAO[m.status]]));

  return (
    <>
      <FiltroSegmentado<Situacao> rotulo="Situação das manutenções" className="mb-3" valor={situacao} aoMudar={(v) => { setSituacao(v); setPagina(1); }}
        opcoes={[
          { valor: 'todas', rotulo: 'Todas', total: carregando ? undefined : resumo.total },
          { valor: 'abertas', rotulo: 'Em aberto', total: carregando ? undefined : resumo.abertas, tom: 'atencao', dica: 'Pendentes ou em andamento (usinas ativas)' },
          { valor: 'atrasadas', rotulo: 'Atrasadas', total: carregando ? undefined : resumo.atrasadas, tom: 'critico', dica: 'Prazo vencido sem conclusão (usinas ativas)' },
          { valor: 'concluidas', rotulo: 'Concluídas', total: carregando ? undefined : resumo.concluidas, tom: 'ok' },
        ]} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-slate-400" aria-hidden />
          <input aria-label="Buscar manutenções" placeholder="Buscar por título ou responsável…" value={busca} onChange={(e) => { setBusca(e.target.value); setPagina(1); }} className={`${inputCls} pl-9`} />
        </div>
        <select aria-label="Filtrar por prioridade" value={prioridade} onChange={(e) => { setPrioridade(e.target.value); setPagina(1); }} className={`${filtroCls}`}>
          <option value="">Qualquer prioridade</option><option value="alta">Alta</option><option value="media">Média</option><option value="baixa">Baixa</option>
        </select>
        {!usinaId && (
          <select aria-label="Filtrar por usina" value={filtroUsina} onChange={(e) => { setFiltroUsina(e.target.value); setPagina(1); }} className={`${filtroCls}`}>
            <option value="">Todas as usinas</option>
            {usinas.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
          </select>
        )}
        <Button onClick={exportar} disabled={!lista.length}><Download className="size-4" aria-hidden />CSV</Button>
        {podeCriar && <Button variante="primario" onClick={() => setModal({})}><Plus className="size-4" aria-hidden />Nova manutenção</Button>}
      </div>

      <p className="mb-3 text-xs text-slate-500" aria-live="polite">{carregando ? 'Carregando manutenções…' : contar(lista.length, 'manutenção encontrada', 'manutenções encontradas')}
        {!carregando && (situacao === 'abertas' || situacao === 'atrasadas') && ' · só de usinas ativas, como nos alertas (escolha "Todas" para ver as inativas)'}</p>
      <div className="grid gap-4 lg:grid-cols-3">
        {COLUNAS.map((col) => {
          const itens = visiveis.filter((m) => m.status === col);
          return (
            <section key={col} aria-label={ROTULO_STATUS_MANUTENCAO[col]} className="rounded-2xl bg-slate-100/70 p-3">
              <h2 className="mb-3 flex items-center justify-between px-1 text-sm font-semibold text-slate-700">
                <span className="flex items-center gap-2"><span className={cx('size-2 rounded-full', COR_COLUNA[col])} aria-hidden />{ROTULO_STATUS_MANUTENCAO[col]}</span>
                <span className="rounded-full bg-white px-2 py-0.5 text-xs text-slate-500">{itens.length}</span>
              </h2>
              <div className="space-y-3">
                {carregando && <Skeleton className="h-28" />}
                {!carregando && itens.length === 0 && <p className="px-1 py-6 text-center text-sm text-slate-400">Nada por aqui</p>}
                {itens.map((m) => {
                  const usina = usinasPorId.get(m.usinaId);
                  const editavel = usina?.status === 'ativa';
                  const atrasada = manutencaoAtrasada(m, agora);
                  return (
                    <Card key={m.id} className={cx('relative overflow-hidden p-4 pl-5 transition-shadow hover:shadow-md', atrasada && 'border-red-300')}>
                      {/* Faixa da prioridade: alta vermelha, média âmbar, baixa cinza. */}
                      <span aria-hidden className={cx('absolute inset-y-0 left-0 w-1', FAIXA_PRIORIDADE[m.prioridade])} />
                      <div className="flex items-start justify-between gap-2">
                        <p className={cx('font-medium', m.status === 'concluida' ? 'text-slate-500' : 'text-slate-900')}>{m.titulo}</p>
                        <BadgePrioridade p={m.prioridade} />
                      </div>
                      {!usinaId && (
                        <Link prefetch={false} href={`/usinas/${m.usinaId}?aba=manutencoes`} className="mt-1 block text-xs font-medium text-amber-700 hover:underline">{usina?.nome}</Link>
                      )}
                      <dl className="mt-2 space-y-1 text-xs">
                        <div className="flex items-center gap-1.5 text-slate-600"><dt><UserRound className="size-3.5" aria-label="Responsável" /></dt><dd>{m.responsavel}</dd></div>
                        <div className="flex flex-wrap items-center gap-1.5"><dt><CalendarClock className="size-3.5 text-slate-500" aria-label="Prazo" /></dt>
                          <dd className="text-slate-600">{formatarData(m.prazo)}</dd>
                          <dd>{m.status === 'concluida'
                            ? m.concluidaEm && <Badge cor="verde">Concluída em {formatarData(m.concluidaEm)}</Badge>
                            : <Badge cor={atrasada ? 'vermelho' : (diasAte(m.prazo, agora) ?? 99) <= 7 ? 'amarelo' : 'cinza'}>{atrasada ? 'Atrasada · ' : ''}{descreverPrazo(m.prazo, agora)}</Badge>}</dd>
                        </div>
                      </dl>
                      {editavel && pode(sessao?.papel, 'escrever') && (
                        <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-slate-100 pt-3">
                          {m.status !== 'concluida' && (
                            <Button className="px-2.5 py-1.5 text-xs" onClick={() => setConcluir(m)} aria-label={`Concluir "${m.titulo}"`}>
                              <CircleCheck className="size-4 text-emerald-600" aria-hidden />Concluir
                            </Button>
                          )}
                          <select aria-label={`Mover "${m.titulo}"`} value={m.status} onChange={(e) => mover(m, e.target.value as StatusManutencao)} className={`${inputCls} min-w-[8.5rem] flex-1 py-1.5 text-xs`}>
                            {COLUNAS.map((c) => <option key={c} value={c}>{ROTULO_STATUS_MANUTENCAO[c]}</option>)}
                          </select>
                          <IconButton rotulo={`Editar ${m.titulo}`} onClick={() => setModal({ item: m })}><Pencil className="size-4" /></IconButton>
                          {pode(sessao?.papel, 'excluir') && <IconButton rotulo={`Excluir ${m.titulo}`} onClick={() => setApagar(m)}><Trash2 className="size-4" /></IconButton>}
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      <Paginacao pagina={paginaAtual} total={lista.length} porPagina={porPagina} aoMudar={setPagina} />
      {modal && <ManutencaoModal item={modal.item} usinas={usinaId ? usinas : ativas} usinaId={usinaId} onFechar={() => setModal(null)} />}
      {apagar && (
        <Confirmar perigo titulo="Excluir manutenção" rotulo="Excluir" carregando={excluir.isPending}
          mensagem={`Excluir "${apagar.titulo}"? Essa ação não pode ser desfeita.`}
          onFechar={() => setApagar(null)}
          onConfirmar={() => excluir.mutate(apagar.id, { onSuccess: () => setApagar(null) })} />
      )}
      {concluir && (
        <Confirmar titulo="Concluir manutenção" rotulo="Marcar como concluída" carregando={editar.isPending}
          mensagem={`Confirmar a conclusão de "${concluir.titulo}"? A data de hoje será registrada.`}
          onFechar={() => setConcluir(null)}
          onConfirmar={() => editar.mutate({ id: concluir.id, dados: { status: 'concluida' } }, { onSuccess: () => setConcluir(null) })} />
      )}
    </>
  );
}
