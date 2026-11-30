import { describe, expect, it } from 'vitest';
import { conferirDestinoDemonstracao } from '@/backend/lib/db/destino-demonstracao';
import { lerJsonLimitado, LIMITE_CORPO_JSON } from '@/backend/lib/corpo';

const url = 'postgresql://demo:exemplo@localhost:5432/solaria_final';
describe('Travas da entrega', () => {
  it('seed aceita apenas destino local explicitamente confirmado', () => {
    expect(() => conferirDestinoDemonstracao(url, 'development', true)).not.toThrow();
    expect(() => conferirDestinoDemonstracao(url, 'production', true)).toThrow();
    expect(() => conferirDestinoDemonstracao(url, 'development', false)).toThrow();
    expect(() => conferirDestinoDemonstracao(url.replace('localhost', 'db.internal'), 'development', true)).toThrow();
    expect(() => conferirDestinoDemonstracao(url + '?host=db.internal', 'development', true)).toThrow();
    expect(() => conferirDestinoDemonstracao(url.replace('solaria_final', 'solaria_test'), 'development', true)).toThrow();
  });
  it('JSON válido e inválido preservam o comportamento', async () => {
    expect(await lerJsonLimitado(new Request('http://localhost', { method: 'POST', body: '{"nome":"Olá"}' }).body)).toEqual({ ok: true, dados: { nome: 'Olá' } });
    expect(await lerJsonLimitado(new Request('http://localhost', { method: 'POST', body: '{' }).body)).toEqual({ ok: false, status: 400 });
  });
  it('corpo JSON em partes acima do limite é recusado por bytes', async () => {
    const fluxo = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array(LIMITE_CORPO_JSON)); c.enqueue(new Uint8Array(1)); c.close(); } });
    expect(await lerJsonLimitado(fluxo)).toEqual({ ok: false, status: 413 });
  });
});
