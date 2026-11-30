'use client';
import { useMemo } from 'react';
import { useDados, useDocumentos } from './useApi';
import { useHoje } from './useHoje';
import type { Documento } from '@/shared/types/solar';
import { montarAlertas, type Alerta } from '@/shared/utils/alertas';

/** Meio-dia (hora local) de uma data AAAA-MM-DD: o mesmo dia para todo o cálculo de prazos. */
const SEM_DOCUMENTOS: Documento[] = [];

export const meioDia = (iso: string) => new Date(`${iso}T12:00:00`);

export interface EstadoAlertas {
  alertas: Alerta[];
  /** Enquanto carrega ou se falhou, NÃO há como afirmar "tudo em dia". */
  carregando: boolean;
  erro: boolean;
  recarregar: () => void;
}

/**
 * Alertas de todo o sistema, calculados no navegador a partir das MESMAS consultas que as telas já
 * usam (['dados'] e ['documentos']): nenhuma requisição extra e nenhum byte de arquivo (a lista de
 * documentos só traz metadados). Quando um cadastro muda, o cache muda e os alertas acompanham,
 * sem recarregar a página.
 */
export function useAlertas(): EstadoAlertas {
  const dados = useDados();
  const docs = useDocumentos();
  const { usinas, licencas, manutencoes, condicionantes } = dados;
  const documentos = docs.erro || docs.carregando ? SEM_DOCUMENTOS : docs.documentos;
  // Recalcula na virada do dia: "vence amanhã" vira "vence hoje" sem recarregar a página.
  const hoje = useHoje();
  const alertas = useMemo(
    () => montarAlertas({ usinas, licencas, manutencoes, condicionantes, documentos }, meioDia(hoje)),
    [usinas, licencas, manutencoes, condicionantes, documentos, hoje],
  );
  const carregando = dados.carregando || docs.carregando;
  const erro = dados.erro || docs.erro;
  return {
    alertas: dados.carregando || dados.erro ? [] : alertas,
    carregando,
    erro,
    recarregar: () => { if (dados.erro) dados.recarregar(); if (docs.erro) docs.recarregar(); },
  };
}
