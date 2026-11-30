'use client';
import Link from 'next/link';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { CalendarX2, ClipboardCheck, CloudUpload, Download, FileStack, Files, Pencil, Search, Trash2, X } from 'lucide-react';
import { Badge, Button, Card, Confirmar, ErroCarga, filtroCls, IconButton, inputCls, Skeleton, Vazio } from './ui';
import { EditarDocumentoModal, EnviarDocumentoModal } from './documentos-modais';
import { Paginacao } from './paginacao';
import { ResumoIndicador } from './resumo-indicador';
import { useToast } from './toast';
import { ApiError, baixarDocumento, useDados, useDocumentos, useExcluirDocumento, useSessao } from '@/frontend/hooks/useApi';
import { meioDia } from '@/frontend/hooks/useAlertas';
import { useHoje } from '@/frontend/hooks/useHoje';
import { pode } from '@/shared/lib/permissoes';
import type { Documento, TipoDocumento } from '@/shared/types/solar';
import { descreverPrazo, formatarData, formatarDataHora } from '@/shared/utils/datas';
import {
  filtrarDocumentos, formatarTamanho, ROTULO_FORMATO, ROTULO_TIPO_DOCUMENTO, TIPOS_DOCUMENTO, vinculoInicial, type FiltroValidade,
} from '@/shared/utils/documentos';
import { contar } from '@/shared/utils/texto';

const POR_PAGINA = 15;
const semAssinatura = () => () => {};

/**
 * Data e hora no fuso de quem está usando. A lista vem renderizada do servidor (Lote 16), e o fuso do
 * servidor pode não ser o do navegador: formatar lá gerava texto diferente na hidratação (erro #418 em
 * produção) e mostrava a hora errada no primeiro instante. O texto só é escrito no navegador.
 */
function DataHoraLocal({ iso }: { iso: string }) {
  const noNavegador = useSyncExternalStore(semAssinatura, () => true, () => false);
  return <time dateTime={iso}>{noNavegador ? formatarDataHora(iso) : '\u00a0'}</time>;
}

/**
 * Documentos. Com `usinaId`, mostra só os daquela usina (aba da usina); sem, todos (/documentos).
 * `licencaInicial`/`condicionanteInicial` vêm dos atalhos das telas de licenças e condicionantes.
 */
export function DocumentosView({ usinaId, licencaInicial = '', condicionanteInicial = '', validadeInicial = '' }: {
  usinaId?: string; licencaInicial?: string; condicionanteInicial?: string; validadeInicial?: FiltroValidade;
}) {
  const toast = useToast();
  const { data: sessao } = useSessao();
  const { usinas, licencas, condicionantes, carregando: carregandoDados, erro: erroDados, recarregar: recarregarDados } = useDados();
  const { documentos, carregando: carregandoDocs, erro: erroDocs, recarregar: recarregarDocs } = useDocumentos();
  const excluir = useExcluirDocumento();

  const licencaDoAtalho = licencas.find((l) => l.id === licencaInicial);
  const [busca, setBusca] = useState('');
  const [tipo, setTipo] = useState<TipoDocumento | ''>('');
  // null = ninguém escolheu ainda: vale a usina da licença do atalho. '' = "Todas as usinas" de verdade.
  const [usinaEscolhida, setUsinaEscolhida] = useState<string | null>(null);
  const [validade, setValidade] = useState<FiltroValidade>(validadeInicial);
  const [filtroLicenca, setFiltroLicenca] = useState(licencaInicial);
  const [filtroCondicionante, setFiltroCondicionante] = useState(condicionanteInicial);
  const [pagina, setPagina] = useState(1);
  const [enviando, setEnviando] = useState(false);
  const [editando, setEditando] = useState<Documento | null>(null);
  const [apagar, setApagar] = useState<Documento | null>(null);
  const [baixando, setBaixando] = useState<string | null>(null);

  const hoje = useHoje(); // muda à meia-noite: validades e filtros se recalculam sozinhos
  const agora = useMemo(() => meioDia(hoje), [hoje]);
  const usinasPorId = useMemo(() => new Map(usinas.map((u) => [u.id, u])), [usinas]);
  const licencasPorId = useMemo(() => new Map(licencas.map((l) => [l.id, l])), [licencas]);
  const condicionantesPorId = useMemo(() => new Map(condicionantes.map((c) => [c.id, c])), [condicionantes]);
  const ativas = useMemo(() => usinas.filter((u) => u.status === 'ativa'), [usinas]);
  const usinasInativas = useMemo(() => new Set(usinas.filter((u) => u.status !== 'ativa').map((u) => u.id)), [usinas]);
  const usinaAtual = usinaId ? usinasPorId.get(usinaId) : undefined;
  // A usina do filtro: a da aba; senão a escolhida no filtro; senão (até alguém mexer) a da licença do atalho.
  const usinaFiltrada = usinaId ?? usinaEscolhida ?? licencaDoAtalho?.usinaId ?? '';
  const licencasDoFiltro = useMemo(() => licencas.filter((l) => !usinaFiltrada || l.usinaId === usinaFiltrada), [licencas, usinaFiltrada]);
  const condicionantesDoFiltro = useMemo(() => condicionantes.filter((c) => c.licencaId === filtroLicenca), [condicionantes, filtroLicenca]);

  const podeEnviar = pode(sessao?.papel, 'escrever') && (usinaId ? usinaAtual?.status === 'ativa' : ativas.length > 0);
  const daTela = useMemo(() => (usinaId ? documentos.filter((d) => d.usinaId === usinaId) : documentos), [documentos, usinaId]);
  const linhas = useMemo(() => filtrarDocumentos(daTela,
    { busca, tipo, usinaId: usinaFiltrada, licencaId: filtroLicenca, condicionanteId: filtroCondicionante, validade, usinasInativas },
    (d) => [usinasPorId.get(d.usinaId)?.nome, d.licencaId && licencasPorId.get(d.licencaId)?.numero, d.condicionanteId && condicionantesPorId.get(d.condicionanteId)?.codigo]
      .filter(Boolean).join(' '), agora),
  [daTela, busca, tipo, usinaFiltrada, filtroLicenca, filtroCondicionante, validade, usinasInativas, usinasPorId, licencasPorId, condicionantesPorId, agora]);
  const paginaAtual = Math.min(pagina, Math.max(1, Math.ceil(linhas.length / POR_PAGINA)));
  const visiveis = linhas.slice((paginaAtual - 1) * POR_PAGINA, paginaAtual * POR_PAGINA);

  if (erroDados || erroDocs) return <ErroCarga onTentar={() => { if (erroDados) recarregarDados(); if (erroDocs) recarregarDocs(); }} />;
  const carregando = carregandoDados || carregandoDocs;
  const vencidos = daTela.filter((d) => d.validade && d.validade < hoje && !usinasInativas.has(d.usinaId)).length;
  const filtrando = Boolean(busca || tipo || validade || (!usinaId && usinaFiltrada) || filtroLicenca || filtroCondicionante);
  const limpar = () => { setBusca(''); setTipo(''); setValidade(''); setUsinaEscolhida(''); setFiltroLicenca(''); setFiltroCondicionante(''); setPagina(1); };
  // Envio a partir dos filtros: só um vínculo coerente com uma usina ATIVA (senão, o formulário abre em branco).
  const inicialEnvio = vinculoInicial({ usinaId: usinaFiltrada || undefined, licencaId: filtroLicenca || undefined, condicionanteId: filtroCondicionante || undefined },
    usinaId ? (usinaAtual?.status === 'ativa' ? [usinaAtual] : []) : ativas, licencas, condicionantes);

  async function baixar(d: Documento) {
    setBaixando(d.id);
    try { await baixarDocumento(d); } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) toast.erro(e instanceof Error ? e.message : 'Não foi possível baixar o arquivo');
    } finally { setBaixando(null); }
  }

  return (
    <>
      {!usinaId && (
        <section aria-label="Indicadores de documentos" className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
          <ResumoIndicador titulo="Documentos" valor={carregando ? '—' : daTela.length} detalhe="Total arquivado" icone={<Files className="size-5" />} />
          <ResumoIndicador titulo="De licenças" valor={carregando ? '—' : daTela.filter((d) => d.licencaId).length} detalhe="Vinculados a uma licença" icone={<FileStack className="size-5" />} />
          <ResumoIndicador titulo="De condicionantes" valor={carregando ? '—' : daTela.filter((d) => d.condicionanteId).length} detalhe="Comprovam uma obrigação" icone={<ClipboardCheck className="size-5" />} />
          <ResumoIndicador titulo="Validade vencida" valor={carregando ? '—' : vencidos} detalhe="Precisam de nova versão" icone={<CalendarX2 className="size-5" />} />
        </section>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-slate-400" aria-hidden />
          <input aria-label="Buscar documentos" placeholder="Buscar por título, arquivo, licença…" value={busca}
            onChange={(e) => { setBusca(e.target.value); setPagina(1); }} className={`${inputCls} pl-9`} />
        </div>
        <select aria-label="Filtrar por tipo" value={tipo} onChange={(e) => { setTipo(e.target.value as TipoDocumento | ''); setPagina(1); }} className={filtroCls}>
          <option value="">Todos os tipos</option>
          {TIPOS_DOCUMENTO.map((t) => <option key={t} value={t}>{ROTULO_TIPO_DOCUMENTO[t]}</option>)}
        </select>
        <select aria-label="Filtrar por validade" value={validade} onChange={(e) => { setValidade(e.target.value as FiltroValidade); setPagina(1); }} className={filtroCls}>
          <option value="">Qualquer validade</option>
          <option value="vencida">Validade vencida</option>
          <option value="a_vencer">Vence em até 15 dias</option>
          <option value="sem_validade">Sem validade</option>
        </select>
        {!usinaId && (
          <select aria-label="Filtrar por usina" value={usinaFiltrada}
            onChange={(e) => { setUsinaEscolhida(e.target.value); setFiltroLicenca(''); setFiltroCondicionante(''); setPagina(1); }} className={filtroCls}>
            <option value="">Todas as usinas</option>
            {usinas.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
          </select>
        )}
        <select aria-label="Filtrar por licença" value={filtroLicenca}
          onChange={(e) => { setFiltroLicenca(e.target.value); setFiltroCondicionante(''); setPagina(1); }} className={`${filtroCls} max-w-full`}>
          <option value="">Todas as licenças</option>
          {licencasDoFiltro.map((l) => <option key={l.id} value={l.id}>{l.tipo} · {l.numero}</option>)}
        </select>
        {filtroLicenca && condicionantesDoFiltro.length > 0 && (
          <select aria-label="Filtrar por condicionante" value={filtroCondicionante}
            onChange={(e) => { setFiltroCondicionante(e.target.value); setPagina(1); }} className={`${filtroCls} max-w-full`}>
            <option value="">Todas as condicionantes</option>
            {condicionantesDoFiltro.map((c) => <option key={c.id} value={c.id}>{c.codigo}</option>)}
          </select>
        )}
        {filtrando && <Button onClick={limpar}><X className="size-4" aria-hidden />Limpar filtros</Button>}
        {podeEnviar && <Button variante="primario" onClick={() => setEnviando(true)}><CloudUpload className="size-4" aria-hidden />Enviar documento</Button>}
      </div>

      <p className="mb-3 text-xs text-slate-500" aria-live="polite">{carregando ? 'Carregando documentos…' : contar(linhas.length, 'documento exibido', 'documentos exibidos')}
        {!carregando && (validade === 'vencida' || validade === 'a_vencer') && ' · só de usinas ativas, como nos alertas (escolha "Qualquer validade" para ver as inativas)'}</p>
      <Card className="relative overflow-x-auto">
        {carregando ? (
          <div className="space-y-3 p-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : linhas.length === 0 ? (
          <Vazio titulo={daTela.length ? 'Nenhum documento encontrado' : 'Nenhum documento enviado'}
            texto={daTela.length ? 'Ajuste a busca ou os filtros.' : 'Envie licenças, laudos e comprovantes em PDF, PNG ou JPEG (até 8 MB).'}
            acao={!daTela.length && podeEnviar ? <Button variante="primario" onClick={() => setEnviando(true)}><CloudUpload className="size-4" aria-hidden />Enviar documento</Button> : undefined} />
        ) : (
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Documento</th>
                <th className="px-4 py-3">Vínculo</th>
                <th className="px-4 py-3">Tipo</th>
                <th className="px-4 py-3">Validade</th>
                <th className="px-4 py-3">Enviado</th>
                <th className="w-32 px-4 py-3"><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visiveis.map((d) => {
                const usina = usinasPorId.get(d.usinaId);
                const licenca = d.licencaId ? licencasPorId.get(d.licencaId) : undefined;
                const condicionante = d.condicionanteId ? condicionantesPorId.get(d.condicionanteId) : undefined;
                const editavel = usina?.status === 'ativa';
                return (
                  <tr key={d.id} className="hover:bg-slate-50">
                    <td className="max-w-72 px-4 py-3">
                      <p className="font-medium text-slate-900">{d.titulo}</p>
                      <p className="truncate text-xs text-slate-500" title={d.nomeArquivo}>{d.nomeArquivo}</p>
                      <p className="text-xs text-slate-500">{ROTULO_FORMATO[d.mime]} · {formatarTamanho(d.tamanhoBytes)}</p>
                    </td>
                    <td className="px-4 py-3">
                      {!usinaId && (
                        <p><Link prefetch={false} href={`/usinas/${d.usinaId}?aba=documentos`} className="font-medium text-amber-700 hover:underline">{usina?.nome}</Link>
                          {!editavel && <> <Badge cor="cinza">Inativa</Badge></>}</p>
                      )}
                      {licenca && <p className="text-xs text-slate-600">{licenca.tipo} · {licenca.numero}</p>}
                      {condicionante && <p className="text-xs text-slate-600">Condicionante {condicionante.codigo}</p>}
                      {usinaId && !licenca && <p className="text-xs text-slate-500">Da usina</p>}
                    </td>
                    <td className="px-4 py-3"><Badge cor="cinza">{ROTULO_TIPO_DOCUMENTO[d.tipo]}</Badge></td>
                    <td className="px-4 py-3">
                      {d.validade ? <>
                        <p>{formatarData(d.validade)}</p>
                        {d.validade < hoje ? <Badge cor="vermelho">Vencida</Badge> : <p className="text-xs text-slate-500">{descreverPrazo(d.validade, agora)}</p>}
                      </> : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-slate-700">{d.enviadoPorNome}</p>
                      <p className="text-xs text-slate-500"><DataHoraLocal iso={d.criadoEm} /></p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <Button className="mr-1 px-2.5 py-1.5 text-xs" aria-label={`Baixar ${d.titulo}`} title={`Baixar ${d.nomeArquivo}`} onClick={() => void baixar(d)} disabled={baixando === d.id} aria-busy={baixando === d.id || undefined}>
                        <Download className={baixando === d.id ? 'size-4 animate-pulse' : 'size-4'} aria-hidden />Baixar
                      </Button>
                      {editavel && pode(sessao?.papel, 'escrever') && <IconButton rotulo={`Editar ${d.titulo}`} onClick={() => setEditando(d)}><Pencil className="size-4" /></IconButton>}
                      {editavel && pode(sessao?.papel, 'excluir') && <IconButton rotulo={`Excluir ${d.titulo}`} onClick={() => setApagar(d)} className="hover:bg-red-50 hover:text-red-600"><Trash2 className="size-4" /></IconButton>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      <Paginacao pagina={paginaAtual} total={linhas.length} porPagina={POR_PAGINA} aoMudar={setPagina} />
      {enviando && (
        <EnviarDocumentoModal usinas={usinaId ? (usinaAtual ? [usinaAtual] : []) : ativas} licencas={licencas} condicionantes={condicionantes}
          usinaFixa={Boolean(usinaId)}
          inicial={inicialEnvio}
          onFechar={() => setEnviando(false)} />
      )}
      {editando && <EditarDocumentoModal documento={editando} onFechar={() => setEditando(null)} />}
      {apagar && (
        <Confirmar perigo titulo="Excluir documento" rotulo="Excluir" carregando={excluir.isPending}
          mensagem={`Excluir "${apagar.titulo}" (${apagar.nomeArquivo})? O arquivo será apagado do banco e essa ação não pode ser desfeita.`}
          onFechar={() => setApagar(null)}
          onConfirmar={() => excluir.mutate(apagar.id, { onSuccess: () => setApagar(null) })} />
      )}
    </>
  );
}
