import { crc32, deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { lerCabecalhoImagem, linhasPng, validarEstruturaImagem } from '@/shared/utils/imagem';
import { prepararFoto } from '@/backend/lib/foto-perfil';

/*
 * Regressão (encerramento do Lote 18): a validação de imagens não pode confiar só no cabeçalho.
 * Caso relatado: um JPEG com cabeçalho e tabelas válidos, mas SEM dados de pixels, era aceito.
 * Aqui: JPEG, PNG e WebP reais (gerados com Pillow, 64×64) e versões adulteradas de cada um,
 * inclusive com CRC e tamanhos RIFF recalculados, como faria quem tenta contornar a validação.
 */
const JPEG_BASE = Buffer.from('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', 'base64');
const JPEG_PROGRESSIVO = Buffer.from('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', 'base64');
const WEBP_PERDAS = Buffer.from('UklGRiIEAABXRUJQVlA4IBYEAAAQFQCdASpAAEAAPpE+l0glo6IhM/TdULASCWwAz9OARIyLKh/YvxLtlxg+yjIj6i/ybvNfMd+0XrMeif/aeoB/nuoP9ADy5v2j+FP9rpkBw3LLZTDBLiz75kxDnA+p/YG/Vfqo+hf+wC4CCPufKKz/QWdQt+HwHRZyUVeXY2SgrGi7lAqXgpihya50Wtme2Q71YGcJ7sEHFWNh90fwCGOFdG767ffvq7ulzH41ZMQeW2AA/v71w+o4fuorpXJda9hzDJ9JiVshU5Rbeax002+T8dheu4usgStrD/7hiljNujatDHPbn5amB/YeI0IngLKYoLY+E9CD/cgvlbfAJCwFwKsO9DN/9S1ul6XRxF1uHzAcqYQrtf8TsM6/D4S4WhlT5kS/DL2VzDWoLe6LnNVZWdwtgQzm83cX2Sqhz3uIulq/XCYNDwf1UDNsEQs4uJibhkRz83qZy6cknUhpB3u9Ce/grJzjbn3iYL5SlX2xY1/sY/S48h6z2tRDSekrgkbHNcVpTB2J76eprI98xDDW6cAanIHgA//nce4PR4YA3W12hE0NEk0rDT34SIp02PQhFnRtcnhVQDEJQlw8V4et0EaLiIyyuPtQGLfipsp51dd6Uaaar6ad0dJCe/XgkxRdJ+zxhADBYZQIqBgPLFk8PHPE6XgZTxh9ZHJ+0ptJ33SGzLVHjUeR6uEA+d5les1VTg6DKURMJRG0KnO9S5KoU7FyMKDgzioOXY8Fd3Fyv+N/LovwADMklq87aiQTPNWpkd2djAjiTz+sOeLoiE/nYy4sH0AzQqc5Mnx8w2GE2CaXGGEKMPmX0NOe0j6I7viDd3wY/a9VCQbv250K7uhKEz69MAD2pq/idy+O2l2Oc6NAybauSuocGopZ+5cK5BXYBTXYUbmTs/CK7lZgPE80pIOFVS+qcgHFY5tGGeHl6TnfJJ7Vbvl5whPa1W+xDUHqD+mbx3J8eZwjSYJjaUs8qXTzqyMhvj/kI42y6wZ0MEZfC9XqvioI+kx+BjpZ6FVJGIs5vrW0IyiJc660zzV6xmu+LQvaFAdizFcuHx5c7H2gF7R2Zetrysq4KdScWnWxlkWSKtIk6lefLj9t4dn8DKX66Gwr7sCLS4VYgqEy++fX9vkhsGMgzzLiijhC0yhW2Vn/9Uz+LSvEB+l6nHv0Mx7vj/Ku8WWEGdyKiMp50IawkzsOc3+IEGBqIoPyK3wCho526gLb7Wq/X4ttPl0WoF96lITzkrRd4fCrxqxDA/n/zgNcyYEjXkFJt3o5rZ87tMGZIneRPh6emnyFe7DrlvtSbDCp69weia1KESpOkDKaLAzX9v48X9w303d5/5j8JEvQLpbGojAPaD+cKk4DpnUAtvRryJuWuf7gD4Y8NCv4FAAAAA==', 'base64');
const WEBP_SEM_PERDAS = Buffer.from('UklGRn4BAABXRUJQVlA4THIBAAAvP8APAI+gpradJgriIQZiIkKwyszUm4nOxEEI20iSGqG1xsMnJFIkKYLAgtdfiiJJau6OZAAFaEAEghGRDOSog8f8BwBYbu1WAb2gn80uFHhxfu+N7Jeut4+mpfIjVUHlGGRw71oPDJDcRnIkjff2/7+dqc7MyFpzVUT034HbSIqUVI4ZPrH6m7wvnXNdbn/6nqP15D0jO9pHVgKVfe71FlmfcuqWW51S8yo1Duia9KScoediECK74Oon2SUiodeFz6LldiBxGlTYjZY5BQLVaqtk68QLSlYs3WZcKbsJez7fC4ZmYs/HJdS7pXgSr6Ubv5sgaGtesRWk/923V24bsEjfSlotuyWk7I5AoyWQOHpxSlRidKW7dbnOadkduFTfLsOsnLLFGAbEp9JpfbfUg38RavAX8ACEoTME0zj4gTY0DnYMXa0HPxxy6GgdeohnF56HWuXZi6HeK13mKvZ/grQJ0J72uy3U7/Qgb+IF/G8C', 'base64');
const WEBP_ALFA = Buffer.from('UklGRk4EAABXRUJQVlA4WAoAAAAQAAAAPwAAPwAAQUxQSBAAAAABB1DkiAgACeH/ey2i/6kfVlA4IBgEAAAQFQCdASpAAEAAPpE+l0glo6IhM/TdULASCWwAz9OARIyLKi/XPw9tlxhuxDIj6i/yrvNfMd+0XrQ+if/aeoB/nuoQ9ADy5v2j+FP9sJkBw3LLZTDBLiz75kxDnA+p/YG/Vfqo+hf+wC4CCPufKKz/QWdQt+HwHRZyUVeXY2SgrGi7lAqQjPw5Zr2r1k7FD76pnylNDxEnAiS2vfkV4bbPWbbDSBptIn3Sw7G7esP6MQAA/v71w+o4fuorpXJda9hzDJ9JiVsiSfaGD6VQf1rtwbqzDKOlWBzRPGJo5tbD+eBtDHPbn5amB/YeI0IngLKYoLY+E9CD/cgvlbfAJCwFwKsO9DN/9S1ul6XRxF1uHzAYB+F96P+J2Gdga9p8pR00PkTfhl7K5huNIvtEzCm8rO4WwIZzebuL7JVQ573EXS1frhMGh4P6qBm2CIWcXExNwyI5+b1M5dOSTqQ0g73egvfwVy5xtz7tBx5S4GZQ9bmE73HmtugIoIWi1bChEbXVOMgOOONm/UMX2PlalpjkqaWLexLKJyEPuqy0d0KVuCN4/5qm8K7D9T3oHoF48kDpOfbYlUfLCWOCsWUlEeGMb98nkUNmvznJoYXqFuLNfdBT8Z6ar6ad0dJCe/XgkxRdJ+zxhADBYZQIqBgPLFk8PHPE6XQ3B4ACY7vAqJimm3yB4xXao6fmkdPJQmtIb+j+UNtprHsUsVTLBukfgEdKkgxhIjsbnFk5heaOqIxiqPxdc1wxLHynEUNQqdzxLMTjOf3I2KHzKpxWfvLu9cFFaP5qGLC8609AT+QD8fNYSkauizxhhCjD5l9DTntI+iO74g3d8GP2vVPtNP1uYzuY1QjcOuONRM37vxO5fHbS+3UOWdNpv+NDJKtN8fVwIvdTuZPBrWw1c3vKeJalGEScAsiZfuiX9uX2HNTPrKwaovxxf6b3r8xyWP+MZv7fFnjBSlqhlMnLUqE6KoKwbmLfpCe+bP3GvhkZ/oxoxLbSiCpH6vuNrUD0Jw1WnaTeRfQxwctuq98BFkY8yBlCFJnmr1jNd8Whe0KA7FmK5cPjy52PtALqdGOxSMM2RPI6pPjnqnO30WozJOUjeFXf9NU8lq0LzNJ3Ej6ldZDHJ1/Hu5Kab37pU8y0d/Eu5eYq1wiKT2RBP/6pn8WleID+L1hgTyi/XfH+VTlQIsR7kVEZTzoQ1hJnYc5v8QIMDURQfkVvgFDRzt1AW32tV+vxbafLotQL71KQnnJWi7w+FXjViGB/P/nAa5mgJbBpQg/vRz73mXVTNM38uIVskVW/gG0ZQe4cFxr/rbr3B6JrUoRKk6QMposDNf2/jxf3DeP9nn/mPwjofHkJNCwoIeJ4ZXAVA4RCeCIvKd/OWoLL2wLfueQH5IRAAAAA', 'base64');

const recusa = (b: Uint8Array) => validarEstruturaImagem(b).ok === false;
const motivo = (b: Uint8Array) => { const r = validarEstruturaImagem(b); return r.ok ? null : r.motivo; };

/* ---------- JPEG ---------- */
function partesJpeg(jpeg: Buffer) {
  const sos = jpeg.indexOf(Buffer.from([0xff, 0xda]));
  const fimCabecalhoScan = sos + 2 + jpeg.readUInt16BE(sos + 2);
  return { sos, fimCabecalhoScan };
}
const EOI = Buffer.from([0xff, 0xd9]);
function semSegmento(jpeg: Buffer, marcador: number) {
  const partes: Buffer[] = [jpeg.subarray(0, 2)];
  let i = 2;
  while (jpeg[i + 1] !== 0xda) {
    const fim = i + 2 + jpeg.readUInt16BE(i + 2);
    if (jpeg[i + 1] !== marcador) partes.push(jpeg.subarray(i, fim));
    i = fim;
  }
  partes.push(jpeg.subarray(i));
  return Buffer.concat(partes);
}

describe('JPEG: estrutura e dados de pixels', () => {
  it('aceita JPEG baseline e progressivo reais', () => {
    expect(validarEstruturaImagem(JPEG_BASE)).toEqual({ ok: true, cabecalho: { mime: 'image/jpeg', largura: 64, altura: 64 } });
    expect(validarEstruturaImagem(JPEG_PROGRESSIVO).ok).toBe(true);
    expect(prepararFoto(JPEG_BASE).ok).toBe(true);
  });
  it('caso relatado: cabeçalho e tabelas válidos, sem nenhum dado de pixels → recusado', () => {
    const { fimCabecalhoScan } = partesJpeg(JPEG_BASE);
    const semPixels = Buffer.concat([JPEG_BASE.subarray(0, fimCabecalhoScan), EOI]);
    expect(lerCabecalhoImagem(semPixels)).toEqual({ mime: 'image/jpeg', largura: 64, altura: 64 }); // o cabeçalho engana
    expect(motivo(semPixels)).toBe('JPEG sem dados de pixels');
    expect(prepararFoto(semPixels)).toMatchObject({ ok: false, status: 415 });
  });
  it('sem nenhum scan (só cabeçalhos e o marcador de fim) → recusado', () => {
    const { sos } = partesJpeg(JPEG_BASE);
    expect(motivo(Buffer.concat([JPEG_BASE.subarray(0, sos), EOI]))).toBe('JPEG sem dados de pixels');
  });
  it('dados de pixels cortados (poucos bytes e marcador de fim recolocado) → recusado', () => {
    const { fimCabecalhoScan } = partesJpeg(JPEG_BASE);
    const cortado = Buffer.concat([JPEG_BASE.subarray(0, fimCabecalhoScan + 12), EOI]);
    expect(motivo(cortado)).toBe('dados de pixels do JPEG incompletos');
  });
  it('sem o marcador de fim, sem tabelas de quantização ou de Huffman → recusado', () => {
    expect(motivo(JPEG_BASE.subarray(0, JPEG_BASE.length - 2))).toBe('JPEG incompleto (sem o marcador de fim)');
    expect(motivo(semSegmento(JPEG_BASE, 0xdb))).toBe('dados de pixels antes das tabelas do JPEG');
    expect(motivo(semSegmento(JPEG_BASE, 0xc4))).toBe('dados de pixels antes das tabelas do JPEG');
  });
  it('segmento com tamanho que passa do fim do arquivo → recusado', () => {
    const ruim = Buffer.from(JPEG_BASE);
    ruim.writeUInt16BE(0xfff0, 4); // APP0 dizendo ter 65 KB
    expect(recusa(ruim)).toBe(true);
  });
});

/* ---------- PNG (montado aqui com zlib e CRC corretos) ---------- */
function bloco(tipo: string, dados: Buffer) {
  const cabeca = Buffer.alloc(8);
  cabeca.writeUInt32BE(dados.length, 0);
  cabeca.write(tipo, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([cabeca.subarray(4), dados])) >>> 0, 0);
  return Buffer.concat([cabeca, dados, crc]);
}
type OpcoesPng = { largura?: number; altura?: number; tipoCor?: number; profundidade?: number; entrelacado?: boolean; bruto?: Buffer; idat?: Buffer; extras?: Buffer[]; antesDoIhdr?: Buffer[] };
function brutoPng(o: Required<Pick<OpcoesPng, 'largura' | 'altura' | 'tipoCor' | 'profundidade' | 'entrelacado'>>) {
  const linhas: Buffer[] = [];
  for (const p of linhasPng(o)) for (let y = 0; y < p.altura; y++) linhas.push(Buffer.concat([Buffer.from([y % 5]), Buffer.alloc(p.bytesLinha, y * 7)]));
  return Buffer.concat(linhas);
}
function montarPng(op: OpcoesPng = {}) {
  const o = { largura: 64, altura: 64, tipoCor: 2, profundidade: 8, entrelacado: false, ...op };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(o.largura, 0); ihdr.writeUInt32BE(o.altura, 4);
  ihdr[8] = o.profundidade; ihdr[9] = o.tipoCor; ihdr[12] = o.entrelacado ? 1 : 0;
  const idat = o.idat ?? deflateSync(o.bruto ?? brutoPng(o));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ...(o.antesDoIhdr ?? []), bloco('IHDR', ihdr), ...(o.extras ?? []), bloco('IDAT', idat), bloco('IEND', Buffer.alloc(0))]);
}

describe('PNG: blocos, IHDR e pixels descompactados', () => {
  it('aceita PNG normal e entrelaçado (Adam7) com os pixels completos', () => {
    expect(prepararFoto(montarPng()).ok).toBe(true);
    expect(prepararFoto(montarPng({ entrelacado: true })).ok).toBe(true);
    expect(prepararFoto(montarPng({ tipoCor: 6, profundidade: 16, largura: 70, altura: 65 })).ok).toBe(true);
  });
  it('dados compactados cortados (CRC recalculado para passar na estrutura) → recusado no servidor', () => {
    const inteiro = deflateSync(brutoPng({ largura: 64, altura: 64, tipoCor: 2, profundidade: 8, entrelacado: false }));
    const png = montarPng({ idat: inteiro.subarray(0, Math.floor(inteiro.length / 2)) });
    expect(validarEstruturaImagem(png).ok).toBe(true); // a estrutura sozinha não pega
    expect(prepararFoto(png)).toMatchObject({ ok: false, status: 415 });
  });
  it('pixels a menos ou a mais que as dimensões, ou filtro de linha inválido → recusado', () => {
    const o = { largura: 64, altura: 64, tipoCor: 2, profundidade: 8, entrelacado: false };
    const bruto = brutoPng(o);
    const linha = 1 + 64 * 3;
    expect(prepararFoto(montarPng({ bruto: bruto.subarray(0, linha * 32) })).ok).toBe(false);
    expect(prepararFoto(montarPng({ bruto: Buffer.concat([bruto, bruto.subarray(0, linha)]) })).ok).toBe(false);
    const filtroRuim = Buffer.from(bruto); filtroRuim[linha * 10] = 9;
    expect(prepararFoto(montarPng({ bruto: filtroRuim })).ok).toBe(false);
  });
  it('"bomba" de descompressão: para no limite das dimensões, sem gastar memória', () => {
    const bomba = montarPng({ idat: deflateSync(Buffer.alloc(64 * 1024 * 1024)) });
    const inicio = performance.now();
    expect(prepararFoto(bomba)).toMatchObject({ ok: false, status: 415 });
    expect(performance.now() - inicio).toBeLessThan(2000);
  });
  it('estrutura: IHDR fora do lugar, combinação de cor inválida, sem dados, paleta ausente', () => {
    expect(recusa(montarPng({ antesDoIhdr: [bloco('tEXt', Buffer.from('a\0b'))] }))).toBe(true);
    expect(motivo(montarPng({ profundidade: 4 }))).toBe('combinação de cor e profundidade inválida no PNG');
    expect(motivo(montarPng({ idat: Buffer.alloc(0) }))).toBe('PNG sem dados de imagem');
    expect(motivo(montarPng({ tipoCor: 3 }))).toBe('PNG de paleta sem a paleta');
    expect(motivo(montarPng({ tipoCor: 3, extras: [bloco('PLTE', Buffer.alloc(9))] }))).toBeNull();
  });
});

/* ---------- WebP ---------- */
const comRiff = (corpo: Buffer) => { const b = Buffer.from(corpo); b.writeUInt32LE(b.length - 8, 4); return b; };
function trocarBlocoVp8(webp: Buffer, novoTamanho: number) {
  // WebP simples: RIFF(12) + "VP8 "(4) + tamanho(4) + dados
  const dados = webp.subarray(20, 20 + novoTamanho);
  const cab = Buffer.from(webp.subarray(0, 20));
  cab.writeUInt32LE(dados.length, 16);
  return comRiff(Buffer.concat([cab, dados, Buffer.alloc(dados.length % 2)]));
}

describe('WebP: blocos RIFF e bitstream', () => {
  it('aceita WebP com perdas, sem perdas e com transparência (VP8X)', () => {
    for (const w of [WEBP_PERDAS, WEBP_SEM_PERDAS, WEBP_ALFA]) expect(validarEstruturaImagem(w).ok).toBe(true);
    expect(prepararFoto(WEBP_PERDAS).ok).toBe(true);
  });
  it('bitstream VP8 cortado depois do cabeçalho (tamanhos recalculados) → recusado', () => {
    expect(motivo(trocarBlocoVp8(WEBP_PERDAS, 24))).toBe('dados de pixels do WebP incompletos');
    expect(recusa(trocarBlocoVp8(WEBP_PERDAS, 6))).toBe(true);
  });
  it('quadro que não é chave, bloco a mais no WebP simples, VP8L só com o cabeçalho → recusado', () => {
    const naoChave = Buffer.from(WEBP_PERDAS); naoChave[20] |= 1;
    expect(motivo(naoChave)).toBe('WebP sem quadro-chave');
    expect(motivo(comRiff(Buffer.concat([WEBP_PERDAS, Buffer.from('JUNK'), Buffer.from([2, 0, 0, 0, 0, 0])])))).toBe('WebP simples com blocos a mais');
    const vp8l = Buffer.concat([WEBP_SEM_PERDAS.subarray(0, 16), Buffer.from([5, 0, 0, 0]), WEBP_SEM_PERDAS.subarray(20, 25), Buffer.alloc(1)]);
    expect(recusa(comRiff(vp8l))).toBe(true);
  });
  it('VP8X com dimensões diferentes das da imagem → recusado', () => {
    const outro = Buffer.from(WEBP_ALFA); outro[24] += 10; // largura do canvas
    expect(motivo(outro)).toBe('dimensões do WebP não conferem com a imagem');
  });
  it('bloco com tamanho que passa do fim, ou RIFF que não confere → recusado', () => {
    const ruim = Buffer.from(WEBP_PERDAS); ruim.writeUInt32LE(0x7fffffff, 16);
    expect(recusa(ruim)).toBe(true);
    expect(motivo(Buffer.concat([WEBP_PERDAS, Buffer.alloc(2)]))).toBe('tamanho do WebP não confere');
  });
});
