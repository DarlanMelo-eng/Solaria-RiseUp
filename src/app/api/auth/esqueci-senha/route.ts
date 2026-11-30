import { after, NextResponse, type NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { banco } from '@/backend/lib/db';
import { usuarios } from '@/backend/lib/db/schema';
import { esqueciSenhaSchema } from '@/shared/schemas/autenticacao';
import { protegerOrigem } from '@/backend/lib/http';
import { lerJsonLimitado } from '@/backend/lib/corpo';
import { obterIp } from '@/backend/lib/ip';
import { chavesTentativa, registrarFalhas, segundosBloqueado } from '@/backend/lib/tentativas';
import { emitirToken, enviarLinkRecuperacao, MENSAGEM_RECUPERACAO } from '@/backend/lib/recuperacao';
export const runtime = 'nodejs';
const resposta = () => NextResponse.json({ mensagem: MENSAGEM_RECUPERACAO }, { headers: { 'Cache-Control': 'no-store' } });
const pausa = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** `after` mantém a tarefa viva depois da resposta; fora de uma requisição do Next (testes), roda solta. */
function emSegundoPlano(tarefa: () => Promise<void>) {
  try { after(tarefa); } catch { void tarefa(); }
}

export async function POST(req: NextRequest) {
  const inicio = Date.now();
  const csrf = protegerOrigem(req);
  if (csrf) return csrf;
  const leitura = await lerJsonLimitado(req.body);
  const r = esqueciSenhaSchema.safeParse(leitura.ok ? leitura.dados : null);
  const email = r.success ? r.data.email : '';
  const ip = obterIp(req);
  // Contador separado por e-mail e IP: impedir flood sem confirmar existência de conta.
  const chaves = chavesTentativa('reset', email || 'invalido', ip);
  const bloqueado = await segundosBloqueado(chaves);
  if (!bloqueado) {
    await registrarFalhas(chaves);
    if (email) {
      const [usuario] = await banco.select().from(usuarios).where(eq(usuarios.email, email)).limit(1);
      if (usuario?.ativo) {
        try {
          const link = await emitirToken(usuario.id, ip);
          // O envio acontece DEPOIS da resposta: um SMTP lento ou fora do ar não muda o tempo de
          // resposta, que assim não revela se o e-mail tem conta (pendência I1 do Lote 17).
          emSegundoPlano(async () => {
            try { await enviarLinkRecuperacao(email, link); } catch { console.error('Falha no envio do e-mail de recuperação de senha.'); }
          });
        } catch {
          console.error('Falha no processamento do envio de recuperação de senha.');
        }
      }
    }
  }
  // Piso temporal idêntico para e-mail com e sem conta (o envio já não pesa: vai depois da resposta).
  await pausa(Math.max(0, 900 - (Date.now() - inicio)));
  return resposta();
}
