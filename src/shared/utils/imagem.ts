/*
 * Leitura de imagens pelo CONTEÚDO (Lote 18), sem dependências e sem decodificar pixels.
 * Roda no navegador e no servidor:
 * - `lerCabecalhoImagem`: tipo e dimensões pelo cabeçalho. O navegador usa antes de decodificar a
 *   foto escolhida, para recusar cedo um arquivo que não é imagem ou que é grande demais em pixels
 *   (uma "bomba de descompressão" de 30.000×30.000 trava o celular antes de qualquer aviso).
 * - `validarEstruturaImagem`: não confia só no cabeçalho. Percorre o arquivo inteiro: no JPEG, cada
 *   segmento, o quadro, as tabelas e a existência e o tamanho mínimo dos dados de pixels (scan); no
 *   PNG, a ordem e o CRC de cada bloco e a coerência do IHDR; no WebP, os blocos RIFF e o bitstream
 *   (quadro-chave, partições, dimensões iguais às do cabeçalho). Recusa animação e qualquer dado depois
 *   do fim da imagem. O servidor ainda DESCOMPACTA os pixels do PNG (lib/foto-perfil.ts).
 * A extensão e o tipo informados pelo navegador nunca são usados.
 */

export type MimeImagem = 'image/jpeg' | 'image/png' | 'image/webp';
export type Cabecalho = { mime: MimeImagem; largura: number; altura: number };
export type Estrutura = { ok: true; cabecalho: Cabecalho } | { ok: false; motivo: string };

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const comeca = (b: Uint8Array, assinatura: number[], em = 0) =>
  b.length >= em + assinatura.length && assinatura.every((v, i) => b[em + i] === v);
const ascii = (b: Uint8Array, em: number, n: number) => String.fromCharCode(...b.subarray(em, em + n));
const u16be = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1];
const u32be = (b: Uint8Array, i: number) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
const u32le = (b: Uint8Array, i: number) => b[i] + (b[i + 1] << 8) + (b[i + 2] << 16) + ((b[i + 3] << 24) >>> 0);
const u24le = (b: Uint8Array, i: number) => b[i] + (b[i + 1] << 8) + (b[i + 2] << 16);

// Marcadores SOF do JPEG (com as dimensões). C4, C8 e CC não são SOF.
const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function cabecalhoJpeg(b: Uint8Array): Cabecalho | null {
  if (!comeca(b, [0xff, 0xd8, 0xff])) return null;
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null;
    let m = b[i + 1];
    while (m === 0xff && i + 2 < b.length) { i++; m = b[i + 1]; } // bytes de preenchimento
    i += 2;
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) continue; // marcadores sem comprimento
    if (m === 0xd9 || m === 0xda) return null; // fim ou dados antes de achar as dimensões
    if (i + 2 > b.length) return null;
    const tamanho = u16be(b, i);
    if (tamanho < 2) return null;
    if (SOF.has(m)) {
      if (i + 7 > b.length) return null;
      return { mime: 'image/jpeg', altura: u16be(b, i + 3), largura: u16be(b, i + 5) };
    }
    i += tamanho;
  }
  return null;
}

function cabecalhoPng(b: Uint8Array): Cabecalho | null {
  if (!comeca(b, PNG) || b.length < 24 || ascii(b, 12, 4) !== 'IHDR' || u32be(b, 8) !== 13) return null;
  return { mime: 'image/png', largura: u32be(b, 16), altura: u32be(b, 20) };
}

function cabecalhoWebp(b: Uint8Array): Cabecalho | null {
  if (b.length < 30 || ascii(b, 0, 4) !== 'RIFF' || ascii(b, 8, 4) !== 'WEBP') return null;
  const tipo = ascii(b, 12, 4);
  if (tipo === 'VP8 ') {
    // Quadro-chave: 3 bytes de cabeçalho, código 9d 01 2a, depois largura e altura (14 bits).
    if (!comeca(b, [0x9d, 0x01, 0x2a], 23)) return null;
    return { mime: 'image/webp', largura: (b[26] | (b[27] << 8)) & 0x3fff, altura: (b[28] | (b[29] << 8)) & 0x3fff };
  }
  if (tipo === 'VP8L') {
    if (b[20] !== 0x2f) return null;
    const bits = u32le(b, 21);
    return { mime: 'image/webp', largura: (bits & 0x3fff) + 1, altura: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (tipo === 'VP8X') return { mime: 'image/webp', largura: u24le(b, 24) + 1, altura: u24le(b, 27) + 1 };
  return null;
}

/** Tipo e dimensões pelo cabeçalho, ou null se não for JPEG, PNG ou WebP reconhecível. */
export function lerCabecalhoImagem(b: Uint8Array): Cabecalho | null {
  const c = cabecalhoPng(b) ?? cabecalhoJpeg(b) ?? cabecalhoWebp(b);
  return c && c.largura > 0 && c.altura > 0 ? c : null;
}

let tabelaCrc: Uint32Array | null = null;
function crc32(b: Uint8Array, inicio: number, fim: number): number {
  if (!tabelaCrc) {
    tabelaCrc = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      tabelaCrc[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = inicio; i < fim; i++) c = tabelaCrc[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/* ---------- PNG: blocos na ordem certa, CRC de cada um e IHDR coerente ---------- */

// Profundidades de bit válidas para cada tipo de cor (especificação PNG, tabela 11.1).
const PROFUNDIDADES_PNG: Record<number, number[]> = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
const CANAIS_PNG: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

export type InfoPng = { largura: number; altura: number; profundidade: number; tipoCor: number; entrelacado: boolean; idat: Uint8Array[] };

/** Percorre o PNG inteiro. Devolve o problema encontrado ou os dados para conferir os pixels. */
export function lerPng(b: Uint8Array): InfoPng | string {
  if (!comeca(b, PNG)) return 'não é PNG';
  let i = 8;
  let info: InfoPng | null = null;
  let temPaleta = false;
  let idatTerminou = false;
  while (i + 12 <= b.length) {
    const tamanho = u32be(b, i);
    const tipo = ascii(b, i + 4, 4);
    const fim = i + 8 + tamanho;
    if (tamanho > 0x7fffffff || !/^[A-Za-z]{4}$/.test(tipo) || fim + 4 > b.length) return 'bloco PNG inválido ou cortado';
    if (crc32(b, i + 4, fim) !== u32be(b, fim)) return 'arquivo PNG corrompido';
    if (!info && tipo !== 'IHDR') return 'o PNG não começa pelo cabeçalho IHDR';
    if (tipo === 'IHDR') {
      if (info || tamanho !== 13) return 'cabeçalho IHDR inválido';
      const tipoCor = b[i + 17];
      const profundidade = b[i + 16];
      if (!PROFUNDIDADES_PNG[tipoCor]?.includes(profundidade)) return 'combinação de cor e profundidade inválida no PNG';
      if (b[i + 18] !== 0 || b[i + 19] !== 0 || b[i + 20] > 1) return 'método de compressão, filtro ou entrelaçamento inválido no PNG';
      info = { largura: u32be(b, i + 8), altura: u32be(b, i + 12), profundidade, tipoCor, entrelacado: b[i + 20] === 1, idat: [] };
      if (!info.largura || !info.altura) return 'PNG com dimensão zero';
    } else if (tipo === 'acTL' || tipo === 'fcTL' || tipo === 'fdAT') {
      return 'PNG animado não é aceito';
    } else if (tipo === 'PLTE') {
      if (info!.idat.length) return 'paleta depois dos dados da imagem';
      temPaleta = true;
    } else if (tipo === 'IDAT') {
      if (idatTerminou) return 'dados da imagem PNG fora de sequência';
      if (info!.tipoCor === 3 && !temPaleta) return 'PNG de paleta sem a paleta';
      info!.idat.push(b.subarray(i + 8, fim));
    } else if (info!.idat.length) {
      idatTerminou = true;
    }
    i = fim + 4;
    if (tipo === 'IEND') {
      if (!info!.idat.length || info!.idat.every((d) => d.length === 0)) return 'PNG sem dados de imagem';
      return i === b.length ? info! : 'há dados depois do fim da imagem';
    }
  }
  return 'PNG incompleto';
}

/** Bytes por linha (sem o byte de filtro) e passadas do PNG, para conferir os pixels descompactados. */
export function linhasPng(info: Pick<InfoPng, 'largura' | 'altura' | 'profundidade' | 'tipoCor' | 'entrelacado'>): { largura: number; altura: number; bytesLinha: number }[] {
  const bits = info.profundidade * CANAIS_PNG[info.tipoCor];
  const passadas = info.entrelacado
    // Adam7: [início x, início y, passo x, passo y]
    ? [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]
    : [[0, 0, 1, 1]];
  return passadas.map(([x0, y0, dx, dy]) => {
    const largura = Math.max(0, Math.ceil((info.largura - x0) / dx));
    const altura = Math.max(0, Math.ceil((info.altura - y0) / dy));
    return { largura, altura, bytesLinha: Math.ceil((largura * bits) / 8) };
  }).filter((p) => p.largura > 0 && p.altura > 0);
}

/* ---------- JPEG: todos os segmentos, quadro, tabelas e dados de pixels (scan) ---------- */

function estruturaJpeg(b: Uint8Array): string | null {
  if (!comeca(b, [0xff, 0xd8])) return 'não é JPEG';
  let i = 2;
  let quadro: { largura: number; altura: number; componentes: { h: number; v: number }[]; aritmetico: boolean; progressivo: boolean } | null = null;
  let temQuantizacao = false;
  let temHuffman = false;
  let scans = 0;
  let bytesDeScan = 0;
  for (;;) {
    if (i + 2 > b.length) return 'JPEG incompleto (sem o marcador de fim)';
    if (b[i] !== 0xff) return 'segmento JPEG inválido';
    while (b[i + 1] === 0xff && i + 2 < b.length) i++; // bytes de preenchimento
    const m = b[i + 1];
    if (m === 0xd9) {
      if (!quadro) return 'JPEG sem quadro de imagem';
      if (!scans) return 'JPEG sem dados de pixels';
      // Mínimo de dados comprimidos por bloco 8×8: no modo sequencial, o código DC e o de fim de bloco
      // (2 bits); no progressivo, ao menos o 1º scan de DC (1 bit). Menos que isso: imagem cortada.
      const hMax = Math.max(...quadro.componentes.map((c) => c.h));
      const vMax = Math.max(...quadro.componentes.map((c) => c.v));
      const mcus = Math.ceil(quadro.largura / (8 * hMax)) * Math.ceil(quadro.altura / (8 * vMax));
      const blocos = mcus * quadro.componentes.reduce((s, c) => s + c.h * c.v, 0);
      if (bytesDeScan < Math.ceil((blocos * (quadro.progressivo ? 1 : 2)) / 8)) return 'dados de pixels do JPEG incompletos';
      return i + 2 === b.length ? null : 'há dados depois do fim da imagem';
    }
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7) || m === 0x00) return 'marcador JPEG fora de lugar';
    if (i + 4 > b.length) return 'JPEG incompleto';
    const tamanho = u16be(b, i + 2);
    const inicio = i + 4;
    const fim = i + 2 + tamanho;
    if (tamanho < 2 || fim > b.length) return 'segmento JPEG cortado';
    if (SOF.has(m)) {
      if (quadro) return 'JPEG com mais de um quadro';
      const n = b[inicio + 5];
      if (tamanho !== 8 + 3 * n || ![1, 3, 4].includes(n) || ![8, 12].includes(b[inicio])) return 'quadro JPEG inválido';
      const componentes = [];
      for (let c = 0; c < n; c++) {
        const fator = b[inicio + 7 + c * 3];
        const h = fator >> 4, v = fator & 15;
        if (h < 1 || h > 4 || v < 1 || v > 4) return 'amostragem JPEG inválida';
        componentes.push({ h, v });
      }
      quadro = { altura: u16be(b, inicio + 1), largura: u16be(b, inicio + 3), componentes, aritmetico: m >= 0xc9, progressivo: [0xc2, 0xc6, 0xca, 0xce].includes(m) };
      if (!quadro.altura || !quadro.largura) return 'JPEG com dimensão zero';
    } else if (m === 0xdb) {
      temQuantizacao = true;
    } else if (m === 0xc4) {
      temHuffman = true;
    } else if (m === 0xda) {
      if (!quadro || !temQuantizacao || (!quadro.aritmetico && !temHuffman)) return 'dados de pixels antes das tabelas do JPEG';
      const n = b[inicio];
      if (tamanho !== 6 + 2 * n || n < 1 || n > 4) return 'cabeçalho de scan JPEG inválido';
      // Dados comprimidos até o próximo marcador (FF00 é byte escapado; FFD0–FFD7, reinício).
      let j = fim;
      while (j < b.length) {
        if (b[j] === 0xff && j + 1 < b.length) {
          const prox = b[j + 1];
          if (prox === 0x00 || (prox >= 0xd0 && prox <= 0xd7)) { j += 2; continue; }
          break;
        }
        j++;
      }
      if (j === fim) return 'JPEG sem dados de pixels';
      if (j >= b.length) return 'JPEG incompleto (sem o marcador de fim)';
      scans++;
      bytesDeScan += j - fim;
      i = j;
      continue;
    }
    i = fim;
  }
}

/* ---------- WebP: blocos RIFF, um único bitstream coerente com o cabeçalho ---------- */

function bitstreamVp8(b: Uint8Array, inicio: number, tamanho: number): { largura: number; altura: number } | string {
  if (tamanho < 10) return 'bitstream VP8 cortado';
  const tag = b[inicio] | (b[inicio + 1] << 8) | (b[inicio + 2] << 16);
  const primeiraParticao = tag >>> 5;
  if ((tag & 1) !== 0) return 'WebP sem quadro-chave';
  if (((tag >> 1) & 7) > 3 || ((tag >> 4) & 1) !== 1) return 'cabeçalho VP8 inválido';
  if (!comeca(b, [0x9d, 0x01, 0x2a], inicio + 3)) return 'cabeçalho VP8 inválido';
  // Depois do cabeçalho vem a 1ª partição e, em seguida, os dados dos pixels: tem de sobrar algo.
  if (10 + primeiraParticao >= tamanho) return 'dados de pixels do WebP incompletos';
  const largura = (b[inicio + 6] | (b[inicio + 7] << 8)) & 0x3fff;
  const altura = (b[inicio + 8] | (b[inicio + 9] << 8)) & 0x3fff;
  return largura && altura ? { largura, altura } : 'WebP com dimensão zero';
}

function bitstreamVp8l(b: Uint8Array, inicio: number, tamanho: number): { largura: number; altura: number } | string {
  if (tamanho <= 5 || b[inicio] !== 0x2f) return 'bitstream VP8L inválido ou sem dados';
  const bits = u32le(b, inicio + 1);
  if (bits >>> 29 !== 0) return 'versão VP8L desconhecida';
  return { largura: (bits & 0x3fff) + 1, altura: ((bits >>> 14) & 0x3fff) + 1 };
}

function estruturaWebp(b: Uint8Array): string | null {
  const declarado = u32le(b, 4);
  if (declarado % 2 !== 0 || declarado + 8 !== b.length) return 'tamanho do WebP não confere';
  const blocos: { tipo: string; inicio: number; tamanho: number }[] = [];
  for (let i = 12; i < b.length;) {
    if (i + 8 > b.length) return 'bloco WebP cortado';
    const tamanho = u32le(b, i + 4);
    const fim = i + 8 + tamanho + (tamanho % 2);
    if (fim > b.length) return 'bloco WebP cortado';
    blocos.push({ tipo: ascii(b, i, 4), inicio: i + 8, tamanho });
    i = fim;
  }
  const imagem = (bl: { tipo: string; inicio: number; tamanho: number }) =>
    bl.tipo === 'VP8 ' ? bitstreamVp8(b, bl.inicio, bl.tamanho) : bitstreamVp8l(b, bl.inicio, bl.tamanho);
  const [primeiro] = blocos;
  if (!primeiro) return 'WebP vazio';
  if (primeiro.tipo === 'VP8 ' || primeiro.tipo === 'VP8L') {
    if (blocos.length !== 1) return 'WebP simples com blocos a mais';
    const r = imagem(primeiro);
    return typeof r === 'string' ? r : null;
  }
  if (primeiro.tipo !== 'VP8X' || primeiro.tamanho !== 10) return 'WebP com estrutura desconhecida';
  if (b[primeiro.inicio] & 0x02) return 'WebP animado não é aceito';
  const permitidos = new Set(['ICCP', 'ALPH', 'VP8 ', 'VP8L', 'EXIF', 'XMP ']);
  if (blocos.slice(1).some((bl) => !permitidos.has(bl.tipo))) return 'WebP com blocos não aceitos (animação ou desconhecidos)';
  const imagens = blocos.filter((bl) => bl.tipo === 'VP8 ' || bl.tipo === 'VP8L');
  if (imagens.length !== 1) return 'WebP sem exatamente uma imagem';
  const r = imagem(imagens[0]);
  if (typeof r === 'string') return r;
  const largura = u24le(b, primeiro.inicio + 4) + 1;
  const altura = u24le(b, primeiro.inicio + 7) + 1;
  return r.largura === largura && r.altura === altura ? null : 'dimensões do WebP não conferem com a imagem';
}

/** Cabeçalho + estrutura completa. Para a foto já recortada (servidor). */
export function validarEstruturaImagem(b: Uint8Array): Estrutura {
  const cabecalho = lerCabecalhoImagem(b);
  if (!cabecalho) return { ok: false, motivo: 'o conteúdo não é uma imagem JPEG, PNG ou WebP' };
  let problema: string | null;
  if (cabecalho.mime === 'image/png') {
    const png = lerPng(b);
    problema = typeof png === 'string' ? png : null;
  } else {
    problema = cabecalho.mime === 'image/jpeg' ? estruturaJpeg(b) : estruturaWebp(b);
  }
  return problema ? { ok: false, motivo: problema } : { ok: true, cabecalho };
}

/* Limites da foto de perfil, compartilhados pela tela e pela API. */
/** Arquivo escolhido pela pessoa (antes de recortar). Fotos de celular costumam ter 2–8 MB. */
export const FOTO_ORIGINAL_MAXIMO_BYTES = 15 * 1024 * 1024;
/** Pixels da foto original: 50 MP cobre câmeras de celular e recusa imagens feitas para travar. */
export const FOTO_ORIGINAL_MAXIMO_PIXELS = 50_000_000;
export const FOTO_ORIGINAL_MINIMO_LADO = 64;
/** Lado da foto recortada que é enviada e guardada. */
export const FOTO_LADO_FINAL = 512;
