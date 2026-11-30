'use client';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useToast } from '@/frontend/components/toast';
import { mesclarLista } from '@/shared/lib/mesclar-lista';
import type {
  CancelamentoCumprimentoDados, CondicionanteDados, CondicionanteEdicao, CumprimentoDados, DocumentoEdicao, DocumentoEnvio, LicencaDados, ManutencaoDados, UsinaDados,
} from '@/shared/schemas/solar';
import type {
  Atividade, Condicionante, CumprimentoCondicionante, DadosOperacionais, Documento, Licenca, Manutencao, Sessao, Usina,
} from '@/shared/types/solar';

export class ApiError extends Error {
  constructor(message: string, public status: number, public detalhes?: Record<string, string>) {
    super(message);
  }
}

export async function api<T>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...resto } = init ?? {};
  const headers = new Headers(resto.headers);
  // FormData (envio de arquivo): o navegador define o multipart com o boundary; não pode virar JSON.
  if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(resto.method?.toUpperCase() ?? '') && !headers.has('Content-Type') && !(resto.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await buscar(url, {
    ...resto,
    headers,
    ...(json !== undefined && { body: JSON.stringify(json) }),
    cache: 'no-store',
  });
  if (res.status === 401 && url !== '/api/auth/login') irParaLogin();
  const corpo: unknown = await res.json().catch(() => null);
  if (!res.ok) throw erroDaResposta(res.status, corpo);
  return corpo as T;
}

/**
 * fetch só rejeita quando a requisição nem chega a ser feita: servidor fora do ar, rede caída ou um
 * arquivo do formulário que o navegador não consegue mais ler. A tela recebe uma mensagem clara
 * (status 0) em vez do "Failed to fetch" do navegador.
 */
async function buscar(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new ApiError('Não foi possível concluir a operação. Verifique a conexão (e, no envio, se o arquivo ainda existe) e tente novamente.', 0);
  }
}

/**
 * Envio de arquivo com progresso REAL (Lote 18): fetch não informa quanto do corpo já subiu, então o
 * envio usa XMLHttpRequest, com as mesmas regras de api(): sessão expirada leva ao login, falha de rede
 * vira ApiError status 0 em português e o erro da API chega com a mensagem e os detalhes dos campos.
 * `aoProgredir` recebe de 0 a 1. Sem XMLHttpRequest (testes no servidor), cai para api().
 */
export function enviarComProgresso<T>(url: string, corpo: FormData, aoProgredir?: (fracao: number) => void): Promise<T> {
  if (typeof XMLHttpRequest === 'undefined') return api<T>(url, { method: 'POST', body: corpo });
  return new Promise<T>((resolver, rejeitar) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.responseType = 'text';
    xhr.upload.onprogress = (e) => { if (e.lengthComputable && e.total > 0) aoProgredir?.(Math.min(1, e.loaded / e.total)); };
    xhr.onerror = () => rejeitar(new ApiError('Não foi possível concluir a operação. Verifique a conexão (e, no envio, se o arquivo ainda existe) e tente novamente.', 0));
    xhr.onabort = xhr.onerror;
    xhr.onload = () => {
      if (xhr.status === 401) { try { irParaLogin(); } catch (e) { rejeitar(e); } return; }
      let json: unknown = null;
      try { json = JSON.parse(xhr.responseText); } catch { /* corpo vazio ou não JSON */ }
      if (xhr.status < 200 || xhr.status >= 300) { rejeitar(erroDaResposta(xhr.status, json)); return; }
      aoProgredir?.(1);
      resolver(json as T);
    };
    xhr.send(corpo);
  });
}

/** Sessão expirada: recarga completa de propósito, descarta todo o estado em memória da conta. */
function irParaLogin(): never {
  const login = new URL('/login', window.location.origin);
  login.searchParams.set('next', window.location.pathname + window.location.search);
  window.location.replace(login);
  throw new ApiError('Sessão expirada', 401);
}
function erroDaResposta(status: number, corpo: unknown) {
  const resposta = corpo && typeof corpo === 'object' ? corpo as { erro?: string; detalhes?: Record<string, string> } : null;
  return new ApiError(resposta?.erro ?? 'Erro inesperado. Tente novamente.', status, resposta?.detalhes);
}

type Recurso = keyof DadosOperacionais;
type Acao = 'criar' | 'editar' | 'excluir';

export const useSessao = () => useQuery({ queryKey: ['sessao'], queryFn: () => api<Sessao>('/api/auth/me'), staleTime: 5 * 60_000 });
const DADOS_CHAVE = ['dados'] as const;
const LISTA_VAZIA_USINAS: Usina[] = [];
const LISTA_VAZIA_LICENCAS: Licenca[] = [];
const LISTA_VAZIA_MANUTENCOES: Manutencao[] = [];
const LISTA_VAZIA_CONDICIONANTES: Condicionante[] = [];

export function useDados() {
  const q = useQuery({
    queryKey: DADOS_CHAVE,
    queryFn: () => api<DadosOperacionais>('/api/dados'),
    staleTime: 60_000,
  });
  return {
    usinas: q.data?.usinas ?? LISTA_VAZIA_USINAS,
    licencas: q.data?.licencas ?? LISTA_VAZIA_LICENCAS,
    manutencoes: q.data?.manutencoes ?? LISTA_VAZIA_MANUTENCOES,
    condicionantes: q.data?.condicionantes ?? LISTA_VAZIA_CONDICIONANTES,
    carregando: q.isPending,
    atualizando: q.isFetching && !q.isPending,
    // Em uma falha temporária de revalidação, preserva os dados já carregados...
    erro: q.isError && !q.data,
    // ...mas avisa: o que está na tela é a última versão que chegou, não a atual.
    desatualizado: q.isError && Boolean(q.data),
    recarregar: () => { void q.refetch(); },
  };
}

export const useAtividades = () => useQuery({ queryKey: ['atividades'], queryFn: () => api<Atividade[]>('/api/atividades'), staleTime: 45_000 });

/**
 * Aplica no cache uma alteração JÁ CONFIRMADA pelo servidor, sem deixar uma leitura antiga apagá-la.
 * Uma leitura em andamento (botão "Atualizar", volta à aba, outra tela) pode ter começado antes da
 * alteração e chegaria depois com a lista velha: ela é cancelada, o resultado é aplicado e, só se havia
 * leitura cancelada (ou a lista ainda nem tinha chegado), busca de novo em segundo plano — o servidor
 * já tem a alteração, então a nova leitura confirma em vez de apagar. Sem leitura em andamento, nenhuma
 * requisição a mais. Várias operações ao mesmo tempo se encadeiam pelas funções de atualização.
 */
export async function aplicarConfirmado<T>(qc: QueryClient, chave: readonly unknown[], alterar: (atual: T) => T) {
  const havia = qc.isFetching({ queryKey: chave }) > 0;
  await qc.cancelQueries({ queryKey: chave });
  const carregada = qc.getQueryData<T>(chave) !== undefined;
  if (carregada) qc.setQueryData<T>(chave, (atual) => (atual === undefined ? atual : alterar(atual)));
  if (havia || !carregada) void qc.invalidateQueries({ queryKey: chave });
}

/** Atualiza a lista em memória somente após o servidor confirmar sucesso. */
function aplicarResultado(qc: QueryClient, recurso: Recurso, acao: Acao, resultado: unknown, id?: string) {
  return aplicarConfirmado<DadosOperacionais>(qc, DADOS_CHAVE, (dados) => {
    switch (recurso) {
      case 'usinas':
        return { ...dados, usinas: mesclarLista(dados.usinas, acao, resultado as Usina, id) };
      case 'licencas':
        return { ...dados, licencas: mesclarLista(dados.licencas, acao, resultado as Licenca, id) };
      case 'manutencoes':
        return { ...dados, manutencoes: mesclarLista(dados.manutencoes, acao, resultado as Manutencao, id) };
      case 'condicionantes':
        return { ...dados, condicionantes: mesclarLista(dados.condicionantes, acao, resultado as Condicionante, id) };
    }
  });
}

function useMutacao<V, R>(
  fn: (v: V) => Promise<R>,
  recurso: Recurso,
  acao: Acao,
  sucesso: string,
  idDaEntrada: (v: V) => string | undefined = () => undefined,
) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (resultado, entrada) => {
      // Não espere 3 refetches + histórico para o modal fechar: os dados já vieram da API.
      await aplicarResultado(qc, recurso, acao, resultado, idDaEntrada(entrada));
      toast.sucesso(sucesso);
      // Histórico não bloqueia o usuário nem o formulário.
      void qc.invalidateQueries({ queryKey: ['atividades'] });
    },
    onError: (e: Error) => { if (!(e instanceof ApiError && e.detalhes)) toast.erro(e.message); },
  });
}

const enviar = <T,>(metodo: string, url: string, json?: unknown) => api<T>(url, { method: metodo, json });

export const useCriarUsina = () => useMutacao((d: UsinaDados) => enviar<Usina>('POST', '/api/usinas', d), 'usinas', 'criar', 'Usina cadastrada');
export const useEditarUsina = () => useMutacao((v: { id: string; dados: Partial<UsinaDados> }) => enviar<Usina>('PATCH', `/api/usinas/${v.id}`, v.dados), 'usinas', 'editar', 'Usina atualizada');
export const useExcluirUsina = () => useMutacao((id: string) => enviar<{ ok: true }>('DELETE', `/api/usinas/${id}`), 'usinas', 'excluir', 'Usina excluída', (id) => id);

export const useCriarLicenca = () => useMutacao((d: LicencaDados) => enviar<Licenca>('POST', '/api/licencas', d), 'licencas', 'criar', 'Licença cadastrada');
export const useEditarLicenca = () => useMutacao((v: { id: string; dados: Partial<LicencaDados> }) => enviar<Licenca>('PATCH', `/api/licencas/${v.id}`, v.dados), 'licencas', 'editar', 'Licença atualizada');
export const useExcluirLicenca = () => useMutacao((id: string) => enviar<{ ok: true }>('DELETE', `/api/licencas/${id}`), 'licencas', 'excluir', 'Licença excluída', (id) => id);

export const useCriarManutencao = () => useMutacao((d: ManutencaoDados) => enviar<Manutencao>('POST', '/api/manutencoes', d), 'manutencoes', 'criar', 'Manutenção agendada');
export const useEditarManutencao = () => useMutacao((v: { id: string; dados: Partial<ManutencaoDados> }) => enviar<Manutencao>('PATCH', `/api/manutencoes/${v.id}`, v.dados), 'manutencoes', 'editar', 'Manutenção atualizada');
export const useExcluirManutencao = () => useMutacao((id: string) => enviar<{ ok: true }>('DELETE', `/api/manutencoes/${id}`), 'manutencoes', 'excluir', 'Manutenção excluída', (id) => id);

export const useCriarCondicionante = () => useMutacao((d: CondicionanteDados) => enviar<Condicionante>('POST', '/api/condicionantes', d), 'condicionantes', 'criar', 'Condicionante cadastrada');
export const useEditarCondicionante = () => useMutacao((v: { id: string; dados: CondicionanteEdicao }) => enviar<Condicionante>('PATCH', `/api/condicionantes/${v.id}`, v.dados), 'condicionantes', 'editar', 'Condicionante atualizada');
export const useExcluirCondicionante = () => useMutacao((id: string) => enviar<{ ok: true }>('DELETE', `/api/condicionantes/${id}`), 'condicionantes', 'excluir', 'Condicionante excluída', (id) => id);

const chaveCumprimentos = (condicionanteId: string) => ['cumprimentos', condicionanteId] as const;

/** Histórico de cumprimentos, carregado só quando a tela pede (não vem no /api/dados). */
export const useCumprimentos = (condicionanteId: string | null) => useQuery({
  queryKey: chaveCumprimentos(condicionanteId ?? ''),
  queryFn: () => api<CumprimentoCondicionante[]>(`/api/condicionantes/${condicionanteId}/cumprimentos`),
  enabled: Boolean(condicionanteId),
  staleTime: 30_000,
});

type RespostaCumprimento = { condicionante: Condicionante; cumprimento: CumprimentoCondicionante };

/** Registrar e desfazer devolvem a condicionante atualizada: ela substitui a da lista, e o histórico é recarregado. */
function useMutacaoCumprimento<V extends { condicionanteId: string }>(fn: (v: V) => Promise<RespostaCumprimento>, sucesso: string) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (resposta, entrada) => {
      await aplicarResultado(qc, 'condicionantes', 'editar', resposta.condicionante, entrada.condicionanteId);
      toast.sucesso(sucesso);
      void qc.invalidateQueries({ queryKey: chaveCumprimentos(entrada.condicionanteId) });
      void qc.invalidateQueries({ queryKey: ['atividades'] });
    },
    onError: (e: Error) => { if (!(e instanceof ApiError && e.detalhes)) toast.erro(e.message); },
  });
}
export const useRegistrarCumprimento = () => useMutacaoCumprimento(
  (v: { condicionanteId: string; dados: CumprimentoDados }) =>
    enviar<RespostaCumprimento>('POST', `/api/condicionantes/${v.condicionanteId}/cumprimentos`, v.dados),
  'Cumprimento registrado');
export const useCancelarCumprimento = () => useMutacaoCumprimento(
  (v: { condicionanteId: string; dados: CancelamentoCumprimentoDados }) =>
    enviar<RespostaCumprimento>('POST', `/api/condicionantes/${v.condicionanteId}/cumprimentos/cancelar`, v.dados),
  'Cumprimento desfeito');

export const usePerfil = () => useQuery({
  queryKey: ['perfil'],
  queryFn: () => api<import('@/shared/schemas/perfil').Perfil>('/api/perfil'),
  staleTime: 5 * 60_000,
});
export function useAtualizarPerfil() {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (dados: import('@/shared/schemas/perfil').AtualizarPerfil) => api<import('@/shared/schemas/perfil').Perfil>('/api/perfil', { method: 'PATCH', json: dados }),
    onSuccess: (perfil) => {
      qc.setQueryData<import('@/shared/schemas/perfil').Perfil>(['perfil'], (anterior) => anterior ? { ...perfil, foto: anterior.foto } : perfil);
      qc.setQueryData<Sessao>(['sessao'], (anterior) => anterior && { ...anterior, nome: perfil.nome });
      toast.sucesso('Preferências salvas');
    },
    onError: (e: Error) => toast.erro(e.message),
  });
}

/**
 * Foto de perfil (Lote 18). A foto chega já recortada e reduzida (Blob de 512×512); a resposta é o
 * perfil confirmado, com a nova URL versionada, aplicado no cache: cabeçalho, menu e página de perfil
 * trocam a foto na hora, sem recarregar.
 */
export function useFotoPerfil() {
  const qc = useQueryClient();
  const toast = useToast();
  type Perfil = import('@/shared/schemas/perfil').Perfil;
  const aplicar = async (perfil: Perfil) => {
    await aplicarConfirmado<Perfil>(qc, ['perfil'], () => perfil);
    void qc.invalidateQueries({ queryKey: ['usuarios'] });
  };
  const enviar = useMutation({
    mutationFn: (foto: Blob) => api<Perfil>('/api/perfil/foto', { method: 'PUT', body: foto, headers: { 'Content-Type': foto.type } }),
    onSuccess: async (perfil) => { await aplicar(perfil); toast.sucesso('Foto de perfil atualizada'); },
  });
  const remover = useMutation({
    mutationFn: () => api<Perfil>('/api/perfil/foto', { method: 'DELETE' }),
    onSuccess: async (perfil) => { await aplicar(perfil); toast.sucesso('Foto removida. Seu avatar voltou a mostrar as iniciais.'); },
    onError: (e: Error) => toast.erro(e.message),
  });
  return { enviar, remover };
}

// ── Documentos (Lote 15) ───────────────────────────────────────────────────────────────────────
// Uma única consulta com os METADADOS de todos os documentos (a API nunca manda o conteúdo na lista).
// As telas filtram no navegador, então a página de documentos e a aba da usina dividem o mesmo cache.
const DOCUMENTOS_CHAVE = ['documentos'] as const;
const SEM_DOCUMENTOS: Documento[] = [];

export function useDocumentos() {
  const q = useQuery({ queryKey: DOCUMENTOS_CHAVE, queryFn: () => api<Documento[]>('/api/documentos'), staleTime: 60_000 });
  // Como em useDados: numa falha temporária de revalidação, mantém a lista já carregada.
  return {
    documentos: q.data ?? SEM_DOCUMENTOS, carregando: q.isPending, atualizando: q.isFetching && !q.isPending, erro: q.isError && !q.data,
    desatualizado: q.isError && Boolean(q.data), recarregar: () => void q.refetch(),
  };
}

/**
 * Aplica no cache uma alteração já confirmada pelo servidor. Uma leitura da lista em andamento pode ter
 * começado ANTES da alteração e gravaria a lista antiga por cima: cancela essa leitura, aplica o
 * resultado e, se a lista ainda nem tinha chegado, busca de novo (já com a alteração).
 */
export const atualizarCacheDocumentos = (qc: QueryClient, alterar: (lista: Documento[]) => Documento[]) =>
  aplicarConfirmado<Documento[]>(qc, DOCUMENTOS_CHAVE, alterar);

/** Após confirmação do servidor, atualiza só a lista de documentos (e o histórico, em segundo plano). */
function useMutacaoDocumento<V, R>(fn: (v: V) => Promise<R>, sucesso: string, aplicar: (lista: Documento[], r: R, v: V) => Documento[]) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (resultado, entrada) => {
      await atualizarCacheDocumentos(qc, (lista) => aplicar(lista, resultado, entrada));
      toast.sucesso(sucesso);
      void qc.invalidateQueries({ queryKey: ['atividades'] });
    },
    onError: (e: Error) => { if (!(e instanceof ApiError && e.detalhes)) toast.erro(e.message); },
  });
}

export const useEnviarDocumento = () => useMutacaoDocumento(
  (v: { dados: DocumentoEnvio; arquivo: File; aoProgredir?: (fracao: number) => void }) => {
    const form = new FormData();
    for (const [campo, valor] of Object.entries(v.dados)) if (valor !== undefined && valor !== '') form.set(campo, String(valor));
    form.set('arquivo', v.arquivo);
    return enviarComProgresso<Documento>('/api/documentos', form, v.aoProgredir);
  },
  'Documento enviado', (lista, doc) => mesclarLista(lista, 'criar', doc));
export const useEditarDocumento = () => useMutacaoDocumento(
  (v: { id: string; dados: Partial<DocumentoEdicao> }) => enviar<Documento>('PATCH', `/api/documentos/${v.id}`, v.dados),
  'Documento atualizado', (lista, doc, v) => mesclarLista(lista, 'editar', doc, v.id));
export const useExcluirDocumento = () => useMutacaoDocumento(
  (id: string) => enviar<{ ok: true }>('DELETE', `/api/documentos/${id}`),
  'Documento excluído', (lista, _r, id) => mesclarLista(lista, 'excluir', undefined, id));

/**
 * Baixa o arquivo pela rota autenticada. Usa fetch (e não um link direto) para tratar sessão expirada
 * como o resto do sistema e mostrar erros na própria tela, em vez de abrir uma página de JSON.
 */
export async function baixarDocumento(d: Pick<Documento, 'id' | 'nomeArquivo'>) {
  const res = await buscar(`/api/documentos/${d.id}/arquivo`, { cache: 'no-store' });
  if (res.status === 401) irParaLogin();
  if (!res.ok) throw erroDaResposta(res.status, await res.json().catch(() => null));
  const url = URL.createObjectURL(await res.blob());
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = d.nomeArquivo;
    a.rel = 'noopener';
    document.body.append(a);
    a.click();
    a.remove();
  } finally {
    // Dá tempo ao navegador de iniciar o download antes de liberar a memória.
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}
