import { describe, expect, it } from 'vitest';
import { conferirUrlsDeTeste } from './banco-teste';

describe('Proteção do banco de testes', () => {
  const teste = 'postgresql://local:teste@localhost:5432/solaria_test';
  it('aceita banco de teste separado', () => {
    expect(conferirUrlsDeTeste(teste, 'postgresql://local:teste@localhost/solaria_final')).toBe(teste);
  });
  it('rejeita mesmo banco com portas escritas de forma diferente', () => {
    expect(() => conferirUrlsDeTeste(teste, 'postgresql://local:teste@localhost/solaria_test')).toThrow();
  });
  it('rejeita banco principal e parâmetros de destino', () => {
    expect(() => conferirUrlsDeTeste(teste.replace('solaria_test', 'solaria_final'), undefined)).toThrow();
    expect(() => conferirUrlsDeTeste(teste + '?host=outro', undefined)).toThrow();
    expect(() => conferirUrlsDeTeste(teste, 'postgresql://local:teste@localhost/solaria_final?database=solaria_test')).toThrow();
  });
});
