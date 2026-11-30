import { NextResponse, type NextRequest } from 'next/server';
import { desc } from 'drizzle-orm';
import { banco } from '@/backend/lib/db';
import { atividades } from '@/backend/lib/db/schema';
import { formatarAtividade } from '@/backend/lib/db/formatar';
import { exigir, falhou } from '@/backend/lib/http';
export const runtime = 'nodejs';
export async function GET(req: NextRequest) {
  const sessao = await exigir(req);
  if (falhou(sessao)) return sessao;
  return NextResponse.json((await banco.select().from(atividades).orderBy(desc(atividades.em)).limit(20)).map(formatarAtividade));
}
