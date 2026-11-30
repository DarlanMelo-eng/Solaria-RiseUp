import type { Metadata, Viewport } from 'next';
import { connection } from 'next/server';
import './globals.css';
import { Providers } from '@/frontend/components/providers';

export const metadata: Metadata = {
  title: { default: 'Solaria Management', template: '%s · Solaria Management' },
  description: 'Gestão de usinas solares, licenças e manutenções.',
};
export const viewport: Viewport = { themeColor: '#041d24' };

/**
 * A CSP do proxy.ts usa nonce por requisição ('strict-dynamic'). Página pré-renderizada no build
 * (estática) não recebe esse nonce: em PRODUÇÃO o navegador bloqueia todos os scripts dela e a tela
 * não funciona (era o caso de /, /login, /esqueci-senha e /redefinir-senha). `connection()` faz toda
 * página renderizar por requisição, como a documentação do Next exige para CSP com nonce.
 * Em desenvolvimento isso não aparecia, porque o modo dev já renderiza tudo por requisição.
 */
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await connection();
  return (
    <html lang="pt-BR">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
