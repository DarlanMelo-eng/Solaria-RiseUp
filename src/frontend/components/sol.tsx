import { cx } from '@/shared/lib/cx';

/**
 * O sol do Solaria em camadas de luz (Lote 18): atmosfera, dois feixes de raios suaves, halo e disco
 * com reflexo. Usado no login e na página pública; o tamanho e a posição vêm de `className`.
 * Só CSS (transform e opacity nos laços, ver globals.css) e decorativo: aria-hidden.
 */
export function SolEmCamadas({ className }: { className?: string }) {
  return (
    <div className={cx('sol-camadas', className)} aria-hidden>
      <span className="sol-atmosfera" />
      <span className="sol-raios sol-raios-a" />
      <span className="sol-raios sol-raios-b" />
      <span className="sol-halo" />
      <span className="sol-disco"><span className="sol-brilho" /></span>
    </div>
  );
}

/*
 * Fileiras de painéis solares em perspectiva, calculadas aqui (no servidor) e desenhadas em SVG.
 * Projeção simples: um ponto no chão (x, z), a uma altura h, vai para a tela dividindo por z. Cada
 * módulo é inclinado (borda de trás mais alta) e as fileiras têm um corredor entre elas, como numa
 * usina de verdade. O ponto de fuga fica sob o sol (à direita).
 */
const LARGURA = 1200;
const FUGA_X = LARGURA * 0.68;
const FOCO = 300;
const OLHO = 2.2;

function projetar(x: number, z: number, h: number): [number, number] {
  return [FUGA_X + (x * FOCO) / z, ((OLHO - h) * FOCO) / z];
}
const ponto = ([x, y]: [number, number]) => `${x.toFixed(1)},${y.toFixed(1)}`;

function montarPaineis() {
  // Um único <path> para os módulos e outro para a divisão das células: poucos nós no DOM.
  const modulos: string[] = [];
  const celulas: string[] = [];
  for (let fileira = 15; fileira >= 0; fileira--) {
    const zFrente = 1.2 + fileira * 1.3;
    const zFundo = zFrente + 0.7;
    for (let coluna = -42; coluna <= 22; coluna++) {
      const x0 = coluna * 0.66;
      const x1 = x0 + 0.62;
      const [a, b, c, d] = [projetar(x0, zFundo, 0.95), projetar(x1, zFundo, 0.95), projetar(x1, zFrente, 0.35), projetar(x0, zFrente, 0.35)];
      if (Math.max(a[0], b[0], c[0], d[0]) < -40 || Math.min(a[0], b[0], c[0], d[0]) > LARGURA + 40) continue;
      modulos.push(`M${ponto(a)}L${ponto(b)}L${ponto(c)}L${ponto(d)}Z`);
      const meio = (p: [number, number], q: [number, number]): [number, number] => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      celulas.push(`M${ponto(meio(a, d))}L${ponto(meio(b, c))}`);
    }
  }
  return { modulos: modulos.join(''), celulas: celulas.join('') };
}
const PAINEIS = montarPaineis();

export function CampoSolar({ className }: { className?: string }) {
  return (
    <svg className={cx('campo-solar', className)} viewBox={`0 0 ${LARGURA} 460`} preserveAspectRatio="xMidYMin slice" aria-hidden>
      <defs>
        <linearGradient id="campo-vidro" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1d5866" />
          <stop offset="1" stopColor="#0c303a" />
        </linearGradient>
        <linearGradient id="campo-chao" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0a3640" />
          <stop offset="1" stopColor="#041d24" />
        </linearGradient>
        <linearGradient id="campo-nevoa" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0b3c45" stopOpacity="0.85" />
          <stop offset="0.22" stopColor="#0b3c45" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="campo-reflexo">
          <stop offset="0" stopColor="#ffe3a8" stopOpacity="0.55" />
          <stop offset="0.45" stopColor="#f9b74e" stopOpacity="0.18" />
          <stop offset="1" stopColor="#f9b74e" stopOpacity="0" />
        </radialGradient>
        <clipPath id="campo-recorte"><path d={PAINEIS.modulos} /></clipPath>
      </defs>
      <rect width={LARGURA} height="460" fill="url(#campo-chao)" />
      <path d={PAINEIS.modulos} fill="url(#campo-vidro)" stroke="#4a8a92" strokeOpacity="0.6" strokeWidth="0.7" />
      <path d={PAINEIS.celulas} fill="none" stroke="#06252d" strokeOpacity="0.55" strokeWidth="0.6" />
      {/* Reflexo do sol nos painéis: passa devagar de um lado ao outro. */}
      <g clipPath="url(#campo-recorte)">
        <ellipse className="campo-reflexo" cx={FUGA_X} cy="120" rx="360" ry="170" fill="url(#campo-reflexo)" />
      </g>
      {/* Névoa no horizonte: as fileiras distantes se dissolvem em vez de virar uma trama densa. */}
      <rect width={LARGURA} height="460" fill="url(#campo-nevoa)" />
    </svg>
  );
}
