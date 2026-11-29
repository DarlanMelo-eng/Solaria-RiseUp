/** Autoridade HTTP canônica. O proxy de entrada deve preservar Host e remover cabeçalhos forjados.
 * Nunca aceitar X-Forwarded-Host de um cliente como prova de identidade do servidor. */
export function hostAutorizado(host: string | null, urlRequisicao: string, appUrl = process.env.APP_URL): boolean {
  try {
    if (!appUrl) return false;
    const canonica = new URL(appUrl);
    if (!['http:', 'https:'].includes(canonica.protocol) || canonica.username || canonica.password) return false;
    const autoridade = host ?? new URL(urlRequisicao).host;
    if (!autoridade || /[\s\\/@?#,]/.test(autoridade)) return false;
    return new URL(`${canonica.protocol}//${autoridade}`).host === canonica.host;
  } catch { return false; }
}
