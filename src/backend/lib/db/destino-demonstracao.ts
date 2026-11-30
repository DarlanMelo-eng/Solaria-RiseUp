/** Somente a URL explícita de um PostgreSQL local, sem parâmetros que alterem o destino. */
export function conferirDestinoDemonstracao(valor: string | undefined, ambiente: string | undefined, confirmado: boolean) {
  let url: URL;
  try { url = new URL(valor ?? ''); } catch { throw new Error('DATABASE_URL inválida.'); }
  if (ambiente === 'production' || !['postgres:', 'postgresql:'].includes(url.protocol)
      || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      || url.search || url.hash || decodeURIComponent(url.pathname) !== '/solaria_final' || !confirmado) {
    throw new Error('Carga permitida somente no solaria_final local, fora de produção, sem parâmetros adicionais e com --confirmar=solaria_final.');
  }
}
