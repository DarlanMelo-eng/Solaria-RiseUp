'use client';
import Link from 'next/link';
import { useCallback, useMemo, useState } from 'react';
import { CircleCheck, FileText, History, Pencil, Plus, Repeat, Search, Trash2, X } from 'lucide-react';
import { Badge, Button, Card, Confirmar, ErroCarga, filtroCls, FiltroSegmentado, IconButton, inputCls, Skeleton, Vazio } from './ui';
import { Tabela, type ColumnDef } from './tabela';
import { CumprimentoModal, EditarCondicionanteModal, HistoricoModal, NovaCondicionanteModal } from './condicionantes-modais';
import { useDados, useExcluirCondicionante, useSessao } from '@/frontend/hooks/useApi';
import { meioDia } from '@/frontend/hooks/useAlertas';
import { useHoje } from '@/frontend/hooks/useHoje';
import { pode } from '@/shared/lib/permissoes';
import type { Condicionante } from '@/shared/types/solar';
import { filtrarCondicionantes, FILTROS_DE_PENDENCIA, ORDEM_SITUACAO, resumirCondicionantes, type FiltrosCondicionante } from '@/shared/utils/condicionantes';
import { descreverPrazo, formatarData } from '@/shared/utils/datas';
import {
  ROTULO_CATEGORIA, ROTULO_PERIODICIDADE, ROTULO_SITUACAO, situacaoCondicionante, type SituacaoCondicionante,
} from '@/shared/utils/periodicidade';
import { contar } from '@/shared/utils/texto';

const COR_SITUACAO = { vencida: 'vermelho', a_vencer: 'amarelo', em_dia: 'verde', cumprida: 'azul', encerrada: 'cinza' } as const;
export const SITUACOES_FILTRO = ['acompanhadas', 'vencida', 'a_vencer', 'em_dia', 'cumprida', 'encerrada'] as const;
export type FiltroSituacao = (typeof SITUACOES_FILTRO)[number] | '';

type Dialogo =
  | { tipo: 'nova' }
  | { tipo: 'editar' | 'cumprir' | 'historico' | 'excluir'; item: Condicionante };

/**
 * Lista de condicionantes. Sem `usinaId`: todas (/condicionantes). Com `usinaId`: só as da usina (aba).
 * `licencaInicial` e `situacaoInicial` vêm da URL (atalhos da lista de licenças e dos indicadores).
 * O que cada perfil pode fazer só decide quais botões aparecem; quem autoriza é a API.
 */
export function CondicionantesView({ usinaId, licencaInicial = '', situacaoInicial = '' }: {
  usinaId?: string; licencaInicial?: string; situacaoInicial?: FiltroSituacao;
}) {
  const { data: sessao } = useSessao();
  const { usinas, licencas, condicionantes, carregando, erro, recarregar } = useDados();
  const excluir = useExcluirCondicionante();
  const [busca, setBusca] = useState('');
  const [situacao, setSituacao] = useState<FiltroSituacao>(situacaoInicial);
  const [categoria, setCategoria] = useState('');
  const [periodicidade, setPeriodicidade] = useState('');
  const [filtroUsina, setFiltroUsina] = useState('');
  const [filtroLicenca, setFiltroLicenca] = useState(licencaInicial);
  const [dialogo, setDialogo] = useState<Dialogo | null>(null);

  const hoje = useHoje(); // muda à meia-noite: situações e prazos se recalculam sozinhos
  const agora = useMemo(() => meioDia(hoje), [hoje]);
  const usinasPorId = useMemo(() => new Map(usinas.map((u) => [u.id, u])), [usinas]);
  const licencasPorId = useMemo(() => new Map(licencas.map((l) => [l.id, l])), [licencas]);
  const usinaDoFiltro = usinaId ?? filtroUsina;
  const daUsina = useMemo(
    () => (usinaId ? condicionantes.filter((c) => licencasPorId.get(c.licencaId)?.usinaId === usinaId) : condicionantes),
    [condicionantes, licencasPorId, usinaId],
  );
  const lista = useMemo(() => {
    const filtros: FiltrosCondicionante = { busca, situacao, usinaId: usinaDoFiltro, licencaId: filtroLicenca, categoria, periodicidade };
    return filtrarCondicionantes(daUsina, filtros, licencasPorId, usinasPorId, agora);
  }, [daUsina, busca, situacao, usinaDoFiltro, filtroLicenca, categoria, periodicidade, licencasPorId, usinasPorId, agora]);
  const resumo = useMemo(() => resumirCondicionantes(daUsina, agora,
    (c) => usinasPorId.get(licencasPorId.get(c.licencaId)?.usinaId ?? '')?.status === 'ativa'), [daUsina, usinasPorId, licencasPorId, agora]);

  const escreve = pode(sessao?.papel, 'escrever');
  const apaga = pode(sessao?.papel, 'excluir');
  const editavel = useCallback(
    (c: Condicionante) => usinasPorId.get(licencasPorId.get(c.licencaId)?.usinaId ?? '')?.status === 'ativa',
    [licencasPorId, usinasPorId],
  );
  // Licenças que podem receber uma condicionante nova: de usinas ativas (e da usina/licença filtrada).
  const licencasParaNova = licencas.filter((l) => usinasPorId.get(l.usinaId)?.status === 'ativa'
    && (!usinaDoFiltro || l.usinaId === usinaDoFiltro) && (!filtroLicenca || l.id === filtroLicenca));
  const licencaDoFiltro = filtroLicenca ? licencasPorId.get(filtroLicenca) : undefined;
  const opcoesLicenca = licencas.filter((l) => !usinaDoFiltro || l.usinaId === usinaDoFiltro);

  const colunas = useMemo<ColumnDef<Condicionante>[]>(() => {
    const cols: ColumnDef<Condicionante>[] = [
      {
        id: 'codigo', header: 'Condicionante', accessorFn: (c) => c.codigo, meta: { className: 'min-w-52' },
        cell: ({ row: { original: c } }) => (
          <>
            <p className="font-medium text-slate-900">{c.codigo}</p>
            <p className="line-clamp-2 max-w-md text-xs text-slate-500" title={c.descricao}>{c.descricao}</p>
            <p className="mt-1 text-xs text-slate-600">Responsável: {c.responsavel}</p>
          </>
        ),
      },
      {
        id: 'licenca', header: usinaId ? 'Licença' : 'Licença e usina', accessorFn: (c) => licencasPorId.get(c.licencaId)?.numero ?? '',
        meta: { className: 'min-w-56' },
        cell: ({ row: { original: c } }) => {
          const l = licencasPorId.get(c.licencaId);
          const u = l ? usinasPorId.get(l.usinaId) : undefined;
          return (
            <>
              <p className="text-slate-700">{l ? `${l.tipo} · ${l.numero}` : '—'}</p>
              {!usinaId && u && (
                <Link prefetch={false} href={`/usinas/${u.id}?aba=condicionantes`} className="text-xs font-medium text-amber-700 hover:underline">{u.nome}</Link>
              )}
              {u?.status === 'inativa' && <span className="ml-1"><Badge cor="cinza">Inativa</Badge></span>}
            </>
          );
        },
      },
      {
        id: 'periodicidade', header: 'Periodicidade', accessorFn: (c) => ROTULO_PERIODICIDADE[c.periodicidade],
        cell: ({ row: { original: c } }) => (
          <>
            <p className="flex items-center gap-1.5">{c.periodicidade !== 'unica' && <Repeat className="size-3.5 text-slate-500" aria-hidden />}{ROTULO_PERIODICIDADE[c.periodicidade]}</p>
            <p className="text-xs text-slate-500">{ROTULO_CATEGORIA[c.categoria]}</p>
          </>
        ),
      },
      {
        id: 'prazo', header: 'Próximo vencimento', accessorFn: (c) => c.prazo,
        cell: ({ row: { original: c } }) => c.status === 'cumprida' ? (
          <p className="text-slate-600">Cumprida em {c.ultimoCumprimentoEm ? formatarData(c.ultimoCumprimentoEm) : '—'}</p>
        ) : (
          <>
            <p>{formatarData(c.prazo)}</p>
            {c.status !== 'encerrada' && <p className="text-xs text-slate-500">{descreverPrazo(c.prazo, agora)}</p>}
            {c.ultimoCumprimentoEm && <p className="mt-1 whitespace-nowrap text-xs text-emerald-700">Último cumprido em {formatarData(c.ultimoCumprimentoEm)}</p>}
          </>
        ),
      },
      {
        id: 'situacao', header: 'Situação', accessorFn: (c) => ORDEM_SITUACAO[situacaoCondicionante(c, agora)],
        cell: ({ row: { original: c } }) => {
          const s: SituacaoCondicionante = situacaoCondicionante(c, agora);
          return (
            <>
              <Badge cor={COR_SITUACAO[s]}>{ROTULO_SITUACAO[s]}</Badge>
              {c.status === 'em_andamento' && <p className="mt-1 text-xs text-slate-500">Em andamento</p>}
            </>
          );
        },
      },
      {
        id: 'acoes', header: () => <span className="sr-only">Ações</span>, meta: { className: 'w-56 text-right' },
        cell: ({ row: { original: c } }) => {
          const altera = editavel(c);
          const aberta = c.status === 'pendente' || c.status === 'em_andamento';
          return (
            <div className="flex justify-end">
              {altera && escreve && aberta && (
                <Button className="mr-1 px-2.5 py-1.5 text-xs" aria-label={`Registrar cumprimento de ${c.codigo}`} title="Registrar cumprimento" onClick={() => setDialogo({ tipo: 'cumprir', item: c })}>
                  <CircleCheck className="size-4 text-emerald-600" aria-hidden />Cumprir
                </Button>
              )}
              <IconButton rotulo={`Histórico de ${c.codigo}`} onClick={() => setDialogo({ tipo: 'historico', item: c })}><History className="size-4" /></IconButton>
              <Link prefetch={false} href={`/documentos?licenca=${c.licencaId}&condicionante=${c.id}`} aria-label={`Documentos de ${c.codigo}`} title={`Documentos de ${c.codigo}`}
                className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"><FileText className="size-4" aria-hidden /></Link>
              {altera && escreve && <IconButton rotulo={`Editar ${c.codigo}`} onClick={() => setDialogo({ tipo: 'editar', item: c })}><Pencil className="size-4" /></IconButton>}
              {altera && apaga && <IconButton rotulo={`Excluir ${c.codigo}`} onClick={() => setDialogo({ tipo: 'excluir', item: c })}><Trash2 className="size-4" /></IconButton>}
            </div>
          );
        },
      },
    ];
    return cols;
  }, [licencasPorId, usinasPorId, usinaId, escreve, apaga, editavel, agora]);

  if (erro) return <ErroCarga onTentar={recarregar} />;

  const limparLicenca = () => setFiltroLicenca('');
  const vazio = daUsina.length === 0
    ? <Vazio titulo="Nenhuma condicionante cadastrada" texto={escreve ? 'Cadastre as condicionantes das licenças para acompanhar os prazos.' : 'Ainda não há condicionantes para acompanhar.'} />
    : <Vazio titulo="Nenhuma condicionante encontrada" texto="Ajuste a busca ou os filtros." />;

  return (
    <>
      {/* Situações com a contagem de cada uma; clicar filtra a lista. Na aba da usina, sem contagens. */}
      <section aria-label={usinaId ? 'Situação das condicionantes' : 'Indicadores de condicionantes'} className="mb-3">
        <FiltroSegmentado<FiltroSituacao> rotulo="Filtrar condicionantes pela situação" valor={situacao} aoMudar={setSituacao}
          opcoes={[
            { valor: '', rotulo: 'Todas', total: carregando || usinaId ? undefined : resumo.total },
            { valor: 'vencida', rotulo: 'Vencidas', total: carregando || usinaId ? undefined : resumo.vencidas, tom: 'critico', dica: 'O prazo passou e o cumprimento não foi registrado' },
            { valor: 'a_vencer', rotulo: 'Vencem em breve', total: carregando || usinaId ? undefined : resumo.aVencer, tom: 'atencao', dica: 'Até 15 dias para o prazo' },
            { valor: 'em_dia', rotulo: 'Em dia', total: carregando || usinaId ? undefined : resumo.emDia, tom: 'ok' },
            { valor: 'acompanhadas', rotulo: 'Em acompanhamento', dica: 'Vencidas, que vencem em breve e em dia' },
            { valor: 'cumprida', rotulo: 'Cumpridas' },
            { valor: 'encerrada', rotulo: 'Encerradas' },
          ]} />
      </section>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-slate-400" aria-hidden />
          <input aria-label="Buscar condicionantes" placeholder="Buscar por código, descrição, responsável, licença…" value={busca} onChange={(e) => setBusca(e.target.value)} className={`${inputCls} pl-9`} />
        </div>
        <select aria-label="Filtrar por categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)} className={`${filtroCls} max-w-full`}>
          <option value="">Todas as categorias</option>
          {Object.entries(ROTULO_CATEGORIA).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
        </select>
        <select aria-label="Filtrar por periodicidade" value={periodicidade} onChange={(e) => setPeriodicidade(e.target.value)} className={`${filtroCls} max-w-full`}>
          <option value="">Qualquer periodicidade</option>
          {Object.entries(ROTULO_PERIODICIDADE).map(([v, r]) => <option key={v} value={v}>{r}</option>)}
        </select>
        {!usinaId && (
          <select aria-label="Filtrar por usina" value={filtroUsina} onChange={(e) => { setFiltroUsina(e.target.value); setFiltroLicenca(''); }} className={`${filtroCls} max-w-full`}>
            <option value="">Todas as usinas</option>
            {usinas.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
          </select>
        )}
        <select aria-label="Filtrar por licença" value={filtroLicenca} onChange={(e) => setFiltroLicenca(e.target.value)} className={`${filtroCls} max-w-full`}>
          <option value="">Todas as licenças</option>
          {opcoesLicenca.map((l) => <option key={l.id} value={l.id}>{l.tipo} · {l.numero}</option>)}
        </select>
        {escreve && licencasParaNova.length > 0 && (
          <Button variante="primario" onClick={() => setDialogo({ tipo: 'nova' })}><Plus className="size-4" aria-hidden />Nova condicionante</Button>
        )}
      </div>

      {licencaDoFiltro && (
        <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800 ring-1 ring-amber-200">
          Licença: {licencaDoFiltro.tipo} · {licencaDoFiltro.numero}
          <button type="button" onClick={limparLicenca} aria-label="Mostrar todas as licenças" className="rounded-full p-0.5 hover:bg-amber-100"><X className="size-3" aria-hidden /></button>
        </p>
      )}
      <p className="mb-3 text-xs text-slate-500" aria-live="polite">{carregando ? 'Carregando condicionantes…' : contar(lista.length, 'condicionante exibida', 'condicionantes exibidas')}
        {!carregando && situacao && FILTROS_DE_PENDENCIA.includes(situacao) && ' · pendências só de usinas ativas, como nos alertas (escolha "Todas" para ver as inativas)'}</p>
      <Card className="relative">
        {carregando ? (
          <div className="space-y-3 p-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : (
          <Tabela dados={lista} colunas={colunas} rotulo="Condicionantes ambientais" idDaLinha={(c) => c.id} porPagina={15}
            larguraMinima="min-w-[900px]" vazio={vazio} />
        )}
      </Card>

      {dialogo?.tipo === 'nova' && (
        <NovaCondicionanteModal licencas={licencasParaNova} usinasPorId={usinasPorId} licencaId={filtroLicenca || undefined} onFechar={() => setDialogo(null)} />
      )}
      {dialogo?.tipo === 'editar' && <EditarCondicionanteModal item={dialogo.item} onFechar={() => setDialogo(null)} />}
      {dialogo?.tipo === 'cumprir' && <CumprimentoModal item={dialogo.item} onFechar={() => setDialogo(null)} />}
      {dialogo?.tipo === 'historico' && (
        <HistoricoModal item={condicionantes.find((c) => c.id === dialogo.item.id) ?? dialogo.item}
          podeDesfazer={apaga && editavel(dialogo.item)} onFechar={() => setDialogo(null)} />
      )}
      {dialogo?.tipo === 'excluir' && (
        <Confirmar perigo titulo="Excluir condicionante" rotulo="Excluir" carregando={excluir.isPending}
          mensagem={`Excluir "${dialogo.item.codigo}"? Só é possível sem cumprimentos registrados; com histórico, encerre-a pela edição.`}
          onFechar={() => setDialogo(null)}
          onConfirmar={() => excluir.mutate(dialogo.item.id, { onSuccess: () => setDialogo(null) })} />
      )}
    </>
  );
}
