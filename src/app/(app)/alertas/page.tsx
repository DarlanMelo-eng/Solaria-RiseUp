'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { AlertTriangle, ChevronRight, CircleCheck, ClipboardCheck, Clock3, FileText, ShieldCheck, Wrench } from 'lucide-react';
import { Badge, Card, ErroCarga, filtroCls, PageHeader, Skeleton, Vazio } from '@/frontend/components/ui';
import { ResumoIndicador } from '@/frontend/components/resumo-indicador';
import { useAlertas } from '@/frontend/hooks/useAlertas';
import { resumirAlertas, ROTULO_TIPO_ALERTA, type Alerta, type TipoAlerta } from '@/shared/utils/alertas';

const ICONE: Record<TipoAlerta, typeof Wrench> = { licenca: ShieldCheck, condicionante: ClipboardCheck, documento: FileText, manutencao: Wrench };
const TIPOS = Object.keys(ROTULO_TIPO_ALERTA) as TipoAlerta[];

function Grupo({ titulo, itens, cor }: { titulo: string; itens: Alerta[]; cor: 'vermelho' | 'amarelo' }) {
  if (!itens.length) return null;
  return (
    <section className="mb-6">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700">{titulo} <Badge cor={cor}>{itens.length}</Badge></h2>
      <Card className="divide-y divide-slate-100">
        {itens.map((a) => {
          const Icone = ICONE[a.tipo];
          return (
            <Link prefetch={false} key={a.id} href={a.href} className="flex items-center gap-4 p-4 hover:bg-slate-50">
              <span className={`rounded-lg p-2 ${cor === 'vermelho' ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-600'}`}><Icone className="size-5" aria-hidden /></span>
              <span className="min-w-0 flex-1"><span className="block font-medium text-slate-900">{a.titulo}</span><span className="block text-sm text-slate-500">{a.detalhe}</span></span>
              <span className="hidden sm:inline"><Badge cor="cinza">{ROTULO_TIPO_ALERTA[a.tipo]}</Badge></span>
              <ChevronRight className="size-4 shrink-0 text-slate-300" aria-hidden />
            </Link>
          );
        })}
      </Card>
    </section>
  );
}

export default function Alertas() {
  const { alertas, carregando, erro, recarregar } = useAlertas();
  // ?tipo= vem dos atalhos do dashboard.
  const doLink = useSearchParams().get('tipo');
  const [tipo, setTipo] = useState<TipoAlerta | ''>(TIPOS.find((t) => t === doLink) ?? '');
  const resumo = useMemo(() => resumirAlertas(alertas), [alertas]);
  const visiveis = useMemo(() => (tipo ? alertas.filter((a) => a.tipo === tipo) : alertas), [alertas, tipo]);
  if (erro) return <ErroCarga onTentar={recarregar} />;
  const criticos = visiveis.filter((a) => a.gravidade === 'critica');
  const atencao = visiveis.filter((a) => a.gravidade === 'atencao');
  return (
    <>
      <PageHeader titulo="Alertas"
        descricao="Licenças, condicionantes e documentos vencidos ou a vencer em até 15 dias; manutenções atrasadas ou com prazo em até 7 dias. Usinas inativas não geram alertas." />
      <section aria-label="Resumo de alertas" className="mb-5 grid gap-3 sm:grid-cols-3">
        <ResumoIndicador titulo="Total de alertas" valor={carregando ? '—' : resumo.total} detalhe="Pendências de usinas ativas" icone={<AlertTriangle className="size-5" />} />
        <ResumoIndicador titulo="Críticos" valor={carregando ? '—' : resumo.criticos} detalhe="Vencidos ou atrasados" icone={<Clock3 className="size-5" />} />
        <ResumoIndicador titulo="Em atenção" valor={carregando ? '—' : resumo.atencao} detalhe="Vencem em breve" icone={<CircleCheck className="size-5" />} />
      </section>
      {!carregando && resumo.total > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <select aria-label="Filtrar por tipo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoAlerta | '')} className={filtroCls}>
            <option value="">Todos os tipos ({resumo.total})</option>
            {TIPOS.map((t) => {
              const n = resumo.porTipo[t].critica + resumo.porTipo[t].atencao;
              return <option key={t} value={t} disabled={!n}>{ROTULO_TIPO_ALERTA[t]} ({n})</option>;
            })}
          </select>
        </div>
      )}
      {carregando ? <Skeleton className="h-48" /> : alertas.length === 0 ? (
        <Card><Vazio titulo="Tudo em dia" texto="Nenhuma licença, condicionante, documento ou manutenção exige ação agora." /></Card>
      ) : visiveis.length === 0 ? (
        <Card><Vazio titulo="Nenhum alerta deste tipo" texto="Selecione todos os tipos para ver as demais pendências." acao={<button type="button" className="font-semibold text-amber-700 hover:underline" onClick={() => setTipo('')}>Ver todos</button>} /></Card>
      ) : (
        <>
          <Grupo titulo="Críticos" cor="vermelho" itens={criticos} />
          <Grupo titulo="Atenção" cor="amarelo" itens={atencao} />
        </>
      )}
    </>
  );
}
