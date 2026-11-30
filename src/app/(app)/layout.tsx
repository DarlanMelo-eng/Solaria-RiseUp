import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { dehydrate, HydrationBoundary, QueryClient } from '@tanstack/react-query';
import { Shell } from '@/frontend/components/shell';
import { HojeInicial } from '@/frontend/hooks/useHoje';
import { hojeServidor } from '@/backend/lib/fuso';
import { buscarDados, buscarPerfil } from '@/backend/lib/consultas';
import { banco } from '@/backend/lib/db';
import { buscarDocumentos } from '@/backend/lib/documentos';
import { COOKIE_SESSAO, lerSessao } from '@/backend/lib/sessao';
import { verificarUsuarioSessao } from '@/backend/lib/usuarios';
import type { Sessao } from '@/shared/types/solar';

/**
 * Confere a sessão e já busca no servidor o que toda tela usa (perfil e dados).
 * O navegador recebe tudo junto com o HTML: sem esperar 3 requisições depois de carregar,
 * sem "piscar" o tema e sem a barra lateral mudar de tamanho depois de aparecer.
 * O layout não roda de novo ao trocar de página, então isso só acontece na primeira carga.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const token = (await cookies()).get(COOKIE_SESSAO)?.value;
  const lida = await lerSessao(token);
  if (!lida) redirect('/login');
  const sessao = await verificarUsuarioSessao(lida);
  // Assinatura válida, mas o banco recusou a sessão (senha trocada, conta desativada).
  // Ir direto para /login criaria um laço: o proxy, vendo um cookie assinado, mandaria de volta
  // para cá. A rota /sessao-expirada apaga o cookie antes de levar ao login.
  if (!sessao) redirect('/sessao-expirada');

  const [perfil, dados, documentos] = await Promise.all([buscarPerfil(sessao.sub), buscarDados(), buscarDocumentosIniciais()]);
  const qc = new QueryClient();
  qc.setQueryData<Sessao>(['sessao'], { email: sessao.email, nome: sessao.nome, papel: sessao.papel });
  if (perfil) qc.setQueryData(['perfil'], perfil);
  qc.setQueryData(['dados'], dados);
  if (documentos) qc.setQueryData(['documentos'], documentos);

  return (
    <HydrationBoundary state={dehydrate(qc)}>
      {/* Mesma data no HTML e na hidratação, qualquer que seja o fuso do servidor (ver useHoje). */}
      <HojeInicial valor={hojeServidor()}>
        <Shell>{children}</Shell>
      </HojeInicial>
    </HydrationBoundary>
  );
}

/**
 * Metadados dos documentos (nunca o conteúdo), para os alertas do sino, do menu e do dashboard já
 * virem prontos no HTML, iguais no servidor e no navegador (sem divergência na hidratação).
 * Se falhar (ex.: banco ainda sem a migração 0003), a página abre assim mesmo: o navegador busca
 * pela API e, se lá também falhar, as telas mostram "alertas indisponíveis" em vez de "tudo em dia".
 */
async function buscarDocumentosIniciais() {
  try {
    return await buscarDocumentos(banco, {});
  } catch (e) {
    console.error('[solaria] Não foi possível carregar os documentos no layout:', e);
    return null;
  }
}
