import type { Condicionante, Documento, Licenca, TipoDocumento, Usina } from '@/shared/types/solar';
import { LIMITE_DOCUMENTO_DIAS } from './alertas';
import { diasAte } from './datas';

/*
 * Apoio às telas de documentos (Lote 15). Roda no navegador: não importa nada do servidor.
 * A validação aqui só melhora a experiência (avisa antes de enviar). Quem decide é o servidor,
 * que confere de novo tipo pelo conteúdo, tamanho e SHA-256 (src/backend/lib/armazenamento.ts).
 */

/** Mesmo limite do servidor (TAMANHO_MAXIMO_DOCUMENTO); um teste garante que os dois não se separam. */
export const TAMANHO_MAXIMO_ARQUIVO = 8 * 1024 * 1024;
/** Para o seletor de arquivos: a extensão ajuda o usuário, mas não vale como validação. */
export const ACEITAR_ARQUIVOS = '.pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg';

export const TIPOS_DOCUMENTO: readonly TipoDocumento[] = ['licenca', 'laudo', 'relatorio', 'comprovante', 'outro'];
export const ROTULO_TIPO_DOCUMENTO: Record<TipoDocumento, string> = {
  licenca: 'Licença', laudo: 'Laudo', relatorio: 'Relatório', comprovante: 'Comprovante', outro: 'Outro',
};
export const ROTULO_FORMATO: Record<Documento['mime'], string> = { 'application/pdf': 'PDF', 'image/png': 'PNG', 'image/jpeg': 'JPEG' };

/** As mesmas assinaturas do servidor: o tipo vem dos primeiros bytes, não do nome nem do navegador. */
const ASSINATURAS: { mime: Documento['mime']; bytes: number[] }[] = [
  { mime: 'application/pdf', bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] },
  { mime: 'image/png', bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { mime: 'image/jpeg', bytes: [0xff, 0xd8, 0xff] },
];
export function detectarFormato(inicio: Uint8Array): Documento['mime'] | null {
  return ASSINATURAS.find((a) => inicio.length >= a.bytes.length && a.bytes.every((b, i) => inicio[i] === b))?.mime ?? null;
}

export const ERRO_LEITURA_ARQUIVO = 'Não foi possível ler o arquivo. Selecione-o novamente';

/**
 * Confere tamanho e conteúdo antes do envio. Lê só os 8 primeiros bytes, nunca o arquivo inteiro.
 * Nunca rejeita: se o navegador não conseguir ler o arquivo (apagado, movido ou sem permissão depois
 * de escolhido), devolve a mensagem para o campo em vez de deixar um erro sem tratamento.
 */
export async function validarArquivo(arquivo: Blob): Promise<string | null> {
  if (arquivo.size === 0) return 'O arquivo está vazio';
  if (arquivo.size > TAMANHO_MAXIMO_ARQUIVO) return `O arquivo tem ${formatarTamanho(arquivo.size)}; o limite é 8 MB`;
  let inicio: Uint8Array;
  try {
    inicio = new Uint8Array(await arquivo.slice(0, 8).arrayBuffer());
  } catch {
    return ERRO_LEITURA_ARQUIVO;
  }
  return detectarFormato(inicio) ? null : 'Envie um PDF, PNG ou JPEG (o conteúdo do arquivo não é de nenhum desses formatos)';
}

export function formatarTamanho(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 0 })} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
}

/** Título sugerido a partir do nome do arquivo (sem extensão, sem _ e -); o usuário pode trocar. */
export function sugerirTitulo(nomeArquivo: string): string {
  return nomeArquivo.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
}

/** Situação da validade de um documento: o mesmo critério dos alertas (até 15 dias = vence em breve). */
export type FiltroValidade = '' | 'vencida' | 'a_vencer' | 'sem_validade';
export const FILTROS_VALIDADE: readonly Exclude<FiltroValidade, ''>[] = ['vencida', 'a_vencer', 'sem_validade'];
export function situacaoValidade(validade: string | undefined, agora = new Date()): Exclude<FiltroValidade, ''> | 'em_dia' {
  if (!validade) return 'sem_validade';
  const dias = diasAte(validade, agora);
  if (dias === null || dias < 0) return 'vencida';
  return dias <= LIMITE_DOCUMENTO_DIAS ? 'a_vencer' : 'em_dia';
}

export interface FiltrosDocumento {
  busca: string;
  tipo: TipoDocumento | '';
  usinaId: string;
  licencaId: string;
  condicionanteId: string;
  validade?: FiltroValidade;
  /** Usinas inativas: ficam fora dos filtros de PENDÊNCIA de validade (vencida, a vencer), como nos alertas. */
  usinasInativas?: ReadonlySet<string>;
}

/** Filtra a lista já carregada (a listagem traz só metadados; nunca o conteúdo). Mais recentes primeiro. */
export function filtrarDocumentos(lista: readonly Documento[], f: FiltrosDocumento, nomeDoVinculo: (d: Documento) => string = () => '', agora = new Date()): Documento[] {
  const q = f.busca.trim().toLocaleLowerCase('pt-BR');
  return lista
    .filter((d) => (!f.usinaId || d.usinaId === f.usinaId) && (!f.licencaId || d.licencaId === f.licencaId)
      && (!f.condicionanteId || d.condicionanteId === f.condicionanteId) && (!f.tipo || d.tipo === f.tipo)
      && (!f.validade || situacaoValidade(d.validade, agora) === f.validade)
      && !((f.validade === 'vencida' || f.validade === 'a_vencer') && f.usinasInativas?.has(d.usinaId)))
    .filter((d) => !q || [d.titulo, d.nomeArquivo, d.enviadoPorNome, nomeDoVinculo(d)].some((t) => t.toLocaleLowerCase('pt-BR').includes(q)))
    .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm) || b.id.localeCompare(a.id));
}

export const urlArquivo = (id: string) => `/api/documentos/${id}/arquivo`;

/**
 * Seleção rápida de arquivos: cada escolha dispara uma conferência assíncrona, e uma conferência
 * antiga pode terminar DEPOIS da nova. Só a última escolha vale; as anteriores voltam `atual: false`
 * e a tela as ignora (não sobrescrevem erro, título nem o estado "conferindo").
 */
export function criarConferenciaArquivo(conferir: (arquivo: Blob) => Promise<string | null> = validarArquivo) {
  let versao = 0;
  return {
    async conferir(arquivo: Blob): Promise<{ atual: boolean; problema: string | null }> {
      const minha = ++versao;
      const problema = await conferir(arquivo);
      return { atual: minha === versao, problema };
    },
    /** A seleção foi limpa: qualquer conferência em andamento fica sem efeito. */
    descartar() { versao++; },
  };
}

/**
 * Vínculo com que o envio abre, a partir dos filtros da tela. Só vale se for coerente e gravável:
 * a usina precisa estar entre as ATIVAS; a licença precisa ser dessa usina; a condicionante, dessa
 * licença. Qualquer parte que não fecha é descartada (nada fica "escondido" no formulário).
 */
export function vinculoInicial(
  pedido: { usinaId?: string; licencaId?: string; condicionanteId?: string },
  usinasAtivas: readonly Pick<Usina, 'id'>[], licencas: readonly Pick<Licenca, 'id' | 'usinaId'>[], condicionantes: readonly Pick<Condicionante, 'id' | 'licencaId'>[],
): { usinaId?: string; licencaId?: string; condicionanteId?: string } {
  const licenca = pedido.licencaId ? licencas.find((l) => l.id === pedido.licencaId) : undefined;
  const usinaId = pedido.usinaId ?? licenca?.usinaId;
  if (!usinaId || !usinasAtivas.some((u) => u.id === usinaId)) return {};
  if (!licenca || licenca.usinaId !== usinaId) return { usinaId };
  const cond = pedido.condicionanteId ? condicionantes.find((c) => c.id === pedido.condicionanteId) : undefined;
  return { usinaId, licencaId: licenca.id, ...(cond && cond.licencaId === licenca.id ? { condicionanteId: cond.id } : {}) };
}
