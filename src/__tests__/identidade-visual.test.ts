import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { enviarComProgresso, ApiError } from '@/frontend/hooks/useApi';
import { Avatar } from '@/frontend/components/avatar';
import { FiltroSegmentado } from '@/frontend/components/ui';
import PaginaInicial from '@/app/page';

/*
 * Lote 18 (experiência e identidade visual): o que dá para conferir sem navegador. A parte visual
 * (sol, revelação ao rolar, telas) é conferida no navegador em produção; ver o relatório do lote.
 */
const ler = (f: string) => readFileSync(path.resolve(__dirname, '..', f), 'utf8');

/** XMLHttpRequest falso: registra o envio e deixa o teste decidir progresso e resposta. */
class XhrFalso {
  static ultimo: XhrFalso;
  upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  status = 0;
  responseText = '';
  responseType = '';
  metodo = '';
  url = '';
  corpo: unknown;
  constructor() { XhrFalso.ultimo = this; }
  open(metodo: string, url: string) { this.metodo = metodo; this.url = url; }
  send(corpo: unknown) { this.corpo = corpo; }
  responder(status: number, corpo: unknown) { this.status = status; this.responseText = JSON.stringify(corpo); this.onload?.(); }
}

afterEach(() => vi.unstubAllGlobals());

describe('envio de documento com progresso real', () => {
  it('informa o progresso do upload e devolve o JSON da API', async () => {
    vi.stubGlobal('XMLHttpRequest', XhrFalso);
    const progresso: number[] = [];
    const form = new FormData();
    const p = enviarComProgresso<{ id: string }>('/api/documentos', form, (f) => progresso.push(f));
    const xhr = XhrFalso.ultimo;
    expect([xhr.metodo, xhr.url, xhr.corpo]).toEqual(['POST', '/api/documentos', form]);
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 25, total: 100 });
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 100, total: 100 });
    xhr.responder(201, { id: 'd1' });
    await expect(p).resolves.toEqual({ id: 'd1' });
    expect(progresso).toEqual([0.25, 1, 1]);
  });

  it('erro da API chega com mensagem e detalhes; falha de rede vira status 0 em português', async () => {
    vi.stubGlobal('XMLHttpRequest', XhrFalso);
    const p = enviarComProgresso('/api/documentos', new FormData());
    XhrFalso.ultimo.responder(422, { erro: 'Dados inválidos', detalhes: { titulo: 'Informe o título' } });
    await expect(p).rejects.toMatchObject({ status: 422, message: 'Dados inválidos', detalhes: { titulo: 'Informe o título' } });
    const rede = enviarComProgresso('/api/documentos', new FormData());
    XhrFalso.ultimo.onerror?.();
    const e = await rede.catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ status: 0, message: /Não foi possível concluir a operação/ });
  });

  it('sessão expirada (401) leva ao login, como o resto do sistema', async () => {
    vi.stubGlobal('XMLHttpRequest', XhrFalso);
    const replace = vi.fn();
    vi.stubGlobal('window', { location: { origin: 'http://localhost:3000', pathname: '/documentos', search: '', replace } });
    const p = enviarComProgresso('/api/documentos', new FormData());
    XhrFalso.ultimo.responder(401, { erro: 'Não autenticado' });
    await expect(p).rejects.toMatchObject({ status: 401 });
    expect(String(replace.mock.calls[0][0])).toBe('http://localhost:3000/login?next=%2Fdocumentos');
  });
});

describe('avatar e filtro em segmentos', () => {
  it('com foto mostra a imagem (tamanho fixo, sem deslocar o layout); sem foto, as iniciais', () => {
    const com = renderToStaticMarkup(createElement(Avatar, { nome: 'Ana Souza', cor: 'verde', foto: '/api/perfil/foto?v=abc' }));
    expect(com).toContain('src="/api/perfil/foto?v=abc"');
    expect(com).toMatch(/width="36" height="36"/);
    const sem = renderToStaticMarkup(createElement(Avatar, { nome: 'Ana Souza', cor: 'verde', foto: null }));
    expect(sem).not.toContain('<img');
    expect(sem).toContain('AS');
  });

  it('segmentos são botões com aria-pressed num grupo rotulado, com a contagem de cada opção', () => {
    const html = renderToStaticMarkup(createElement(FiltroSegmentado<'a' | 'b'>, {
      rotulo: 'Situação', valor: 'b', aoMudar: () => undefined,
      opcoes: [{ valor: 'a', rotulo: 'Todas', total: 3 }, { valor: 'b', rotulo: 'Vencidas', total: 1, tom: 'critico' }],
    }));
    expect(html).toContain('role="group" aria-label="Situação"');
    expect(html).toMatch(/aria-pressed="false"[^>]*>Todas<span[^>]*>3<\/span>/);
    expect(html).toMatch(/aria-pressed="true"[^>]*>Vencidas<span[^>]*bg-red-50[^>]*>1<\/span>/);
  });
});

describe('página pública', () => {
  const html = renderToStaticMarkup(createElement(PaginaInicial));

  it('tem a mensagem principal, os seis módulos e o acesso à plataforma', () => {
    expect(html).toContain('Energia que transforma.');
    expect(html).toContain('Gestão que simplifica.');
    for (const modulo of ['Usinas', 'Licenças e conformidade', 'Manutenções', 'Condicionantes', 'Documentos', 'Indicadores e alertas']) {
      expect(html, modulo).toContain(`>${modulo}</h3>`);
    }
    expect(html).toContain('href="/login"');
    expect(html).toContain('usam dados de exemplo');
  });

  it('sem JavaScript tudo aparece: nenhum bloco nasce escondido pela revelação ao rolar', () => {
    expect(html).toContain('data-revelar=""');
    expect(html).not.toContain('aguardando');
  });

  it('não depende de imagens ou fontes externas (funciona sem internet na apresentação)', () => {
    expect(html).not.toMatch(/<img[^>]+src="https?:/);
    expect(html).not.toMatch(/url\(["']?https?:/);
    expect(ler('app/globals.css')).not.toMatch(/https?:\/\//);
  });

  it('o sol e o campo solar só animam transform e opacity, e respeitam o movimento reduzido', () => {
    const css = ler('app/globals.css');
    const quadros = [...css.matchAll(/@keyframes (sol-[a-z]+|nevoa-derivar|ondas-derivar|campo-reflexo) \{([^@]*?)\}\s*\}/g)];
    expect(quadros.map((q) => q[1]).sort()).toEqual(['campo-reflexo', 'nevoa-derivar', 'ondas-derivar', 'sol-girar', 'sol-nascer', 'sol-reflexo', 'sol-respirar']);
    for (const [, nome, corpo] of quadros) {
      const propriedades = [...corpo.matchAll(/([a-z-]+)\s*:/g)].map((m) => m[1]);
      expect(propriedades.every((p) => p === 'opacity' || p === 'transform'), nome).toBe(true);
    }
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*:is\(\.auth-ceu, \.auth-sol, \.sol-camadas > span/);
    expect(css).toMatch(/\.landing-sol, \.campo-reflexo \{ animation: none; \}/);
  });
});
