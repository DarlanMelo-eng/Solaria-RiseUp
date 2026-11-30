type Leitura = { ok: true; corpo: Uint8Array<ArrayBuffer> } | { ok: false; excedeu: boolean };

/**
 * Lê o corpo em fluxo e para assim que passar de `limite`, sem guardar o resto. Não confia no
 * Content-Length: um cliente pode declarar pouco e mandar muito, ou não declarar nada.
 */
export async function lerComLimite(corpo: ReadableStream<Uint8Array> | null, limite: number): Promise<Leitura> {
  if (!corpo) return { ok: true, corpo: new Uint8Array(new ArrayBuffer(0)) };
  const leitor = corpo.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      total += value.byteLength;
      if (total > limite) {
        void leitor.cancel().catch(() => undefined);
        return { ok: false, excedeu: true };
      }
      partes.push(value);
    }
  } catch {
    return { ok: false, excedeu: false };
  } finally {
    leitor.releaseLock();
  }
  const junto = new Uint8Array(new ArrayBuffer(total));
  let pos = 0;
  for (const p of partes) { junto.set(p, pos); pos += p.byteLength; }
  return { ok: true, corpo: junto };
}

/** Formulários JSON têm apenas campos curtos; arquivos usam multipart separado. */
export const LIMITE_CORPO_JSON = 64 * 1024;

export async function lerJsonLimitado(corpo: ReadableStream<Uint8Array> | null): Promise<
  { ok: true; dados: unknown } | { ok: false; status: 400 | 413 }
> {
  const leitura = await lerComLimite(corpo, LIMITE_CORPO_JSON);
  if (!leitura.ok) return { ok: false, status: leitura.excedeu ? 413 : 400 };
  try {
    const dados: unknown = JSON.parse(new TextDecoder().decode(leitura.corpo));
    return { ok: true, dados };
  } catch { return { ok: false, status: 400 }; }
}
