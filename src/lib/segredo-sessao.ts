/** Formatos produzidos por um gerador de 32 bytes. Não prova aleatoriedade; rejeita padrões óbvios. */
export function segredoSessaoValido(valor: string | undefined): valor is string {
  if (!valor) return false;
  try {
    let bytes: number[];
    if (/^[0-9a-f]{64}$/i.test(valor)) {
      bytes = Array.from({ length: 32 }, (_, i) => parseInt(valor.slice(i * 2, i * 2 + 2), 16));
    } else if (/^[A-Za-z0-9+/]{43}=$/.test(valor)) {
      const bruto = atob(valor);
      if (btoa(bruto) !== valor) return false;
      bytes = Array.from(bruto, (c) => c.charCodeAt(0));
    } else return false;
    return bytes.length === 32 && new Set(bytes).size >= 16 && !bytes.every((b, i) => i === 0 || b === (bytes[i - 1] + 1) % 256);
  } catch { return false; }
}
