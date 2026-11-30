import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Check, FileText, Image as IconeImagem } from 'lucide-react';
import { Marca } from '@/frontend/components/marca';
import { CampoSolar, SolEmCamadas } from '@/frontend/components/sol';
import { RevelarAoRolar } from '@/frontend/components/revelar';

export const metadata: Metadata = {
  title: 'Gestão de usinas solares',
  description: 'Gerencie usinas solares, licenças, manutenções e obrigações ambientais em uma única plataforma.',
};

/*
 * Página pública (redesenhada no Lote 18). Tudo o que aparece é do produto real; as miniaturas dos
 * módulos usam dados de exemplo e dizem isso. Sem clientes, depoimentos, certificações ou números
 * inventados. Sem imagens externas: o sol e o campo solar são CSS e SVG.
 */

function MarcaInicio() {
  return (
    <Link href="/" className="rounded-lg" aria-label="Solaria Management, página inicial">
      <Marca tom="claro" />
    </Link>
  );
}

/* ---------- Miniaturas dos módulos (ilustrativas, desenhadas com HTML) ---------- */

function MiniUsinas() {
  const usinas = [
    { nome: 'Usina Vale do Sol', local: 'Petrolina, PE', mwp: 30, ativa: true },
    { nome: 'Usina Serra Clara', local: 'Juazeiro, BA', mwp: 12.5, ativa: true },
    { nome: 'Usina Lagoa Nova', local: 'Lapa, BA', mwp: 2.4, ativa: false },
  ];
  return (
    <div className="mini mini-claro">
      <ul className="divide-y divide-[#e3ecea]">
        {usinas.map((u) => (
          <li key={u.nome} className={`flex items-center gap-4 py-3.5 ${u.ativa ? '' : 'opacity-60'}`}>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-[#10343a]">{u.nome}</p>
              <p className="text-xs text-[#5f7a80]">{u.local}</p>
            </div>
            <div className="hidden w-32 sm:block" aria-hidden>
              <div className="h-1.5 rounded-full bg-[#e6efed]"><div className="mini-barra h-1.5 rounded-full bg-[#f2a12e]" style={{ width: `${(u.mwp / 30) * 100}%` }} /></div>
            </div>
            <span className="w-20 whitespace-nowrap text-right text-sm font-semibold tabular-nums text-[#10343a]">{u.mwp.toLocaleString('pt-BR')} MWp</span>
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${u.ativa ? 'bg-[#e1f5eb] text-[#1f7a5e]' : 'bg-[#eceff0] text-[#5b6b70]'}`}>{u.ativa ? 'Ativa' : 'Inativa'}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function MiniLicencas() {
  const marcos = [
    { pos: 12, rotulo: 'LO 0142', estado: 'vencida', texto: 'Venceu há 9 dias' },
    { pos: 38, rotulo: 'LI 0087', estado: 'atencao', texto: 'Vence em 23 dias' },
    { pos: 82, rotulo: 'LO 0311', estado: 'ok', texto: 'Válida até 2028' },
  ] as const;
  const cor = { vencida: 'bg-[#d9534f]', atencao: 'bg-[#f2a12e]', ok: 'bg-[#2f9e7a]' };
  return (
    <div className="mini mini-claro">
      {/* Celular: lista. Telas maiores: linha do tempo. */}
      <ul className="space-y-2.5 sm:hidden">
        {marcos.map((m) => (
          <li key={m.rotulo} className="flex items-center gap-3 text-sm">
            <span className={`size-2.5 shrink-0 rounded-full ${cor[m.estado]}`} />
            <span className="font-semibold text-[#10343a]">{m.rotulo}</span>
            <span className="ml-auto text-xs text-[#5f7a80]">{m.texto}</span>
          </li>
        ))}
      </ul>
      <div className="relative mt-2 hidden h-28 sm:block">
        <div className="absolute inset-x-0 top-12 h-px bg-[#cfe0dd]" />
        <div className="absolute top-9 h-7 w-px bg-[#10343a]" style={{ left: '22%' }} aria-hidden />
        <span className="absolute top-2 -translate-x-1/2 text-[11px] font-semibold text-[#10343a]" style={{ left: '22%' }}>Hoje</span>
        {marcos.map((m) => (
          <div key={m.rotulo} className="mini-marco absolute top-[42px] -translate-x-1/2 text-center" style={{ left: `${m.pos}%` }}>
            <span className={`mx-auto block size-3.5 rounded-full ring-4 ring-white ${cor[m.estado]}`} />
            <span className="mt-2 block whitespace-nowrap text-xs font-semibold text-[#10343a]">{m.rotulo}</span>
            <span className="block whitespace-nowrap text-[11px] text-[#5f7a80]">{m.texto}</span>
          </div>
        ))}
      </div>
      <p className="mt-3 rounded-lg bg-[#fff4de] px-3 py-2 text-xs text-[#7a4b05]">Próxima ação: renovar a LO 0142 e anexar o protocolo.</p>
    </div>
  );
}

function MiniManutencoes() {
  const colunas = [
    { titulo: 'Pendente', itens: [{ t: 'Limpeza dos módulos', p: 'alta' }, { t: 'Termografia anual', p: 'media' }] },
    { titulo: 'Em andamento', itens: [{ t: 'Troca de string box', p: 'alta' }] },
    { titulo: 'Concluída', itens: [{ t: 'Laudo de aterramento', p: 'baixa' }] },
  ];
  const prioridade: Record<string, string> = { alta: 'bg-[#fde3e1] text-[#a3302b]', media: 'bg-[#fff1d6] text-[#8a5a06]', baixa: 'bg-[#eceff0] text-[#56666b]' };
  const nome: Record<string, string> = { alta: 'Alta', media: 'Média', baixa: 'Baixa' };
  return (
    <div className="mini mini-claro grid gap-2.5 sm:grid-cols-3">
      {colunas.map((c, i) => (
        <div key={c.titulo} className="rounded-xl bg-[#f3f7f6] p-2.5">
          <p className="mb-2 text-xs font-semibold text-[#3d5a60]">{c.titulo}</p>
          <div className="space-y-2">
            {c.itens.map((item) => (
              <div key={item.t} className="mini-cartao rounded-lg border border-[#e1ebe9] bg-white p-2.5" style={{ '--atraso': `${i * 90}ms` } as React.CSSProperties}>
                <p className={`text-xs font-medium leading-snug text-[#10343a] ${i === 2 ? 'line-through decoration-[#9ab4b0]' : ''}`}>{item.t}</p>
                <span className={`mt-1.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${prioridade[item.p]}`}>{nome[item.p]}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function MiniCondicionantes() {
  const ciclos = ['Jan', 'Abr', 'Jul', 'Out'];
  return (
    <div className="mini">
      <p className="text-sm font-semibold text-[#10343a]">Relatório de monitoramento</p>
      <p className="text-xs text-[#5f7a80]">Trimestral · LO 0311</p>
      <ol className="mt-4 grid grid-cols-4 gap-1.5">
        {ciclos.map((c, i) => (
          <li key={c} className={`rounded-lg px-2 py-2 text-center text-xs ${i < 2 ? 'bg-[#e1f5eb] text-[#1f7a5e]' : i === 2 ? 'bg-[#fff1d6] font-semibold text-[#8a5a06] ring-1 ring-[#f2c46e]' : 'bg-[#f1f5f4] text-[#7a8f93]'}`}>
            {i < 2 && <Check className="mx-auto mb-0.5 size-3.5" aria-hidden />}{c}
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs text-[#5f7a80]">Cumprido em jan. e abr. Próximo prazo em julho.</p>
    </div>
  );
}

function MiniDocumentos() {
  const docs = [
    { nome: 'Licenca-Operacao.pdf', Icone: FileText, meta: 'PDF · válido até 2028' },
    { nome: 'Laudo-aterramento.pdf', Icone: FileText, meta: 'PDF · 1,2 MB' },
    { nome: 'Foto-inversor.jpg', Icone: IconeImagem, meta: 'JPEG · 640 KB' },
  ];
  return (
    <div className="mini">
      <ul className="space-y-2">
        {docs.map(({ nome, Icone, meta }) => (
          <li key={nome} className="flex items-center gap-3 rounded-lg bg-[#f3f7f6] px-3 py-2">
            <Icone className="size-4 shrink-0 text-[#18898d]" aria-hidden />
            <span className="min-w-0 flex-1 truncate text-xs font-medium text-[#10343a]">{nome}</span>
            <span className="hidden text-[11px] text-[#5f7a80] sm:inline">{meta}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-[#5f7a80]">PDF, PNG ou JPEG de até 8 MB, ligados à usina, licença ou condicionante.</p>
    </div>
  );
}

function MiniAlertas() {
  const alertas = [
    { cor: 'bg-[#d9534f]', texto: 'Licença de operação vencida', quando: 'há 9 dias' },
    { cor: 'bg-[#d9534f]', texto: 'Manutenção de alta prioridade atrasada', quando: 'há 2 dias' },
    { cor: 'bg-[#f2a12e]', texto: 'Condicionante trimestral', quando: 'em 12 dias' },
  ];
  return (
    <div className="mini">
      <ul className="space-y-2.5">
        {alertas.map((a) => (
          <li key={a.texto} className="flex items-start gap-2.5">
            <span className={`mt-1.5 size-2 shrink-0 rounded-full ${a.cor}`} />
            <span className="min-w-0 flex-1 text-xs leading-snug text-[#10343a]">{a.texto}</span>
            <span className="shrink-0 text-[11px] text-[#5f7a80]">{a.quando}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-[#5f7a80]">Ordenados pelo que vence ou atrasou primeiro.</p>
    </div>
  );
}

const MODULOS_LARGOS = [
  {
    id: 'usinas', titulo: 'Usinas',
    texto: 'Localização, capacidade e situação de cada usina à vista. Usinas inativas ficam separadas e somente para consulta, com o histórico preservado.',
    Mini: MiniUsinas,
  },
  {
    id: 'licencas', titulo: 'Licenças e conformidade',
    texto: 'A validade de cada licença numa linha do tempo, com aviso antes do vencimento e a próxima ação indicada.',
    Mini: MiniLicencas,
  },
  {
    id: 'manutencoes', titulo: 'Manutenções',
    texto: 'Prioridade, prazo e responsável num quadro só. O andamento muda em um clique, e as atrasadas sobem para o topo.',
    Mini: MiniManutencoes,
  },
];

const MODULOS_COMPACTOS = [
  { id: 'condicionantes', titulo: 'Condicionantes', texto: 'As obrigações de cada licença, com prazo, recorrência e o histórico do que já foi cumprido.', Mini: MiniCondicionantes },
  { id: 'documentos', titulo: 'Documentos', texto: 'Laudos, licenças e comprovantes guardados junto da usina certa, com a validade conferida.', Mini: MiniDocumentos },
  { id: 'alertas', titulo: 'Indicadores e alertas', texto: 'O painel mostra primeiro o que precisa de ação, para a equipe começar o dia pelo mais urgente.', Mini: MiniAlertas },
];

const BENEFICIOS = [
  { titulo: 'Tudo centralizado', texto: 'Usinas, licenças, manutenções, condicionantes e documentos no mesmo lugar, sem planilhas paralelas.' },
  { titulo: 'Informação organizada', texto: 'Cada registro ligado à sua usina, com filtros por situação, prazo e responsável.' },
  { titulo: 'Vencimentos à vista', texto: 'Licenças e documentos mostram quanto falta para vencer, e os alertas avisam antes.' },
  { titulo: 'Conformidade acompanhada', texto: 'Condicionantes com prazos recorrentes e o registro de cada cumprimento.' },
  { titulo: 'Acesso controlado', texto: 'Contas individuais com permissão de administrador, gestor ou consulta, e registro das atividades.' },
  { titulo: 'Menos risco de perder prazos', texto: 'O que vence primeiro aparece primeiro, no painel e na lista de alertas.' },
];

const PASSOS = [
  { titulo: 'Cadastre as usinas', texto: 'Nome, localização, capacidade e situação de cada uma.' },
  { titulo: 'Registre o que cada usina exige', texto: 'Licenças, condicionantes, manutenções e documentos, com prazos e responsáveis.' },
  { titulo: 'Acompanhe pelo painel', texto: 'Alertas e indicadores mostram o que fazer a seguir.' },
];

export default function PaginaInicial() {
  return (
    <div className="landing-page min-h-screen overflow-x-clip">
      <RevelarAoRolar />
      <header className="landing-cabecalho absolute inset-x-0 top-0 z-30">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-5 lg:px-8">
          <MarcaInicio />
          <nav aria-label="Navegação da página inicial" className="hidden items-center gap-8 text-sm font-medium text-[#b6cfcf] md:flex">
            <a href="#modulos" className="landing-link">Módulos</a>
            <a href="#beneficios" className="landing-link">Benefícios</a>
            <a href="#como-comecar" className="landing-link">Como começar</a>
          </nav>
          <Link href="/login" className="landing-botao-primario inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold sm:px-5">
            Entrar <ArrowRight className="landing-seta size-4" aria-hidden />
          </Link>
        </div>
      </header>

      <main>
        <section className="landing-hero relative isolate overflow-hidden" aria-labelledby="titulo-principal">
          <div className="landing-ceu absolute inset-0 -z-10" aria-hidden />
          <SolEmCamadas className="landing-sol" />
          <div className="landing-horizonte absolute inset-x-0 bottom-0" aria-hidden><CampoSolar /></div>
          <div className="landing-hero-conteudo relative z-10 mx-auto max-w-7xl px-5 pt-32 sm:pt-40 lg:px-8">
            <h1 id="titulo-principal" className="landing-titulo text-[clamp(2.5rem,6.6vw,5.4rem)] font-extrabold leading-[1] text-[#f7f4ea]">
              <span className="block">Energia que transforma.</span>
              <span className="block">Gestão que simplifica.</span>
            </h1>
            <p className="mt-7 max-w-xl text-lg leading-relaxed text-[#b9d0d0] sm:text-xl">
              Gerencie usinas solares, licenças, manutenções e obrigações ambientais em uma única plataforma.
            </p>
            <div className="mt-10 flex flex-wrap items-center gap-3">
              <Link href="/login" className="landing-botao-primario inline-flex min-h-12 items-center gap-2 rounded-full px-7 py-3 text-base font-bold">
                Acessar plataforma <ArrowRight className="landing-seta size-4" aria-hidden />
              </Link>
              <a href="#modulos" className="landing-botao-secundario inline-flex min-h-12 items-center rounded-full px-6 py-3 text-base font-semibold">Conhecer os módulos</a>
            </div>
          </div>
        </section>

        <section id="modulos" className="landing-papel scroll-mt-6 px-5 py-24 sm:py-32 lg:px-8" aria-labelledby="titulo-modulos">
          <div className="mx-auto max-w-7xl">
            <h2 id="titulo-modulos" className="landing-h2 max-w-3xl text-[#0b3037]">Tudo o que a operação acompanha, no mesmo lugar.</h2>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-[#4f6a70]">Seis áreas que conversam entre si. As miniaturas abaixo usam dados de exemplo.</p>

            <div className="mt-20 space-y-24 sm:space-y-32">
              {MODULOS_LARGOS.map(({ id, titulo, texto, Mini }, i) => (
                <article key={id} id={id} data-revelar="" className={`landing-modulo grid items-center gap-10 lg:grid-cols-12 lg:gap-16 ${i % 2 ? 'lg:[&>div:first-child]:order-2' : ''}`}>
                  <div className="lg:col-span-5">
                    <h3 className="text-[clamp(1.75rem,3vw,2.4rem)] font-bold leading-tight text-[#0b3037]">{titulo}</h3>
                    <p className="mt-4 max-w-md text-lg leading-relaxed text-[#4f6a70]">{texto}</p>
                  </div>
                  <div className="lg:col-span-7"><Mini /></div>
                </article>
              ))}
            </div>

            <div className="mt-28 grid gap-x-8 gap-y-14 md:grid-cols-3">
              {MODULOS_COMPACTOS.map(({ id, titulo, texto, Mini }) => (
                <article key={id} id={id} data-revelar="" className="landing-modulo flex flex-col">
                  <h3 className="text-xl font-bold text-[#0b3037]">{titulo}</h3>
                  <p className="mt-2 mb-6 leading-relaxed text-[#4f6a70]">{texto}</p>
                  <div className="mt-auto"><Mini /></div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="beneficios" className="landing-escuro scroll-mt-6 px-5 py-24 sm:py-32 lg:px-8" aria-labelledby="titulo-beneficios">
          <div className="mx-auto grid max-w-7xl gap-14 lg:grid-cols-12">
            <h2 id="titulo-beneficios" className="landing-h2 text-[#f7f4ea] lg:col-span-4">Por que reunir tudo num só sistema</h2>
            <dl className="grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:col-span-8">
              {BENEFICIOS.map((b) => (
                <div key={b.titulo} data-revelar="" className="landing-beneficio border-t border-[#2a5560] pt-5">
                  <dt className="text-lg font-semibold text-[#f7f4ea]">{b.titulo}</dt>
                  <dd className="mt-2 leading-relaxed text-[#a9c3c4]">{b.texto}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section id="como-comecar" className="landing-papel scroll-mt-6 px-5 py-24 sm:py-32 lg:px-8" aria-labelledby="titulo-como-comecar">
          <div className="mx-auto max-w-7xl">
            <h2 id="titulo-como-comecar" className="landing-h2 max-w-2xl text-[#0b3037]">Como começar</h2>
            <ol className="landing-passos mt-14 grid gap-10 md:grid-cols-3">
              {PASSOS.map((p, i) => (
                <li key={p.titulo} data-revelar="" className="landing-passo relative">
                  <span className="landing-passo-numero">{i + 1}</span>
                  <h3 className="mt-5 text-xl font-bold text-[#0b3037]">{p.titulo}</h3>
                  <p className="mt-2 leading-relaxed text-[#4f6a70]">{p.texto}</p>
                </li>
              ))}
            </ol>
            <div className="mt-24 flex flex-col items-start gap-6 rounded-[28px] bg-[#0b3a44] px-7 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-12">
              <div>
                <p className="text-2xl font-bold text-[#f7f4ea] sm:text-3xl">Comece pelo painel.</p>
                <p className="mt-2 text-[#a9c3c4]">Entre com a conta criada pelo administrador da sua equipe.</p>
              </div>
              <Link href="/login" className="landing-botao-primario inline-flex min-h-12 shrink-0 items-center gap-2 rounded-full px-7 py-3 text-base font-bold">
                Entrar no Solaria <ArrowRight className="landing-seta size-4" aria-hidden />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-[#041d24] px-5 py-10 lg:px-8">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
          <MarcaInicio />
          <nav aria-label="Rodapé" className="flex flex-wrap gap-6 text-sm text-[#a2bdc0]">
            <a href="#modulos" className="landing-link">Módulos</a>
            <a href="#beneficios" className="landing-link">Benefícios</a>
            <Link href="/login" className="landing-link">Entrar</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
