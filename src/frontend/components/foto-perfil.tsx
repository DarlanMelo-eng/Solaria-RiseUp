'use client';
import { useCallback, useEffect, useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent } from 'react';
import { Camera, ImageUp, Minus, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Avatar } from '@/frontend/components/avatar';
import { Button, Confirmar, Modal, cx } from '@/frontend/components/ui';
import { useFotoPerfil } from '@/frontend/hooks/useApi';
import {
  FOTO_LADO_FINAL, FOTO_ORIGINAL_MAXIMO_BYTES, FOTO_ORIGINAL_MAXIMO_PIXELS, FOTO_ORIGINAL_MINIMO_LADO, lerCabecalhoImagem,
} from '@/shared/utils/imagem';
import type { CorAvatar } from '@/shared/schemas/perfil';

/*
 * Foto de perfil (Lote 18). Tudo no navegador, sem bibliotecas: a foto escolhida é conferida pelo
 * conteúdo, aberta com createImageBitmap (respeitando a orientação da câmera), reduzida para uma
 * cópia de trabalho e enquadrada (arrastar, pinça, roda do mouse, controle deslizante ou teclado).
 * Ao salvar, só o recorte de 512×512 em WebP (ou JPEG, se o navegador não gerar WebP) é enviado.
 */
const TIPOS = 'image/jpeg,image/png,image/webp';
const LADO_TRABALHO = 2048; // cópia reduzida: zoom de 4× ainda rende 512 px reais no recorte
const ZOOM_MAXIMO = 4;
const LIMITE_ENVIO = 300 * 1024;
const MB = (b: number) => Math.round(b / (1024 * 1024));

type Fonte = { canvas: HTMLCanvasElement; largura: number; altura: number };
type Enquadramento = { zoom: number; x: number; y: number }; // x, y: deslocamento em frações do quadro

/** Confere e abre a foto escolhida. Devolve a cópia de trabalho ou a mensagem para a pessoa. */
async function abrirFoto(arquivo: File): Promise<Fonte | string> {
  if (arquivo.size === 0) return 'O arquivo está vazio.';
  if (arquivo.size > FOTO_ORIGINAL_MAXIMO_BYTES) return `A foto passa de ${MB(FOTO_ORIGINAL_MAXIMO_BYTES)} MB. Escolha uma imagem menor.`;
  let cabecalho;
  try {
    // PNG/WebP normalmente precisam de poucos bytes; JPEG pode ter metadados grandes.
    for (const limite of [64 * 1024, 1024 * 1024, arquivo.size]) {
      cabecalho = lerCabecalhoImagem(new Uint8Array(await arquivo.slice(0, limite).arrayBuffer()));
      if (cabecalho || limite >= arquivo.size) break;
    }
  } catch { return 'Não foi possível ler o arquivo. Tente de novo.'; }
  if (!cabecalho) return 'Use uma imagem JPEG, PNG ou WebP.';
  const { largura, altura } = cabecalho;
  if (largura < FOTO_ORIGINAL_MINIMO_LADO || altura < FOTO_ORIGINAL_MINIMO_LADO) {
    return `A imagem é pequena demais (mínimo de ${FOTO_ORIGINAL_MINIMO_LADO}×${FOTO_ORIGINAL_MINIMO_LADO} pixels).`;
  }
  if (largura * altura > FOTO_ORIGINAL_MAXIMO_PIXELS) return 'A imagem tem resolução alta demais para ser aberta com segurança. Use uma foto de até 50 megapixels.';
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(arquivo, { imageOrientation: 'from-image' }); } catch {
    return 'Não foi possível abrir esta imagem. Ela pode estar corrompida.';
  }
  try {
    const escala = Math.min(1, LADO_TRABALHO / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * escala));
    canvas.height = Math.max(1, Math.round(bitmap.height * escala));
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'Seu navegador não conseguiu preparar a imagem.';
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return { canvas, largura: canvas.width, altura: canvas.height };
  } finally {
    bitmap.close();
  }
}

/** Limita o deslocamento para a foto sempre cobrir o quadro inteiro. */
function limitar(f: Fonte, e: Enquadramento): Enquadramento {
  const menor = Math.min(f.largura, f.altura);
  const folgaX = Math.max(0, (f.largura / menor) * e.zoom - 1) / 2;
  const folgaY = Math.max(0, (f.altura / menor) * e.zoom - 1) / 2;
  return { zoom: e.zoom, x: Math.min(folgaX, Math.max(-folgaX, e.x)), y: Math.min(folgaY, Math.max(-folgaY, e.y)) };
}

/** Desenha a parte enquadrada da fonte num quadrado de `lado` pixels. */
function desenhar(ctx: CanvasRenderingContext2D, f: Fonte, e: Enquadramento, lado: number, fundo?: string) {
  const menor = Math.min(f.largura, f.altura);
  const tamanho = menor / e.zoom; // lado do recorte na fonte
  const sx = f.largura / 2 - (0.5 + e.x) * tamanho;
  const sy = f.altura / 2 - (0.5 + e.y) * tamanho;
  ctx.clearRect(0, 0, lado, lado);
  if (fundo) { ctx.fillStyle = fundo; ctx.fillRect(0, 0, lado, lado); }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(f.canvas, sx, sy, tamanho, tamanho, 0, 0, lado, lado);
}

const gerar = (canvas: HTMLCanvasElement, tipo: string, qualidade: number) =>
  new Promise<Blob | null>((ok) => canvas.toBlob(ok, tipo, qualidade));

/** Recorte final, comprimido. WebP quando o navegador gera; senão JPEG. Reduz a qualidade até caber. */
async function exportar(f: Fonte, e: Enquadramento): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = FOTO_LADO_FINAL;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  desenhar(ctx, f, e, FOTO_LADO_FINAL, '#f1f5f9'); // fundo opaco: sem canal alfa, arquivo menor
  for (const qualidade of [0.86, 0.74, 0.6]) {
    let blob = await gerar(canvas, 'image/webp', qualidade);
    if (!blob || blob.type !== 'image/webp') blob = await gerar(canvas, 'image/jpeg', qualidade + 0.02);
    if (blob && blob.size <= LIMITE_ENVIO) return blob;
  }
  return null;
}

export function SecaoFotoPerfil({ nome, cor, foto }: { nome: string; cor: CorAvatar; foto: string | null }) {
  const { remover } = useFotoPerfil();
  const entrada = useRef<HTMLInputElement>(null);
  const [fonte, setFonte] = useState<Fonte | null>(null);
  const [abrindo, setAbrindo] = useState(false);
  const [aviso, setAviso] = useState('');
  const [arrastando, setArrastando] = useState(false);
  const [confirmarRemocao, setConfirmarRemocao] = useState(false);

  async function escolher(arquivo: File | undefined) {
    if (!arquivo) return;
    setAviso('');
    setAbrindo(true);
    const r = await abrirFoto(arquivo);
    setAbrindo(false);
    if (typeof r === 'string') setAviso(r); else setFonte(r);
  }
  const soltar = (e: DragEvent) => {
    e.preventDefault();
    setArrastando(false);
    void escolher(e.dataTransfer.files[0]);
  };

  return (
    <div className="flex flex-wrap items-center gap-5">
      <button type="button" onClick={() => entrada.current?.click()} disabled={abrindo}
        onDragOver={(e) => { e.preventDefault(); setArrastando(true); }} onDragLeave={() => setArrastando(false)} onDrop={soltar}
        aria-label={foto ? 'Trocar foto de perfil' : 'Enviar foto de perfil'}
        className={cx('group relative rounded-full outline-offset-4 transition', arrastando && 'ring-4 ring-amber-400 ring-offset-2')}>
        <Avatar nome={nome} cor={cor} foto={foto} tamanho="lg" />
        <span aria-hidden className="absolute inset-0 flex items-center justify-center rounded-full bg-slate-900/55 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
          <Camera className="size-6" />
        </span>
      </button>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap gap-2">
          <Button type="button" variante="primario" carregando={abrindo} onClick={() => entrada.current?.click()}>
            <ImageUp className="size-4" aria-hidden />{foto ? 'Trocar foto' : 'Enviar foto'}
          </Button>
          {foto && <Button type="button" onClick={() => setConfirmarRemocao(true)}><Trash2 className="size-4" aria-hidden />Remover</Button>}
        </div>
        <p className="text-xs text-slate-500">JPEG, PNG ou WebP, até {MB(FOTO_ORIGINAL_MAXIMO_BYTES)} MB. Você ajusta o enquadramento antes de salvar; guardamos só uma versão reduzida.</p>
        {aviso && <p role="alert" className="text-sm font-medium text-red-600">{aviso}</p>}
      </div>
      <input ref={entrada} type="file" accept={TIPOS} className="sr-only" tabIndex={-1} aria-hidden aria-label="Escolher foto de perfil"
        onChange={(e) => { void escolher(e.target.files?.[0]); e.target.value = ''; }} />
      {fonte && <EditorFoto fonte={fonte} nome={nome} onFechar={() => setFonte(null)} />}
      {confirmarRemocao && <Confirmar titulo="Remover foto de perfil?" mensagem="Seu avatar volta a mostrar as iniciais na cor escolhida. Você pode enviar outra foto quando quiser."
        rotulo="Remover foto" perigo carregando={remover.isPending} onFechar={() => setConfirmarRemocao(false)}
        onConfirmar={() => remover.mutate(undefined, { onSuccess: () => setConfirmarRemocao(false) })} />}
    </div>
  );
}

function EditorFoto({ fonte, nome, onFechar }: { fonte: Fonte; nome: string; onFechar: () => void }) {
  const { enviar } = useFotoPerfil();
  const quadro = useRef<HTMLCanvasElement>(null);
  const previaGrande = useRef<HTMLCanvasElement>(null);
  const previaPequena = useRef<HTMLCanvasElement>(null);
  const [enq, setEnq] = useState<Enquadramento>({ zoom: 1, x: 0, y: 0 });
  const [erro, setErro] = useState('');
  const [preparando, setPreparando] = useState(false);
  const salvando = useRef(false);
  const ocupado = preparando || enviar.isPending;
  const ponteiros = useRef(new Map<number, { x: number; y: number }>());
  const pinca = useRef<{ distancia: number; zoom: number } | null>(null);

  const ajustar = useCallback((mudar: (e: Enquadramento) => Enquadramento) => setEnq((e) => limitar(fonte, mudar(e))), [fonte]);
  const mudarZoom = useCallback((zoom: number) => ajustar((e) => escalar(e, zoom)), [ajustar]);

  // Redesenha o quadro e a prévia redonda a cada ajuste (um quadro de animação por mudança).
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      for (const c of [quadro.current, previaGrande.current, previaPequena.current]) {
        if (!c) continue;
        const lado = Math.round(c.clientWidth * (window.devicePixelRatio || 1));
        if (c.width !== lado) c.width = c.height = lado;
        const ctx = c.getContext('2d');
        if (ctx) desenhar(ctx, fonte, enq, lado);
      }
    });
    return () => cancelAnimationFrame(id);
  }, [fonte, enq]);

  // Roda do mouse: precisa de ouvinte não passivo para não rolar a página junto.
  useEffect(() => {
    const c = quadro.current;
    if (!c) return;
    const roda = (e: WheelEvent) => { e.preventDefault(); setEnq((atual) => limitar(fonte, escalar(atual, atual.zoom * Math.exp(-e.deltaY * 0.0015)))); };
    c.addEventListener('wheel', roda, { passive: false });
    return () => c.removeEventListener('wheel', roda);
  }, [fonte]);

  const mover = (dx: number, dy: number) => {
    const lado = quadro.current?.clientWidth || 1;
    ajustar((e) => ({ ...e, x: e.x + dx / lado, y: e.y + dy / lado }));
  };
  const apertar = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    ponteiros.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ponteiros.current.size === 2) pinca.current = { distancia: distancia(ponteiros.current), zoom: enq.zoom };
  };
  const arrastar = (e: PointerEvent<HTMLCanvasElement>) => {
    const antes = ponteiros.current.get(e.pointerId);
    if (!antes) return;
    ponteiros.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ponteiros.current.size === 2 && pinca.current) {
      mudarZoom(pinca.current.zoom * (distancia(ponteiros.current) / pinca.current.distancia));
    } else if (ponteiros.current.size === 1) {
      mover(e.clientX - antes.x, e.clientY - antes.y);
    }
  };
  const soltar = (e: PointerEvent<HTMLCanvasElement>) => {
    ponteiros.current.delete(e.pointerId);
    if (ponteiros.current.size < 2) pinca.current = null;
  };
  const teclado = (e: KeyboardEvent<HTMLCanvasElement>) => {
    const passo = e.shiftKey ? 40 : 10;
    const acoes: Record<string, () => void> = {
      ArrowLeft: () => mover(passo, 0), ArrowRight: () => mover(-passo, 0), ArrowUp: () => mover(0, passo), ArrowDown: () => mover(0, -passo),
      '+': () => mudarZoom(enq.zoom + 0.1), '=': () => mudarZoom(enq.zoom + 0.1), '-': () => mudarZoom(enq.zoom - 0.1),
    };
    const acao = acoes[e.key];
    if (acao) { e.preventDefault(); acao(); }
  };

  async function salvar() {
    if (salvando.current) return;
    salvando.current = true;
    setErro('');
    setPreparando(true);
    try {
      const blob = await exportar(fonte, enq);
      if (!blob) { setErro('Não foi possível preparar a foto neste navegador. Tente outra imagem.'); return; }
      await enviar.mutateAsync(blob);
      onFechar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar a foto.');
    } finally {
      salvando.current = false;
      setPreparando(false);
    }
  }

  return (
    <Modal titulo="Ajustar foto de perfil" onFechar={() => { if (!ocupado) onFechar(); }} largura="max-w-md">
      <div className="space-y-4">
        <p className="text-sm text-slate-600">Arraste para posicionar e use o zoom para enquadrar. O círculo mostra como a foto vai aparecer.</p>
        <div className="relative mx-auto aspect-square w-full max-w-72 overflow-hidden rounded-2xl bg-slate-100">
          <canvas ref={quadro} tabIndex={0} role="img"
            aria-label="Área de enquadramento da foto. Use as setas para mover e as teclas mais e menos para aproximar ou afastar."
            onPointerDown={apertar} onPointerMove={arrastar} onPointerUp={soltar} onPointerCancel={soltar} onKeyDown={teclado}
            className="size-full cursor-grab touch-none outline-none active:cursor-grabbing focus-visible:ring-4 focus-visible:ring-amber-400" />
          {/* Máscara: escurece fora do círculo, sem bloquear o arraste. */}
          <div aria-hidden className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_rgba(15,23,42,0.45)] ring-2 ring-white/80" />
        </div>
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => mudarZoom(enq.zoom - 0.25)} aria-label="Afastar" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"><Minus className="size-4" /></button>
          <input type="range" min={1} max={ZOOM_MAXIMO} step={0.01} value={enq.zoom} onChange={(e) => mudarZoom(Number(e.target.value))}
            aria-label="Zoom" aria-valuetext={`${Math.round(enq.zoom * 100)}%`} className="h-2 flex-1 cursor-pointer accent-amber-500" />
          <button type="button" onClick={() => mudarZoom(enq.zoom + 0.25)} aria-label="Aproximar" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"><Plus className="size-4" /></button>
          <button type="button" onClick={() => setEnq({ zoom: 1, x: 0, y: 0 })} aria-label="Centralizar" title="Centralizar" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"><RotateCcw className="size-4" /></button>
        </div>
        <div className="flex items-center gap-4 rounded-xl bg-slate-50 p-3">
          <canvas ref={previaGrande} aria-hidden className="size-16 rounded-full bg-slate-200" />
          <canvas ref={previaPequena} aria-hidden className="size-9 rounded-full bg-slate-200" />
          <p className="text-xs text-slate-500">Prévia de como <span className="font-semibold text-slate-700">{nome}</span> vai aparecer no perfil e no topo das páginas.</p>
        </div>
        {erro && <p role="alert" className="text-sm font-medium text-red-600">{erro}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" disabled={ocupado} onClick={onFechar}>Cancelar</Button>
          <Button type="button" variante="primario" carregando={ocupado} onClick={() => void salvar()}>{preparando && !enviar.isPending ? 'Preparando foto...' : 'Salvar foto'}</Button>
        </div>
      </div>
    </Modal>
  );
}

function escalar(e: Enquadramento, zoom: number): Enquadramento {
  const novo = Math.min(ZOOM_MAXIMO, Math.max(1, zoom));
  return { zoom: novo, x: (e.x * novo) / e.zoom, y: (e.y * novo) / e.zoom };
}
function distancia(p: Map<number, { x: number; y: number }>) {
  const [a, b] = [...p.values()];
  return Math.hypot(a.x - b.x, a.y - b.y) || 1;
}
