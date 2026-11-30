import type { Condicionante, Documento, Licenca, Manutencao, Usina } from '@/shared/types/solar';
import { calcularStatusLicenca, descreverPrazo, diasAte, LIMITE_ALERTA_DIAS, LIMITE_MANUTENCAO_DIAS } from './datas';
import { situacaoCondicionante } from './periodicidade';

/*
 * Regra ÚNICA de alertas (Lote 16). Dashboard, /alertas, sino, contador do menu e página da usina
 * usam esta função (por meio do hook useAlertas), então não há como divergirem.
 *
 * Fica num arquivo próprio para não criar dependência circular: periodicidade.ts já importa de
 * datas.ts; aqui importamos dos dois.
 *
 * Critérios (os mesmos já usados nas telas):
 * - Licença: expirada = crítico; até 15 dias = atenção.
 * - Manutenção não concluída: atrasada = crítico; até 7 dias = atenção.
 * - Condicionante pendente ou em andamento: vencida = crítico; até 15 dias = atenção. Cumprida e
 *   encerrada não geram alerta. Recorrentes usam o PRÓXIMO vencimento: ao chegar perto do novo
 *   ciclo, voltam a gerar alerta sem nada a fazer.
 * - Documento COM validade: vencida = crítico; até 15 dias = atenção. Não havia limite definido
 *   para documentos: adotamos os mesmos 15 dias das licenças (LIMITE_DOCUMENTO_DIAS).
 * - "Vence hoje" (0 dias) é atenção, não crítico: ainda dá para agir no prazo.
 * - Usinas inativas não geram alerta de nenhum tipo.
 */

export const LIMITE_DOCUMENTO_DIAS = LIMITE_ALERTA_DIAS;

export type TipoAlerta = 'licenca' | 'condicionante' | 'documento' | 'manutencao';
export type Gravidade = 'critica' | 'atencao';

export interface Alerta {
  id: string;
  tipo: TipoAlerta;
  gravidade: Gravidade;
  titulo: string;
  detalhe: string;
  usinaId: string;
  usinaNome: string;
  /** Dias até o vencimento (negativo = vencido). Data inválida = -9999 (falha segura: crítico e primeiro). */
  dias: number;
  href: string;
}

export const ROTULO_TIPO_ALERTA: Record<TipoAlerta, string> = {
  licenca: 'Licença', condicionante: 'Condicionante', documento: 'Documento', manutencao: 'Manutenção',
};

export interface FontesAlerta {
  usinas: readonly Usina[];
  licencas: readonly Licenca[];
  manutencoes: readonly Manutencao[];
  condicionantes: readonly Condicionante[];
  documentos: readonly Documento[];
}

const ORDEM_TIPO: Record<TipoAlerta, number> = { licenca: 0, condicionante: 1, documento: 2, manutencao: 3 };
const SEM_DATA = -9999;

/** Críticos primeiro; dentro de cada gravidade, o prazo mais urgente primeiro. */
export function compararAlertas(a: Alerta, b: Alerta): number {
  return (a.gravidade === b.gravidade ? 0 : a.gravidade === 'critica' ? -1 : 1)
    || a.dias - b.dias || ORDEM_TIPO[a.tipo] - ORDEM_TIPO[b.tipo] || a.id.localeCompare(b.id);
}

export function montarAlertas(f: FontesAlerta, agora = new Date()): Alerta[] {
  const ativas = new Map(f.usinas.filter((u) => u.status === 'ativa').map((u) => [u.id, u.nome]));
  const licencasPorId = new Map(f.licencas.map((l) => [l.id, l]));
  const alertas: Alerta[] = [];

  for (const l of f.licencas) {
    const usinaNome = ativas.get(l.usinaId);
    if (!usinaNome) continue;
    const status = calcularStatusLicenca(l.dataValidade, agora);
    if (status === 'valida') continue;
    alertas.push({
      id: `l-${l.id}`, tipo: 'licenca', gravidade: status === 'expirada' ? 'critica' : 'atencao',
      titulo: `${l.tipo} · ${l.numero}`, detalhe: `${usinaNome} — ${descreverPrazo(l.dataValidade, agora)}`,
      usinaId: l.usinaId, usinaNome, dias: diasAte(l.dataValidade, agora) ?? SEM_DATA,
      href: `/usinas/${l.usinaId}?aba=licencas`,
    });
  }

  for (const c of f.condicionantes) {
    const licenca = licencasPorId.get(c.licencaId);
    const usinaNome = licenca && ativas.get(licenca.usinaId);
    if (!licenca || !usinaNome) continue;
    const situacao = situacaoCondicionante(c, agora);
    if (situacao !== 'vencida' && situacao !== 'a_vencer') continue;
    const recorrente = c.periodicidade !== 'unica';
    alertas.push({
      id: `c-${c.id}`, tipo: 'condicionante', gravidade: situacao === 'vencida' ? 'critica' : 'atencao',
      titulo: `Condicionante ${c.codigo} · ${licenca.numero}`,
      detalhe: `${usinaNome} — ${recorrente ? 'vencimento do período: ' : ''}${descreverPrazo(c.prazo, agora)}`,
      usinaId: licenca.usinaId, usinaNome, dias: diasAte(c.prazo, agora) ?? SEM_DATA,
      href: `/condicionantes?licenca=${c.licencaId}&situacao=${situacao}`,
    });
  }

  for (const d of f.documentos) {
    const usinaNome = ativas.get(d.usinaId);
    if (!usinaNome || !d.validade) continue;
    const dias = diasAte(d.validade, agora) ?? SEM_DATA;
    if (dias > LIMITE_DOCUMENTO_DIAS) continue;
    alertas.push({
      id: `d-${d.id}`, tipo: 'documento', gravidade: dias < 0 ? 'critica' : 'atencao',
      titulo: d.titulo, detalhe: `${usinaNome} — validade: ${descreverPrazo(d.validade, agora)}`,
      usinaId: d.usinaId, usinaNome, dias,
      href: `/usinas/${d.usinaId}?aba=documentos`,
    });
  }

  for (const m of f.manutencoes) {
    const usinaNome = ativas.get(m.usinaId);
    if (!usinaNome || m.status === 'concluida') continue;
    const dias = diasAte(m.prazo, agora) ?? SEM_DATA;
    if (dias > LIMITE_MANUTENCAO_DIAS) continue;
    alertas.push({
      id: `m-${m.id}`, tipo: 'manutencao', gravidade: dias < 0 ? 'critica' : 'atencao',
      titulo: m.titulo, detalhe: `${usinaNome} — ${descreverPrazo(m.prazo, agora)}`,
      usinaId: m.usinaId, usinaNome, dias,
      href: `/usinas/${m.usinaId}?aba=manutencoes`,
    });
  }

  return alertas.sort(compararAlertas);
}

/** Contagem por tipo e gravidade, para os indicadores (sempre derivada da mesma lista). */
export function resumirAlertas(alertas: readonly Alerta[]) {
  const vazio = () => ({ critica: 0, atencao: 0 });
  const porTipo: Record<TipoAlerta, { critica: number; atencao: number }> = {
    licenca: vazio(), condicionante: vazio(), documento: vazio(), manutencao: vazio(),
  };
  for (const a of alertas) porTipo[a.tipo][a.gravidade]++;
  return {
    total: alertas.length,
    criticos: alertas.filter((a) => a.gravidade === 'critica').length,
    atencao: alertas.filter((a) => a.gravidade === 'atencao').length,
    porTipo,
  };
}
