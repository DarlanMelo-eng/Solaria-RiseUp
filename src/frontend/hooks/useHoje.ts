'use client';
import { createContext, createElement, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { hojeISO } from '@/shared/utils/datas';

/*
 * A data de hoje (AAAA-MM-DD, fuso do navegador, o mesmo de todo o cálculo de prazos das telas) que
 * MUDA à meia-noite. Sem consultar o servidor: um único temporizador até a próxima meia-noite, mais
 * uma conferência quando a aba volta a ficar visível ou a janela ganha foco (um notebook que
 * dormiu durante a virada atrasa o temporizador). Quem usa o valor como dependência recalcula prazos,
 * alertas e indicadores sozinho.
 */

const ouvintes = new Set<() => void>();
let temporizador: ReturnType<typeof setTimeout> | undefined;

function msAteAmanha(agora = new Date()) {
  const amanha = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1, 0, 0, 1);
  return amanha.getTime() - agora.getTime();
}
function avisar() { for (const f of ouvintes) f(); }
function agendar() {
  clearTimeout(temporizador);
  temporizador = setTimeout(() => { avisar(); agendar(); }, msAteAmanha());
}
function conferir() { if (document.visibilityState === 'visible') { avisar(); agendar(); } }

function assinar(ouvinte: () => void) {
  ouvintes.add(ouvinte);
  if (ouvintes.size === 1) {
    agendar();
    document.addEventListener('visibilitychange', conferir);
    window.addEventListener('focus', conferir);
  }
  return () => {
    ouvintes.delete(ouvinte);
    if (ouvintes.size === 0) {
      clearTimeout(temporizador);
      document.removeEventListener('visibilitychange', conferir);
      window.removeEventListener('focus', conferir);
    }
  };
}

/*
 * Data usada na renderização do SERVIDOR e na hidratação (encerramento do Lote 18). Antes, o servidor
 * usava a data do próprio relógio e o navegador a dele: com o servidor em outro fuso (UTC numa nuvem,
 * por exemplo, entre 21h e meia-noite no Brasil) os dias diferiam e todas as telas com prazos davam
 * erro de hidratação (#418, reproduzido). Agora o layout passa a data do negócio (FUSO_HORARIO), a
 * mesma no HTML e na hidratação; logo depois o navegador assume a data local, sem erro.
 */
const HojeDoServidor = createContext<string | null>(null);
export function HojeInicial({ valor, children }: { valor: string; children?: ReactNode }) {
  return createElement(HojeDoServidor.Provider, { value: valor }, children);
}

/** Só muda quando a DATA muda (o React compara a string): avisar sem virar o dia não re-renderiza. */
export function useHoje() {
  const inicial = useContext(HojeDoServidor);
  return useSyncExternalStore(assinar, () => hojeISO(), () => inicial ?? hojeISO());
}

export const _paraTestes = { msAteAmanha };
