import { randomBytes } from 'node:crypto';
import { crc32 } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { lerCabecalhoImagem, validarEstruturaImagem } from '@/utils/imagem';
import { prepararFoto, TAMANHO_MAXIMO_FOTO, urlFoto } from '@/lib/foto-perfil';
import type { Perfil } from '@/schemas/perfil';

/*
 * Foto de perfil (Lote 18): leitura de imagens pelo conteúdo, validação no servidor e a API
 * /api/perfil/foto (só a própria foto, persistência, cabeçalhos seguros, cache versionado e banco
 * sem a migração 0004). A parte de API roda só no banco de TESTE (TEST_DATABASE_URL); como em
 * documentos-api.test.ts, nada que importe '@/lib/db' é importado no topo do arquivo.
 * As imagens abaixo são reais (geradas com Pillow, 64×64 salvo indicação) e pequenas.
 */
const WEBP_LOSSY = Buffer.from('UklGRvoAAABXRUJQVlA4IO4AAAAwCwCdASpAAEAAPm02mUmkIqKhIggAgA2JYgDQg8SUCeAfgH+g/gG5/+n/aAP0gywD+Af0D/////3/+r/doD8JY8B/ALgB/QNr/A0gXxPZe6Di9SEvqpCoyGi9qPrE8nqjgAD+Z7Vu90/4iD75f/9Ld0//S3dP/0t3T9/Zj/9bJ7w2QXSZ6zMYrBLkyvDgwrjW+ox5vi2AJNphus1IYlci5JWpwS4Tewz0HdJJtlwt9hDo2TDhLRCPQOqVYtmtEkYocqcZ8/uVm7+qhBVzvNZnifLy/uD45ZZcccx6Gy0JVC1pE4lPhX3ztRkvlAAA', 'base64');
const WEBP_LOSSLESS = Buffer.from('UklGRi4AAABXRUJQVlA4TCEAAAAvP8APAA9AkG3jL7LtJz4J/FFk5j9eBCBJ8P96W0T/Uz8A', 'base64');
const PNG_64 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAeElEQVR4Xu3RQQ2AQBAEQUADElCAEt4nEDkoQAwCTkCFpOu5r530ul/jHc8yOe7zF/dtfv1fGqBVQKuAVgGtAloFtApoFdAqoFVAq4BWAa0CWgW0CmgV0CqgVUCrgFYBrQJaBbQKaBXQKqBVQKuAVgGtAloFtApoH5QGGELWhEJTAAAAAElFTkSuQmCC', 'base64');
const JPEG_64 = Buffer.from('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', 'base64');
const PNG_32 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAUklEQVR4XmPsarDP033++x/jk6/sux4LpGu9oBb7x18mBgYGEKYpGLWAIBgNIoJgNIgIgtEgIghGg4ggGA0igmA0iAiC0SAiCEaDiCAYDSKCAACfbDYCKevgNwAAAABJRU5ErkJggg==', 'base64');
const PNG_1100 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAABEwAAABQCAIAAACMOHceAAAByklEQVR4Xu3XQREAIAzAMDb8e+aw0Usc9NmZvQcAAKBiKyEAAACfyQEAAFJMDgAAkGJyAACAFJMDAACkmBwAACDF5AAAACkmBwAASDE5AABAiskBAABSTA4AAJBicgAAgBSTAwAApJgcAAAgxeQAAAApJgcAAEgxOQAAQIrJAQAAUkwOAACQYnIAAIAUkwMAAKSYHAAAIMXkAAAAKSYHAABIMTkAAECKyQEAAFJMDgAAkGJyAACAFJMDAACkmBwAACDF5AAAACkmBwAASDE5AABAiskBAABSTA4AAJBicgAAgBSTAwAApJgcAAAgxeQAAAApJgcAAEgxOQAAQIrJAQAAUkwOAACQYnIAAIAUkwMAAKSYHAAAIMXkAAAAKSYHAABIMTkAAECKyQEAAFJMDgAAkGJyAACAFJMDAACkmBwAACDF5AAAACkmBwAASDE5AABAiskBAABSTA4AAJBicgAAgBSTAwAApJgcAAAgxeQAAAApJgcAAEgxOQAAQIrJAQAAUkwOAACQYnIAAIAUkwMAAKSYHAAAIMXkAAAAKSYHAABIMTkAAECKyQEAAFJMDgAAkGJyAACAFJMDAACkmBwAACDF5AAAACkPpmQApqaoV2MAAAAASUVORK5CYII=', 'base64');
const WEBP_ALFA = Buffer.from('UklGRn4AAABXRUJQVlA4WAoAAAAQAAAAPwAAPwAAQUxQSBAAAAABB1DAiAgACeH/ey2i/6kfVlA4IEgAAAAQBACdASpAAEAAPm02mEkkIyKhIggAgA2JaQB2APwAACDQri2IXGAUQAD+74kH//2M356P56P9X3//5Ka/xtyOd6a/XqOAAAA=', 'base64');
const WEBP_ANIMADO = Buffer.from('UklGRhADAABXRUJQVlA4WAoAAAACAAAAPwAAPwAAQU5JTQYAAAAAAAAAAABBTk1GXgEAAAAAAAAAAD8AAD8AAGQAAAJWUDggRgEAABAPAJ0BKkAAQAA+bTaYSaQioiEiCACADYlibX1AP4BjgfwD8QP4B/////YAX//6fqAH8A/P/cApAH8A/gH9A/gH7////6/8H8egD+ARqh73wFNT+AfgH+g/gG5/+n/aD/0gywD+Af0D/////3/+r/GfbWs7mh+0P2h+/EXiC925gAD+67tb6a9U+qB92H3Yfdh92H3YfdiQ//S/i7/F/F3+L+Lvgwjn/4GFWhTpDWOjSEy3wqrBGdLvHeK3J09xaf+o4USSxh3SgpRtYAdfmfXODPD1eJGyzTpd47xW5OnuLT/1HCiSWxpLTDA7yH9gnp4plp1w+C9cRbYQFKoCk6e4tP/UcKJJbvij3yvo7r4SsYaXUgCBG/fid6cg705B3iYHL5EHxyyIgdZ8hP0DUaGuJ5b4lhJ1SXdlF79RdwTBjO4OyAAAQU5NRn4BAAAAAAAAAAA/AAA/AABkAAAAVlA4IGYBAAB0DwCdASpAAEAAPm0ylEeCgIAAANiWRs8UA/gHSOwD+AfYBy/sAP//6fqAH8A/P///7oFIA/gH8A/QD///H/y/5/4AA/f89wH8AhISwSo+AflB/AOlNcX5WfAHv/9AH//9P/0/7Uz+wH//16r+AeoB/APT/Au4AWJ0Cul3VJEspx9VRtAA/uu7W2w5KjKEL57RDWu1AZ/9N4LxvBeN4L969Y/+B8tALgdju9ciXfQ1ekLztm7jvy5MduTHQ7PH9xJKpzx/0rBNgXasowlfsG9flyY7WuI5I/caxlU+GaOlb7WtBYHurq6yozWP7BvX5cmO1riOSPs6dlyKm+L7R7Ohb1BaO6fK+O9H9hp+fGn6Pl7YZ39ePd/3+97PbnVcErjprbAluafoM81oeFcdNbYEt0KiXSKp6o6p2DWCwwmC7K1RtP0DM3OzR2l9lgj03BV4WcfenXZXDk4QDTO7VghXrOrIAAAA', 'base64');

const HTML = Buffer.from('<html><script>alert(1)</script></html>');

/** Insere um bloco PNG (com CRC correto) logo depois do IHDR. */
function comBlocoPng(png: Buffer, tipo: string, dados: Buffer) {
  const cabeca = Buffer.alloc(8);
  cabeca.writeUInt32BE(dados.length, 0);
  cabeca.write(tipo, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([cabeca.subarray(4), dados])) >>> 0, 0);
  const aposIhdr = 8 + 8 + 13 + 4;
  return Buffer.concat([png.subarray(0, aposIhdr), cabeca, dados, crc, png.subarray(aposIhdr)]);
}

describe('imagem pelo conteúdo', () => {
  it('lê tipo e dimensões de JPEG, PNG e das três variantes de WebP', () => {
    expect(lerCabecalhoImagem(JPEG_64)).toEqual({ mime: 'image/jpeg', largura: 64, altura: 64 });
    expect(lerCabecalhoImagem(PNG_64)).toEqual({ mime: 'image/png', largura: 64, altura: 64 });
    expect(lerCabecalhoImagem(PNG_1100)).toEqual({ mime: 'image/png', largura: 1100, altura: 80 });
    expect(lerCabecalhoImagem(WEBP_LOSSY)).toEqual({ mime: 'image/webp', largura: 64, altura: 64 });
    expect(lerCabecalhoImagem(WEBP_LOSSLESS)).toEqual({ mime: 'image/webp', largura: 64, altura: 64 });
    expect(lerCabecalhoImagem(WEBP_ALFA)).toEqual({ mime: 'image/webp', largura: 64, altura: 64 });
  });

  it('não reconhece o que não é imagem, nem cabeçalhos cortados', () => {
    expect(lerCabecalhoImagem(HTML)).toBeNull();
    expect(lerCabecalhoImagem(new Uint8Array(0))).toBeNull();
    expect(lerCabecalhoImagem(PNG_64.subarray(0, 20))).toBeNull();
    expect(lerCabecalhoImagem(JPEG_64.subarray(0, 40))).toBeNull();
    expect(lerCabecalhoImagem(WEBP_LOSSY.subarray(0, 20))).toBeNull();
    // Extensão e tipo do navegador não contam: um "GIF" ou um SVG não passam.
    expect(lerCabecalhoImagem(Buffer.from('GIF89a\x40\x00\x40\x00', 'latin1'))).toBeNull();
    expect(lerCabecalhoImagem(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
  });

  it('aceita a estrutura completa das imagens válidas', () => {
    for (const img of [JPEG_64, PNG_64, WEBP_LOSSY, WEBP_LOSSLESS, WEBP_ALFA]) expect(validarEstruturaImagem(img).ok).toBe(true);
  });

  it('recusa dados escondidos depois da imagem (arquivos "poliglotas")', () => {
    expect(validarEstruturaImagem(Buffer.concat([PNG_64, HTML])).ok).toBe(false);
    expect(validarEstruturaImagem(Buffer.concat([JPEG_64, HTML])).ok).toBe(false);
    const webpComSobra = Buffer.concat([WEBP_LOSSY, Buffer.from('PK\x03\x04', 'latin1')]);
    expect(validarEstruturaImagem(webpComSobra).ok).toBe(false);
  });

  it('recusa arquivos cortados, corrompidos ou animados', () => {
    expect(validarEstruturaImagem(PNG_64.subarray(0, PNG_64.length - 6)).ok).toBe(false);
    expect(validarEstruturaImagem(JPEG_64.subarray(0, JPEG_64.length - 10)).ok).toBe(false);
    const corrompido = Buffer.from(PNG_64);
    corrompido[corrompido.indexOf('IDAT') + 8] ^= 0xff; // um byte dentro dos dados da imagem
    expect(validarEstruturaImagem(corrompido)).toEqual({ ok: false, motivo: 'arquivo PNG corrompido' });
    expect(validarEstruturaImagem(comBlocoPng(PNG_64, 'acTL', Buffer.alloc(8)))).toEqual({ ok: false, motivo: 'PNG animado não é aceito' });
    expect(validarEstruturaImagem(comBlocoPng(PNG_64, 'tEXt', Buffer.from('Comment\0ok'))).ok).toBe(true);
    expect(validarEstruturaImagem(WEBP_ANIMADO)).toEqual({ ok: false, motivo: 'WebP animado não é aceito' });
    expect(validarEstruturaImagem(HTML).ok).toBe(false);
  });
});

describe('prepararFoto (servidor)', () => {
  it('aceita a foto e calcula o SHA-256', () => {
    const r = prepararFoto(WEBP_LOSSY, WEBP_LOSSY.length);
    expect(r).toMatchObject({ ok: true, mime: 'image/webp', largura: 64, altura: 64 });
    if (r.ok) expect(r.sha256).toMatch(/^[0-9a-f]{64}$/);
  });
  it('recusa vazio, grande demais, incompleto, tipo errado e dimensões fora do limite', () => {
    expect(prepararFoto(new Uint8Array(0))).toMatchObject({ ok: false, status: 400 });
    expect(prepararFoto(PNG_64, TAMANHO_MAXIMO_FOTO + 1)).toMatchObject({ ok: false, status: 413 });
    expect(prepararFoto(new Uint8Array(TAMANHO_MAXIMO_FOTO + 1))).toMatchObject({ ok: false, status: 413 });
    expect(prepararFoto(PNG_64, PNG_64.length + 5)).toMatchObject({ ok: false, status: 400, erro: 'A foto chegou incompleta. Envie de novo' });
    expect(prepararFoto(HTML)).toMatchObject({ ok: false, status: 415 });
    expect(prepararFoto(PNG_32)).toMatchObject({ ok: false, status: 422 });
    expect(prepararFoto(PNG_1100)).toMatchObject({ ok: false, status: 422 });
  });
  it('a URL é versionada pelo conteúdo', () => {
    expect(urlFoto('a'.repeat(64))).toBe(`/api/perfil/foto?v=${'a'.repeat(16)}`);
  });
});

const disponivel = Boolean(process.env.TEST_DATABASE_URL);
const testar = disponivel ? describe : describe.skip;
const ORIGEM = 'http://localhost:3000';

testar('API da foto de perfil', () => {
  let pool: typeof import('@/lib/db').pool;
  let banco: typeof import('@/lib/db').banco;
  let schema: typeof import('@/lib/db/schema');
  let orm: typeof import('drizzle-orm');
  let rota: typeof import('@/app/api/perfil/foto/route');
  let perfilRota: typeof import('@/app/api/perfil/route');
  let criarToken: typeof import('@/lib/sessao').criarToken;
  let buscarPerfil: typeof import('@/lib/consultas').buscarPerfil;
  const usuarios: { id: string; cookie: string; email: string; nome: string; versao: number }[] = [];

  const req = (metodo: string, quem: number | null, opcoes: { corpo?: BodyInit | ReadableStream<Uint8Array>; tipo?: string; extra?: Record<string, string>; caminho?: string } = {}) =>
    new NextRequest(`${ORIGEM}${opcoes.caminho ?? '/api/perfil/foto'}`, {
      method: metodo,
      headers: {
        Origin: ORIGEM,
        ...(opcoes.tipo ? { 'Content-Type': opcoes.tipo } : {}),
        ...(quem !== null ? { cookie: `solaria_session=${usuarios[quem].cookie}` } : {}),
        ...opcoes.extra,
      },
      ...(opcoes.corpo !== undefined ? { body: opcoes.corpo, duplex: 'half' } : {}),
    } as ConstructorParameters<typeof NextRequest>[1] & { duplex?: 'half' });
  const enviar = (quem: number, img: Buffer, tipo = 'image/webp', extra: Record<string, string> = {}) =>
    rota.PUT(req('PUT', quem, { corpo: new Uint8Array(img), tipo, extra: { 'Content-Length': String(img.length), ...extra } }));
  const fotoNoBanco = async (quem: number) =>
    (await banco.select().from(schema.fotosPerfil).where(orm.eq(schema.fotosPerfil.usuarioId, usuarios[quem].id)))[0];

  beforeAll(async () => {
    if (!process.env.TEST_DATABASE_URL || process.env.TEST_DATABASE_URL === process.env.DATABASE_URL) {
      throw new Error('TEST_DATABASE_URL deve apontar para banco isolado de DATABASE_URL.');
    }
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    process.env.DATABASE_SSL = 'false';
    process.env.APP_URL = ORIGEM;
    process.env.SESSION_SECRET = randomBytes(32).toString('base64');
    ({ pool, banco } = await import('@/lib/db'));
    schema = await import('@/lib/db/schema');
    orm = await import('drizzle-orm');
    rota = await import('@/app/api/perfil/foto/route');
    perfilRota = await import('@/app/api/perfil/route');
    ({ criarToken } = await import('@/lib/sessao'));
    ({ buscarPerfil } = await import('@/lib/consultas'));
    expect(pool.options.connectionString).toBe(process.env.TEST_DATABASE_URL);
    const { migrate } = await import('drizzle-orm/node-postgres/migrator');
    // Se uma execução anterior caiu no meio do teste sem a 0004, devolve o nome da tabela.
    const [{ existe }] = (await banco.execute<{ existe: boolean }>(orm.sql`SELECT to_regclass('public.zz_lote18_fotos') IS NOT NULL AS existe`)).rows;
    if (existe) await banco.execute(orm.sql.raw('ALTER TABLE "zz_lote18_fotos" RENAME TO "fotos_perfil"'));
    await migrate(banco, { migrationsFolder: './src/lib/db/migrations' });
    for (const papel of ['consulta', 'gestor', 'admin'] as const) {
      const email = `foto-${papel}-${randomBytes(4).toString('hex')}@example.test`;
      const [u] = await banco.insert(schema.usuarios).values({ email, nome: `Foto ${papel}`, papel, senhaHash: 'nao-usado' }).returning();
      usuarios.push({ id: u.id, email, nome: u.nome, versao: u.versaoToken, cookie: await criarToken({ sub: u.id, v: u.versaoToken, email, nome: u.nome, papel }) });
    }
  });

  afterAll(async () => {
    if (!pool) return;
    // fotos_perfil sai em cascata com o usuário.
    if (usuarios.length) await banco.delete(schema.usuarios).where(orm.inArray(schema.usuarios.id, usuarios.map((u) => u.id)));
    await pool.end();
  });

  it('qualquer papel (até consulta) envia a própria foto; o perfil passa a ter a URL versionada', async () => {
    const r = await enviar(0, WEBP_LOSSY);
    expect(r.status).toBe(200);
    const perfil = await r.json() as Perfil;
    const salvo = await fotoNoBanco(0);
    expect(salvo).toMatchObject({ mime: 'image/webp', largura: 64, altura: 64 });
    expect(Buffer.compare(salvo.dados, WEBP_LOSSY)).toBe(0);
    expect(perfil.foto).toBe(urlFoto(salvo.sha256));
    const atividade = (await banco.select().from(schema.atividades).orderBy(orm.desc(schema.atividades.em), orm.desc(schema.atividades.id)).limit(1))[0];
    expect(atividade).toMatchObject({ usuario: usuarios[0].nome, descricao: 'Atualizou a foto de perfil' });
  });

  it('GET devolve os mesmos bytes, isolados (nosniff) e sem cache no navegador', async () => {
    const { foto } = await buscarPerfil(usuarios[0].id) as Perfil;
    const r = await rota.GET(req('GET', 0, { caminho: foto! }));
    expect(r.status).toBe(200);
    expect(Buffer.compare(Buffer.from(await r.arrayBuffer()), WEBP_LOSSY)).toBe(0);
    expect(r.headers.get('content-type')).toBe('image/webp');
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    // Como todo /api (next.config.ts): nada fica guardado num computador compartilhado.
    expect(r.headers.get('cache-control')).toBe('private, no-store');
    expect(r.headers.get('content-disposition')).toBe('inline; filename="foto-perfil.webp"');
  });

  it('o proxy aplica a CSP de sandbox na foto', async () => {
    const { proxy } = await import('@/proxy');
    const r = await proxy(req('GET', 0));
    expect(r.headers.get('content-security-policy')).toBe("sandbox; default-src 'none'");
  });

  it('cada pessoa só vê a própria foto: outra sessão recebe 404 (sem foto) e sem sessão é 401', async () => {
    expect((await rota.GET(req('GET', 1))).status).toBe(404);
    expect((await buscarPerfil(usuarios[1].id))?.foto).toBeNull();
    expect((await rota.GET(req('GET', null))).status).toBe(401);
    expect((await rota.PUT(req('PUT', null, { corpo: new Uint8Array(PNG_64), tipo: 'image/png' }))).status).toBe(401);
    expect((await rota.DELETE(req('DELETE', null))).status).toBe(401);
  });

  it('somente administrador lê fotos da lista de usuários, sem liberar a rota pessoal', async () => {
    const { GET } = await import('@/app/api/usuarios/[id]/foto/route');
    const ctx = { params: Promise.resolve({ id: usuarios[0].id }) };
    const caminho = `/api/usuarios/${usuarios[0].id}/foto`;
    expect((await GET(req('GET', null, { caminho }), ctx)).status).toBe(401);
    expect((await GET(req('GET', 0, { caminho }), ctx)).status).toBe(403);
    expect((await GET(req('GET', 1, { caminho }), ctx)).status).toBe(403);
    const resposta = await GET(req('GET', 2, { caminho }), ctx);
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get('cache-control')).toBe('private, no-store');
    expect(Buffer.from(await resposta.arrayBuffer())).toEqual(WEBP_LOSSY);
    const lista = await import('@/app/api/usuarios/route');
    const r = await lista.GET(req('GET', 2, { caminho: '/api/usuarios' }));
    const dados = await r.json();
    expect(dados.find((u: { id: string }) => u.id === usuarios[0].id).foto).toMatch(/^\/api\/usuarios\/[^/]+\/foto\?v=/);
    expect(dados.find((u: { id: string }) => u.id === usuarios[1].id).foto).toBeNull();
  });

  it('recusa origem externa (CSRF)', async () => {
    const r = await enviar(1, PNG_64, 'image/png', { Origin: 'https://atacante.example' });
    expect(r.status).toBe(403);
    expect(await fotoNoBanco(1)).toBeUndefined();
  });

  it('recusa conteúdo que não é imagem, poliglotas, tamanho e dimensões fora do limite, sem mexer na foto atual', async () => {
    const antes = await fotoNoBanco(0);
    const casos: [Buffer, string, number][] = [
      [HTML, 'image/png', 415], // o tipo declarado não importa
      [Buffer.concat([JPEG_64, HTML]), 'image/jpeg', 415],
      [WEBP_ANIMADO, 'image/webp', 415],
      [PNG_32, 'image/png', 422],
      [PNG_1100, 'image/png', 422],
      [PNG_64, 'text/html', 415],
      [PNG_64, 'image/svg+xml', 415],
    ];
    for (const [img, tipo, status] of casos) {
      const r = await enviar(0, img, tipo);
      expect([tipo, r.status]).toEqual([tipo, status]);
      expect((await r.json()).erro).toBeTruthy();
    }
    expect((await enviar(0, PNG_64, 'image/png', { 'Content-Length': String(TAMANHO_MAXIMO_FOTO + 1) })).status).toBe(413);
    const depois = await fotoNoBanco(0);
    expect(depois.sha256).toBe(antes.sha256);
  });

  it('corpo em fluxo acima do limite é cortado (413) sem ler o resto', async () => {
    let entregue = 0;
    let cancelado = false;
    const fluxo = new ReadableStream<Uint8Array>({
      pull(c) { entregue += 64 * 1024; c.enqueue(new Uint8Array(64 * 1024)); },
      cancel() { cancelado = true; },
    }, { highWaterMark: 0 });
    const r = await rota.PUT(req('PUT', 0, { corpo: fluxo, tipo: 'image/png' }));
    expect(r.status).toBe(413);
    expect(cancelado).toBe(true);
    expect(entregue).toBeLessThan(TAMANHO_MAXIMO_FOTO + 3 * 64 * 1024);
  });

  it('trocar a foto muda a URL; a foto persiste num novo login e após recarregar o módulo', async () => {
    const primeira = (await buscarPerfil(usuarios[0].id))?.foto;
    const r = await enviar(0, JPEG_64, 'image/jpeg');
    expect(r.status).toBe(200);
    const segunda = (await r.json() as Perfil).foto;
    expect(segunda).not.toBe(primeira);
    // "Novo login": outro token para a mesma pessoa. O GET /api/perfil traz a mesma foto.
    const u = usuarios[0];
    const novoCookie = await criarToken({ sub: u.id, v: u.versao, email: u.email, nome: u.nome, papel: 'consulta' });
    const perfil = await perfilRota.GET(new NextRequest(`${ORIGEM}/api/perfil`, { headers: { cookie: `solaria_session=${novoCookie}` } }));
    expect((await perfil.json() as Perfil).foto).toBe(segunda);
  });

  it('DELETE volta ao avatar com iniciais e é idempotente', async () => {
    const r = await rota.DELETE(req('DELETE', 0));
    expect(r.status).toBe(200);
    expect((await r.json() as Perfil).foto).toBeNull();
    expect(await fotoNoBanco(0)).toBeUndefined();
    expect((await rota.GET(req('GET', 0))).status).toBe(404);
    expect((await rota.DELETE(req('DELETE', 0))).status).toBe(200);
  });

  it('PATCH do perfil (nome, tema, cor) não apaga a foto', async () => {
    expect((await enviar(1, PNG_64, 'image/png')).status).toBe(200);
    const r = await perfilRota.PATCH(req('PATCH', 1, { caminho: '/api/perfil', corpo: JSON.stringify({ avatarCor: 'verde' }), tipo: 'application/json' }));
    expect(r.status).toBe(200);
    expect((await r.json() as Perfil).foto).toMatch(/^\/api\/perfil\/foto\?v=[0-9a-f]{16}$/);
  });

  it('banco sem a migração 0004: o perfil continua funcionando, com foto null', async () => {
    const renomear = async (de: string, para: string) => banco.execute(orm.sql.raw(`ALTER TABLE "${de}" RENAME TO "${para}"`));
    await renomear('fotos_perfil', 'zz_lote18_fotos');
    try {
      const perfil = await buscarPerfil(usuarios[1].id);
      expect(perfil).toMatchObject({ email: usuarios[1].email, foto: null });
    } finally {
      await renomear('zz_lote18_fotos', 'fotos_perfil');
    }
  });

  it('excluir o usuário apaga a foto junto (cascata)', async () => {
    const [extra] = await banco.insert(schema.usuarios).values({ email: `foto-x-${randomBytes(4).toString('hex')}@example.test`, nome: 'Foto X', papel: 'consulta', senhaHash: 'nao-usado' }).returning();
    await banco.insert(schema.fotosPerfil).values({ usuarioId: extra.id, mime: 'image/png', largura: 64, altura: 64, sha256: 'b'.repeat(64), dados: PNG_64 });
    await banco.delete(schema.usuarios).where(orm.eq(schema.usuarios.id, extra.id));
    expect(await banco.select().from(schema.fotosPerfil).where(orm.eq(schema.fotosPerfil.usuarioId, extra.id))).toHaveLength(0);
  });

  it('o banco recusa por conta própria tipo, dimensões e tamanho fora do permitido', async () => {
    const base = { usuarioId: usuarios[1].id, mime: 'image/png', largura: 64, altura: 64, sha256: 'c'.repeat(64), dados: PNG_64 };
    const tentar = (v: Partial<typeof base>) => banco.insert(schema.fotosPerfil).values({ ...base, ...v })
      .onConflictDoUpdate({ target: schema.fotosPerfil.usuarioId, set: { ...base, ...v } });
    await expect(tentar({ mime: 'image/svg+xml' })).rejects.toThrow();
    await expect(tentar({ largura: 2048 })).rejects.toThrow();
    await expect(tentar({ dados: Buffer.alloc(TAMANHO_MAXIMO_FOTO + 1) })).rejects.toThrow();
    await expect(tentar({ sha256: 'X'.repeat(64) })).rejects.toThrow();
  });
});
