import { NextResponse, type NextRequest } from 'next/server';
import { eq, sql } from 'drizzle-orm';
import { banco } from '@/backend/lib/db';
import { fotosPerfil } from '@/backend/lib/db/schema';
import { buscarPerfil } from '@/backend/lib/consultas';
import { registrar } from '@/backend/lib/db/atividades';
import { lerComLimite } from '@/backend/lib/documentos';
import { cabecalhosFoto, prepararFoto, TAMANHO_MAXIMO_FOTO } from '@/backend/lib/foto-perfil';
import { erro, exigir, falhou } from '@/backend/lib/http';

/*
 * Foto de perfil (Lote 18). Não há id na rota: cada pessoa só lê, troca ou remove a PRÓPRIA foto,
 * identificada pela sessão. PUT recebe os bytes da imagem já recortada (Content-Type de imagem).
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const semCache = { 'Cache-Control': 'no-store' };
const TIPOS_ACEITOS = ['image/webp', 'image/jpeg', 'image/png'];

export async function GET(req: NextRequest) {
  const sessao = await exigir(req);
  if (falhou(sessao)) return sessao;
  const [foto] = await banco.select({ mime: fotosPerfil.mime, dados: fotosPerfil.dados })
    .from(fotosPerfil).where(eq(fotosPerfil.usuarioId, sessao.sub)).limit(1);
  if (!foto) return erro('Você ainda não tem foto de perfil', 404);
  return new NextResponse(new Uint8Array(foto.dados), { headers: cabecalhosFoto({ mime: foto.mime, tamanho: foto.dados.length }) });
}

export async function PUT(req: NextRequest) {
  const diagnostico = process.env.NODE_ENV === 'development';
  const inicio = performance.now();
  let anterior = inicio;
  const tempos: Record<string, number> = {};
  const medir = (etapa: string) => {
    if (!diagnostico) return;
    const agora = performance.now();
    tempos[etapa] = Math.round(agora - anterior);
    anterior = agora;
  };
  const sessao = await exigir(req);
  medir('autenticacao_ms');
  if (falhou(sessao)) return sessao;
  const tipo = req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
  if (!TIPOS_ACEITOS.includes(tipo)) return erro('Envie a foto como imagem JPEG, PNG ou WebP', 415);
  const bruto = req.headers.get('content-length');
  const declarado = bruto !== null && /^\d+$/.test(bruto) ? Number(bruto) : undefined;
  // Recusa antes de ler o corpo quando o tamanho declarado já passa do limite.
  if (declarado !== undefined && declarado > TAMANHO_MAXIMO_FOTO) return erro('A foto ajustada é grande demais', 413);
  const lido = await lerComLimite(req.body, TAMANHO_MAXIMO_FOTO);
  medir('leitura_upload_ms');
  if (!lido.ok) return lido.excedeu ? erro('A foto ajustada é grande demais', 413) : erro('Não foi possível ler a foto', 400);
  const foto = prepararFoto(lido.corpo, declarado);
  medir('validacao_imagem_ms');
  if (!foto.ok) return erro(foto.erro, foto.status);

  const dados = Buffer.from(lido.corpo.buffer, lido.corpo.byteOffset, lido.corpo.byteLength);
  const valores = { mime: foto.mime, largura: foto.largura, altura: foto.altura, sha256: foto.sha256, dados, atualizadoEm: new Date() };
  medir('preparacao_gravacao_ms');
  await banco.transaction(async (tx) => {
    medir('inicio_transacao_ms');
    await tx.insert(fotosPerfil).values({ usuarioId: sessao.sub, ...valores })
      .onConflictDoUpdate({ target: fotosPerfil.usuarioId, set: {
        mime: sql`excluded.mime`, largura: sql`excluded.largura`, altura: sql`excluded.altura`,
        sha256: sql`excluded.sha256`, dados: sql`excluded.dados`, atualizadoEm: sql`excluded.atualizado_em`,
      } });
    medir('gravar_foto_ms');
    await registrar(tx, sessao.nome, 'Atualizou a foto de perfil');
    medir('registrar_historico_ms');
  });
  medir('commit_ms');
  const perfil = await buscarPerfil(sessao.sub, { sha256: foto.sha256 });
  medir('consultar_perfil_ms');
  if (!perfil) return erro('Usuário não encontrado', 404);
  const resposta = NextResponse.json(perfil, { headers: semCache });
  medir('resposta_ms');
  if (diagnostico) console.info('[foto-perfil:PUT]', JSON.stringify({
    bytes: lido.corpo.byteLength, mime: foto.mime, ...tempos, total_ms: Math.round(performance.now() - inicio),
  }));
  return resposta;
}

export async function DELETE(req: NextRequest) {
  const sessao = await exigir(req);
  if (falhou(sessao)) return sessao;
  await banco.transaction(async (tx) => {
    const removidas = await tx.delete(fotosPerfil).where(eq(fotosPerfil.usuarioId, sessao.sub)).returning({ id: fotosPerfil.usuarioId });
    if (removidas.length) await registrar(tx, sessao.nome, 'Removeu a foto de perfil');
  });
  const perfil = await buscarPerfil(sessao.sub);
  if (!perfil) return erro('Usuário não encontrado', 404);
  return NextResponse.json(perfil, { headers: semCache });
}
