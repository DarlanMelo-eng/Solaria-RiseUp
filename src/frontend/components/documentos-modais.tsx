'use client';
import { useId, useMemo, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { FileCheck2, FileText, CloudUpload } from 'lucide-react';
import { ApiError, useEditarDocumento, useEnviarDocumento } from '@/frontend/hooks/useApi';
import { documentoEdicaoSchema, documentoEnvioSchema, type DocumentoEdicao, type DocumentoEnvio } from '@/shared/schemas/solar';
import type { Condicionante, Documento, Licenca, Usina } from '@/shared/types/solar';
import {
  ACEITAR_ARQUIVOS, criarConferenciaArquivo, formatarTamanho, ROTULO_FORMATO, ROTULO_TIPO_DOCUMENTO, sugerirTitulo, TIPOS_DOCUMENTO, validarArquivo,
} from '@/shared/utils/documentos';
import { Button, Campo, cx, inputCls, Modal } from './ui';

/** Erros de campo devolvidos pela API (422) vão para o campo; os demais viram aviso (hooks). */
function mostrarErros(e: unknown, noCampo: (campo: string, mensagem: string) => void) {
  if (e instanceof ApiError && e.detalhes) for (const [campo, mensagem] of Object.entries(e.detalhes)) noCampo(campo, mensagem);
}

function Rodape({ salvando, rotulo, onFechar }: { salvando: boolean; rotulo: string; onFechar: () => void }) {
  return (
    <div className="mt-6 flex justify-end gap-2">
      <Button onClick={onFechar} disabled={salvando}>Cancelar</Button>
      <Button type="submit" variante="primario" carregando={salvando}>{rotulo}</Button>
    </div>
  );
}

/**
 * Área de envio (Lote 18): arrastar e soltar ou clicar para escolher. O input de arquivo continua
 * sendo o controle real (foco, teclado e leitores de tela); a área em volta é o rótulo dele.
 */
function ZonaArquivo({ id, arquivo, erro, conferindo, desativado, aoEscolher }: {
  id: string; arquivo: File | null; erro?: string; conferindo: boolean; desativado: boolean; aoEscolher: (f: File | null) => void;
}) {
  const [sobre, setSobre] = useState(false);
  const idDica = `${id}-dica`;
  return (
    <div>
      <p className="mb-1 block text-sm font-semibold text-slate-700">Arquivo</p>
      <label htmlFor={id}
        onDragOver={(e) => { if (desativado) return; e.preventDefault(); setSobre(true); }}
        onDragLeave={() => setSobre(false)}
        onDrop={(e) => { e.preventDefault(); setSobre(false); if (!desativado) aoEscolher(e.dataTransfer.files[0] ?? null); }}
        className={cx('flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors focus-within:border-amber-500 focus-within:ring-2 focus-within:ring-amber-500/30',
          sobre ? 'border-amber-500 bg-amber-50' : erro ? 'border-red-400 bg-red-50' : arquivo ? 'border-emerald-400 bg-emerald-50' : 'border-slate-300 bg-slate-50 hover:border-amber-400',
          desativado && 'pointer-events-none opacity-60')}>
        {arquivo && !erro ? <FileCheck2 className="size-7 text-emerald-600" aria-hidden /> : <CloudUpload className={cx('size-7', sobre ? 'text-amber-600' : 'text-slate-400')} aria-hidden />}
        {arquivo ? (
          <span className="max-w-full">
            <span className="block truncate text-sm font-semibold text-slate-900">{arquivo.name}</span>
            <span className="text-xs text-slate-500">{conferindo ? 'Conferindo o arquivo…' : `${formatarTamanho(arquivo.size)} · clique ou solte outro arquivo para trocar`}</span>
          </span>
        ) : (
          <span className="text-sm text-slate-700"><span className="font-semibold text-amber-700">Escolha um arquivo</span> ou arraste para cá</span>
        )}
        <span id={idDica} className="text-xs text-slate-500">PDF, PNG ou JPEG, até 8 MB</span>
        <input id={id} type="file" accept={ACEITAR_ARQUIVOS} aria-invalid={!!erro} aria-describedby={erro ? `${id}-erro` : idDica} disabled={desativado}
          onChange={(e) => { aoEscolher(e.target.files?.[0] ?? null); }} className="sr-only" />
      </label>
      {erro && <p id={`${id}-erro`} role="alert" className="mt-1 text-xs font-medium text-red-600">{erro}</p>}
    </div>
  );
}

/** Barra de envio com o progresso real do upload (XMLHttpRequest), anunciada a leitores de tela. */
function ProgressoEnvio({ fracao }: { fracao: number }) {
  const pct = Math.round(fracao * 100);
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs text-slate-600"><span>{pct < 100 ? 'Enviando…' : 'Conferindo no servidor…'}</span><span className="tabular-nums">{pct}%</span></div>
      <div role="progressbar" aria-label="Progresso do envio" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-2 overflow-hidden rounded-full bg-slate-200">
        <div className="h-full origin-left rounded-full bg-amber-500 transition-transform duration-200" style={{ transform: `scaleX(${fracao})` }} />
      </div>
    </div>
  );
}

/** Select vazio ("") vira ausente; o schema do servidor trata o vínculo como opcional. */
const vazioComoAusente = (v: unknown) => (v === '' || v === null ? undefined : v);

/**
 * Envio de documento. O vínculo segue o banco: sempre uma usina; opcionalmente uma licença dessa usina;
 * opcionalmente uma condicionante dessa licença. Quando a tela já está numa usina/licença/condicionante,
 * o vínculo vem preenchido.
 */
export function EnviarDocumentoModal({ usinas, licencas, condicionantes, inicial, usinaFixa, onFechar }: {
  usinas: Usina[]; licencas: Licenca[]; condicionantes: Condicionante[];
  inicial?: { usinaId?: string; licencaId?: string; condicionanteId?: string };
  /** Na aba da usina, a usina não pode ser trocada. */
  usinaFixa?: boolean;
  onFechar: () => void;
}) {
  const enviar = useEnviarDocumento();
  const idArquivo = useId();
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erroArquivo, setErroArquivo] = useState<string>();
  const [conferindo, setConferindo] = useState(false);
  const [progresso, setProgresso] = useState(0);
  // Último título sugerido: troca junto com o arquivo enquanto o usuário não digitar o próprio.
  const sugerido = useRef('');
  const [conferencia] = useState(() => criarConferenciaArquivo());
  const f = useForm<DocumentoEnvio>({
    resolver: zodResolver(documentoEnvioSchema),
    defaultValues: { usinaId: inicial?.usinaId ?? (usinas.length === 1 ? usinas[0].id : ''), licencaId: inicial?.licencaId, condicionanteId: inicial?.condicionanteId, tipo: 'relatorio', titulo: '' },
  });
  const { register, handleSubmit, setValue, getValues, control, formState: { errors, isSubmitting } } = f;
  const usinaId = useWatch({ control, name: 'usinaId' });
  const licencaId = useWatch({ control, name: 'licencaId' });
  const licencasDaUsina = useMemo(() => licencas.filter((l) => l.usinaId === usinaId), [licencas, usinaId]);
  const condicionantesDaLicenca = useMemo(() => condicionantes.filter((c) => c.licencaId === licencaId), [condicionantes, licencaId]);
  const usinaAtual = usinas.find((u) => u.id === usinaId);

  async function escolher(novo: File | null) {
    setArquivo(novo);
    setErroArquivo(undefined);
    if (!novo) { conferencia.descartar(); setConferindo(false); return; }
    setConferindo(true);
    const { atual: vale, problema } = await conferencia.conferir(novo);
    if (!vale) return; // o usuário já escolheu outro arquivo: este resultado não vale mais
    setConferindo(false);
    setErroArquivo(problema ?? undefined);
    const atual = getValues('titulo');
    if (!problema && (!atual || atual === sugerido.current)) {
      sugerido.current = sugerirTitulo(novo.name);
      setValue('titulo', sugerido.current, { shouldValidate: false });
    }
  }

  const salvar = handleSubmit(async (d) => {
    if (!arquivo) { setErroArquivo('Selecione um arquivo'); return; }
    const problema = await validarArquivo(arquivo);
    if (problema) { setErroArquivo(problema); return; }
    try {
      setProgresso(0);
      await enviar.mutateAsync({ dados: d, arquivo, aoProgredir: setProgresso });
      onFechar();
    } catch (e) {
      mostrarErros(e, (campo, mensagem) => {
        if (campo === 'arquivo') setErroArquivo(mensagem);
        else f.setError(campo as keyof DocumentoEnvio, { message: mensagem });
      });
    }
  });
  const salvando = isSubmitting || enviar.isPending;

  return (
    <Modal titulo="Enviar documento" onFechar={() => { if (!salvando) onFechar(); }}>
      <form onSubmit={salvar} noValidate className="space-y-4">
        <ZonaArquivo id={idArquivo} arquivo={arquivo} erro={erroArquivo} conferindo={conferindo} desativado={salvando}
          aoEscolher={(novo) => void escolher(novo)} />
        {salvando && arquivo && <ProgressoEnvio fracao={progresso} />}
        <div className="grid gap-4 sm:grid-cols-[1fr_11rem]">
          <Campo rotulo="Título" id="d-titulo" erro={errors.titulo?.message}>
            <input id="d-titulo" className={inputCls} aria-invalid={!!errors.titulo} {...register('titulo')} />
          </Campo>
          <Campo rotulo="Tipo" id="d-tipo" erro={errors.tipo?.message}>
            <select id="d-tipo" className={inputCls} {...register('tipo')}>
              {TIPOS_DOCUMENTO.map((t) => <option key={t} value={t}>{ROTULO_TIPO_DOCUMENTO[t]}</option>)}
            </select>
          </Campo>
        </div>
        {usinaFixa && usinaAtual ? (
          <div><p className="text-sm text-slate-600">Usina: <strong className="text-slate-900">{usinaAtual.nome}</strong></p>
            {errors.usinaId?.message && <p role="alert" className="text-sm text-red-700">{errors.usinaId.message}</p>}
          </div>
        ) : (
          <Campo rotulo="Usina" id="d-usina" erro={errors.usinaId?.message}>
            <select id="d-usina" className={inputCls} aria-invalid={!!errors.usinaId}
              {...register('usinaId', { onChange: () => { setValue('licencaId', undefined); setValue('condicionanteId', undefined); } })}>
              <option value="">Selecione…</option>
              {usinas.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
            </select>
          </Campo>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo="Licença (opcional)" id="d-licenca" erro={errors.licencaId?.message}>
            <select id="d-licenca" className={inputCls} disabled={!usinaId || licencasDaUsina.length === 0} aria-invalid={!!errors.licencaId}
              {...register('licencaId', { setValueAs: vazioComoAusente, onChange: () => setValue('condicionanteId', undefined) })}>
              <option value="">{usinaId && licencasDaUsina.length === 0 ? 'Usina sem licenças' : 'Nenhuma'}</option>
              {licencasDaUsina.map((l) => <option key={l.id} value={l.id}>{l.tipo} · {l.numero}</option>)}
            </select>
          </Campo>
          <Campo rotulo="Condicionante (opcional)" id="d-cond" erro={errors.condicionanteId?.message}>
            <select id="d-cond" className={inputCls} disabled={!licencaId || condicionantesDaLicenca.length === 0} aria-invalid={!!errors.condicionanteId}
              {...register('condicionanteId', { setValueAs: vazioComoAusente })}>
              <option value="">{licencaId && condicionantesDaLicenca.length === 0 ? 'Licença sem condicionantes' : 'Nenhuma'}</option>
              {condicionantesDaLicenca.map((c) => <option key={c.id} value={c.id}>{c.codigo} · {c.descricao.slice(0, 60)}</option>)}
            </select>
          </Campo>
        </div>
        <Campo rotulo="Validade do documento (opcional)" id="d-validade" erro={errors.validade?.message} dica="Ex.: data de vencimento de um laudo">
          <input id="d-validade" type="date" className={inputCls} aria-invalid={!!errors.validade} {...register('validade', { setValueAs: vazioComoAusente })} />
        </Campo>
        <Rodape salvando={salvando || conferindo} rotulo="Enviar documento" onFechar={onFechar} />
      </form>
    </Modal>
  );
}

/** Edita só o que a API permite: título, tipo e validade. Arquivo e vínculos não mudam. */
export function EditarDocumentoModal({ documento, onFechar }: { documento: Documento; onFechar: () => void }) {
  const editar = useEditarDocumento();
  const f = useForm<DocumentoEdicao>({
    resolver: zodResolver(documentoEdicaoSchema),
    defaultValues: { titulo: documento.titulo, tipo: documento.tipo, validade: documento.validade ?? null },
  });
  const { register, handleSubmit, formState: { errors, isSubmitting } } = f;
  const salvar = handleSubmit(async (d) => {
    try {
      await editar.mutateAsync({ id: documento.id, dados: { ...d, validade: d.validade || null } });
      onFechar();
    } catch (e) { mostrarErros(e, (campo, mensagem) => f.setError(campo as keyof DocumentoEdicao, { message: mensagem })); }
  });
  const salvando = isSubmitting || editar.isPending;
  return (
    <Modal titulo="Editar documento" onFechar={() => { if (!salvando) onFechar(); }}>
      <form onSubmit={salvar} noValidate className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm">
          <FileText className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden />
          <p className="min-w-0 text-slate-600">
            <span className="block truncate font-medium text-slate-900">{documento.nomeArquivo}</span>
            {ROTULO_FORMATO[documento.mime]} · {formatarTamanho(documento.tamanhoBytes)}. O arquivo não pode ser trocado: para outra versão, envie um novo documento.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-[1fr_11rem]">
          <Campo rotulo="Título" id="de-titulo" erro={errors.titulo?.message}>
            <input id="de-titulo" className={inputCls} aria-invalid={!!errors.titulo} {...register('titulo')} />
          </Campo>
          <Campo rotulo="Tipo" id="de-tipo" erro={errors.tipo?.message}>
            <select id="de-tipo" className={inputCls} {...register('tipo')}>
              {TIPOS_DOCUMENTO.map((t) => <option key={t} value={t}>{ROTULO_TIPO_DOCUMENTO[t]}</option>)}
            </select>
          </Campo>
        </div>
        <Campo rotulo="Validade do documento (opcional)" id="de-validade" erro={errors.validade?.message} dica="Deixe em branco para remover">
          <input id="de-validade" type="date" className={inputCls} aria-invalid={!!errors.validade}
            {...register('validade', { setValueAs: (v: unknown) => (v === '' || v === undefined ? null : v) })} />
        </Campo>
        <Rodape salvando={salvando} rotulo="Salvar alterações" onFechar={onFechar} />
      </form>
    </Modal>
  );
}
