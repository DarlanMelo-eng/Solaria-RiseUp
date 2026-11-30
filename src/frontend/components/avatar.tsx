'use client';
import { useState } from 'react';
import { COR_AVATAR, iniciais } from '@/shared/lib/avatar';
import { cx } from '@/shared/lib/cx';
import type { CorAvatar } from '@/shared/schemas/perfil';

const TAMANHOS = {
  sm: { caixa: 'size-9 text-xs', px: 36 },
  md: { caixa: 'size-12 text-sm', px: 48 },
  lg: { caixa: 'size-24 text-3xl', px: 96 },
} as const;

/**
 * Avatar único do sistema (Lote 18): a foto de perfil quando existe, ou as iniciais na cor escolhida.
 * Largura e altura fixas evitam deslocamento de layout enquanto a foto carrega; se a foto falhar
 * (rede, sessão), volta para as iniciais sem quebrar a tela. É decorativo: o nome fica ao lado.
 */
export function Avatar({ nome, cor, foto, tamanho = 'sm', className }: {
  nome: string; cor: CorAvatar; foto?: string | null; tamanho?: keyof typeof TAMANHOS; className?: string;
}) {
  const [falhou, setFalhou] = useState<string | null>(null);
  const t = TAMANHOS[tamanho];
  const comFoto = Boolean(foto) && falhou !== foto;
  return (
    <span aria-hidden className={cx('relative flex shrink-0 items-center justify-center overflow-hidden rounded-full font-bold select-none', t.caixa, !comFoto && COR_AVATAR[cor], className)}>
      {comFoto ? (
        // eslint-disable-next-line @next/next/no-img-element -- foto privada da própria sessão; o otimizador do Next não envia o cookie
        <img src={foto!} alt="" width={t.px} height={t.px} decoding="async" draggable={false}
          onError={() => setFalhou(foto!)} className="size-full object-cover" />
      ) : iniciais(nome)}
    </span>
  );
}
