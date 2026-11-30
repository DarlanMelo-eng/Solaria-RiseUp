import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HojeInicial, useHoje } from '@/frontend/hooks/useHoje';
import { hojeServidor } from '@/backend/lib/fuso';

/*
 * Pendência de fuso (encerramento): o HTML do servidor usa a data do NEGÓCIO (FUSO_HORARIO), passada
 * pelo layout, e não a do relógio do servidor. Assim a hidratação encontra a mesma data no navegador,
 * qualquer que seja o fuso do servidor. (Reproduzido em produção: servidor em Pacific/Pago_Pago e
 * navegador em America/Sao_Paulo davam erro #418 em 7 telas; depois da correção, 0.)
 */
function MostrarHoje() { return createElement('span', null, useHoje()); }

describe('data de hoje no servidor e na hidratação', () => {
  it('a renderização do servidor usa a data recebida do layout', () => {
    const html = renderToStaticMarkup(createElement(HojeInicial, { valor: '2030-01-02' }, createElement(MostrarHoje)));
    expect(html).toBe('<span>2030-01-02</span>');
  });
  it('a data do negócio segue o fuso configurado, não o do relógio do servidor', () => {
    // 02:30 UTC de 5/12 ainda é 4/12 em Recife (UTC-3).
    expect(hojeServidor(new Date('2026-12-05T02:30:00Z'))).toBe('2026-12-04');
    expect(hojeServidor(new Date('2026-12-05T03:30:00Z'))).toBe('2026-12-05');
  });
});
