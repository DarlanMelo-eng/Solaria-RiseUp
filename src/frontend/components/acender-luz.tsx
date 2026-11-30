'use client';
import { useEffect, useRef } from 'react';

/**
 * Acende o sol do painel de acesso só DEPOIS que a página já foi desenhada e hidratada (Lote 18).
 * As camadas de luz custam pintura; medido com a CPU 4x mais lenta, desenhá-las junto com o
 * formulário atrasava o momento em que dá para digitar. Assim o formulário vem primeiro e o sol
 * nasce logo em seguida. Marca o elemento pai com data-luz="acesa" (ver globals.css).
 */
export function AcenderLuz() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const alvo = ref.current?.parentElement;
    if (!alvo) return;
    let id = requestAnimationFrame(() => { id = requestAnimationFrame(() => { alvo.dataset.luz = 'acesa'; }); });
    return () => cancelAnimationFrame(id);
  }, []);
  return <span ref={ref} hidden />;
}
