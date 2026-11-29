import { Pool } from 'pg';

/** A suite pode alterar a estrutura: execute somente num banco descartável solaria_test. */
export function conferirUrlsDeTeste(teste: string | undefined, principal: string | undefined): string {
  if (!teste) throw new Error('TEST_DATABASE_URL ausente.');
  const interpretar = (valor: string) => {
    try { return new URL(valor); } catch { throw new Error('URL PostgreSQL inválida.'); }
  };
  const url = interpretar(teste);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || decodeURIComponent(url.pathname) !== '/solaria_test' || url.search || url.hash) {
    throw new Error('TEST_DATABASE_URL deve apontar para solaria_test, sem parâmetros de conexão adicionais.');
  }
  if (principal) {
    const app = interpretar(principal);
    if (!['postgres:', 'postgresql:'].includes(app.protocol) || !app.hostname || !app.pathname || app.pathname === '/' || decodeURIComponent(app.pathname) === '/solaria_test' || [...app.searchParams.keys()].some(k => ['database', 'dbname', 'host', 'hostaddr', 'port', 'service', 'options', 'user'].includes(k.toLowerCase()))) {
      throw new Error('DATABASE_URL não pode apontar para solaria_test nem substituir o destino por parâmetros.');
    }
  }
  return teste;
}

export async function validarBancoTeste(): Promise<string> {
  const url = conferirUrlsDeTeste(process.env.TEST_DATABASE_URL, process.env.DATABASE_URL);
  const verificacao = new Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 5000 });
  try {
    const { rows } = await verificacao.query<{ banco: string }>('SELECT current_database() AS banco');
    if (rows[0]?.banco !== 'solaria_test') throw new Error('Banco conectado não é solaria_test.');
    return url;
  } finally {
    await verificacao.end();
  }
}
