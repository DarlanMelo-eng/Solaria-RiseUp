import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { MIMES_FOTO, TAMANHO_MAXIMO_FOTO } from '@/backend/lib/db/schema';
import { lerPng, linhasPng, validarEstruturaImagem, type MimeImagem } from '@/shared/utils/imagem';

/*
 * Foto de perfil (Lote 18): validação no servidor. A tela já recorta e reduz a foto para 512×512,
 * mas a API não confia nisso: confere tamanho, tipo e estrutura pelo conteúdo e as dimensões pelo
 * cabeçalho. O arquivo só é servido como imagem isolada (CSP sandbox + nosniff, ver proxy.ts).
 */

export { TAMANHO_MAXIMO_FOTO };
export const LADO_MINIMO_FOTO = 64;
export const LADO_MAXIMO_FOTO = 1024;
const EXTENSAO: Record<MimeImagem, string> = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' };

/**
 * PNG: além da estrutura, DESCOMPACTA os pixels e confere que há exatamente uma linha completa para
 * cada linha da imagem, cada uma com um filtro válido (0 a 4). O limite de saída impede uma "bomba"
 * de descompressão. JPEG e WebP não têm decodificador no Node sem dependências novas: para eles vale
 * a conferência completa da estrutura e do tamanho mínimo dos dados de pixels (utils/imagem.ts).
 */
function conferirPixelsPng(bytes: Uint8Array): string | null {
  const info = lerPng(bytes);
  if (typeof info === 'string') return info;
  const passadas = linhasPng(info);
  const esperado = passadas.reduce((total, p) => total + p.altura * (1 + p.bytesLinha), 0);
  let pixels: Buffer;
  try {
    pixels = inflateSync(Buffer.concat(info.idat), { maxOutputLength: esperado + 1 });
  } catch {
    return 'pixels do PNG corrompidos ou incompletos';
  }
  if (pixels.length !== esperado) return 'quantidade de pixels do PNG não confere com as dimensões';
  let pos = 0;
  for (const p of passadas) {
    for (let y = 0; y < p.altura; y++, pos += 1 + p.bytesLinha) if (pixels[pos] > 4) return 'linha do PNG com filtro inválido';
  }
  return null;
}

export type FotoPreparada = { ok: true; mime: MimeImagem; largura: number; altura: number; sha256: string };
export type FotoRecusada = { ok: false; status: 400 | 413 | 415 | 422; erro: string };

const MAXIMO_KB = Math.round(TAMANHO_MAXIMO_FOTO / 1024);

export function prepararFoto(bytes: Uint8Array, tamanhoDeclarado?: number): FotoPreparada | FotoRecusada {
  if (tamanhoDeclarado !== undefined && tamanhoDeclarado > TAMANHO_MAXIMO_FOTO) {
    return { ok: false, status: 413, erro: `A foto ajustada passa de ${MAXIMO_KB} KB` };
  }
  if (bytes.length === 0) return { ok: false, status: 400, erro: 'A foto chegou vazia' };
  if (bytes.length > TAMANHO_MAXIMO_FOTO) return { ok: false, status: 413, erro: `A foto ajustada passa de ${MAXIMO_KB} KB` };
  if (tamanhoDeclarado !== undefined && tamanhoDeclarado !== bytes.length) {
    return { ok: false, status: 400, erro: 'A foto chegou incompleta. Envie de novo' };
  }
  const estrutura = validarEstruturaImagem(bytes);
  if (!estrutura.ok) {
    return { ok: false, status: 415, erro: 'O arquivo não é uma imagem JPEG, PNG ou WebP válida' };
  }
  const { mime, largura, altura } = estrutura.cabecalho;
  if (!(MIMES_FOTO as readonly string[]).includes(mime)) return { ok: false, status: 415, erro: 'Use JPEG, PNG ou WebP' };
  if (largura < LADO_MINIMO_FOTO || altura < LADO_MINIMO_FOTO || largura > LADO_MAXIMO_FOTO || altura > LADO_MAXIMO_FOTO) {
    return { ok: false, status: 422, erro: `A foto ajustada deve ter entre ${LADO_MINIMO_FOTO} e ${LADO_MAXIMO_FOTO} pixels de lado` };
  }
  // Só depois de limitar as dimensões (no máximo 1024×1024): a descompactação fica pequena.
  if (mime === 'image/png' && conferirPixelsPng(bytes)) {
    return { ok: false, status: 415, erro: 'O arquivo não é uma imagem JPEG, PNG ou WebP válida' };
  }
  return { ok: true, mime, largura, altura, sha256: createHash('sha256').update(bytes).digest('hex') };
}

/** URL versionada pelo conteúdo: trocar a foto muda a URL, e as telas abertas trocam a imagem na hora. */
export const urlFoto = (sha256: string) => `/api/perfil/foto?v=${sha256.slice(0, 16)}`;

/**
 * Cabeçalhos da foto. Sem cache, como todo /api (next.config.ts): num computador compartilhado a
 * foto não fica guardada no navegador. É pequena (512×512 comprimida) e o cabeçalho do sistema não a
 * busca de novo ao trocar de página. A CSP sandbox é aplicada no proxy.
 */
export function cabecalhosFoto(f: { mime: string; tamanho: number }): HeadersInit {
  return {
    'Content-Type': f.mime,
    'Content-Length': String(f.tamanho),
    'Content-Disposition': `inline; filename="foto-perfil.${EXTENSAO[f.mime as MimeImagem] ?? 'img'}"`,
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Cache-Control': 'private, no-store',
  };
}
