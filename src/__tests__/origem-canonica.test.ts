import { describe, expect, it, vi, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { proxy } from '@/proxy';
import { hostAutorizado } from '@/backend/lib/origem';

afterEach(() => vi.unstubAllEnvs());
describe('Host canônico (Lote 19)', () => {
  const origem = 'http://localhost:3000';
  it('compara host e porta exatos, rejeita cabeçalhos ambíguos e configuração ausente', () => {
    expect(hostAutorizado('localhost:3000', origem, origem)).toBe(true);
    expect(hostAutorizado('localhost:3001', origem, origem)).toBe(false);
    expect(hostAutorizado('127.0.0.1:3000', origem, origem)).toBe(false);
    expect(hostAutorizado('localhost:3000,evil.test', origem, origem)).toBe(false);
    expect(hostAutorizado('localhost:3000', origem, '')).toBe(false);
  });
  it('recusa a porta alternativa inclusive nas páginas públicas e APIs de leitura', async () => {
    vi.stubEnv('APP_URL', origem);
    for (const caminho of ['/', '/login', '/dashboard', '/api/dados', '/api/perfil/foto']) {
      const req = new NextRequest(`http://localhost:3001${caminho}`, { headers: { host: 'localhost:3001', 'x-forwarded-host': 'localhost:3000' } });
      expect((await proxy(req)).status).toBe(403);
    }
  });
  it('permite página pública na origem configurada', async () => {
    vi.stubEnv('APP_URL', origem);
    const r = await proxy(new NextRequest(origem, { headers: { host: 'localhost:3000' } }));
    expect(r.headers.get('x-middleware-next')).toBe('1');
  });
});
