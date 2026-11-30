import { NextResponse, type NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { banco } from '@/backend/lib/db';
import { fotosPerfil } from '@/backend/lib/db/schema';
import { cabecalhosFoto } from '@/backend/lib/foto-perfil';
import { erro, exigir, falhou, idValido, type Contexto } from '@/backend/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
/** A lista de usuários é administrativa. A rota pessoal permanece isolada. */
export async function GET(req: NextRequest, { params }: Contexto) {
  const sessao = await exigir(req, 'gerir_usuarios');
  if (falhou(sessao)) return sessao;
  const { id } = await params;
  if (!idValido(id)) return erro('Usuário inválido', 400);
  const [foto] = await banco.select({ mime: fotosPerfil.mime, dados: fotosPerfil.dados })
    .from(fotosPerfil).where(eq(fotosPerfil.usuarioId, id)).limit(1);
  if (!foto) return erro('Foto não encontrada', 404);
  return new NextResponse(new Uint8Array(foto.dados), { headers: cabecalhosFoto({ mime: foto.mime, tamanho: foto.dados.length }) });
}
