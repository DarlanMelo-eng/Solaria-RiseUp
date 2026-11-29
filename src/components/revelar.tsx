'use client';
import { useEffect } from 'react';

/**
 * Revelação ao rolar (Lote 18) para a página pública. Sem JavaScript, ou com movimento reduzido, tudo
 * já aparece pronto: o estado "aguardando" só é aplicado DEPOIS da hidratação e só aos blocos que
 * ainda estão abaixo da tela (o que já está visível nunca pisca). Um único IntersectionObserver;
 * cada bloco é revelado uma vez e deixa de ser observado. Não bloqueia a rolagem nem atrasa nada.
 */
export function RevelarAoRolar() {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
    const blocos = [...document.querySelectorAll<HTMLElement>('[data-revelar]')]
      .filter((el) => el.getBoundingClientRect().top > window.innerHeight * 0.92);
    if (!blocos.length) return;
    const observador = new IntersectionObserver((entradas) => {
      for (const e of entradas) {
        if (!e.isIntersecting) continue;
        (e.target as HTMLElement).dataset.revelar = 'visivel';
        observador.unobserve(e.target);
      }
    }, { rootMargin: `0px 0px -${Math.floor(window.innerHeight * 0.08)}px 0px`, threshold: 0.12 });
    for (const el of blocos) {
      el.dataset.revelar = 'aguardando';
      observador.observe(el);
    }
    return () => {
      observador.disconnect();
      // Se o componente sair da tela antes de revelar tudo, nada fica escondido.
      for (const el of blocos) el.dataset.revelar = 'visivel';
    };
  }, []);
  return null;
}
