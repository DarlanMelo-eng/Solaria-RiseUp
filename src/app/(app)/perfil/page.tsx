'use client';
import { useState, type FormEvent } from 'react';
import { Check, MonitorSmartphone, Moon, Palette, PanelLeft, ShieldCheck, Sun, UserRound } from 'lucide-react';
import { COR_AVATAR } from '@/shared/lib/avatar';
import { Button, Card, ErroCarga, inputCls, PageHeader, Skeleton } from '@/frontend/components/ui';
import { useAtualizarPerfil, usePerfil } from '@/frontend/hooks/useApi';
import { ROTULO_PAPEL } from '@/shared/lib/permissoes';
import type { CorAvatar, MenuModo, Perfil, Tema } from '@/shared/schemas/perfil';
import { AlterarSenha } from '@/frontend/components/alterar-senha';
import { SecaoFotoPerfil } from '@/frontend/components/foto-perfil';

const CORES: { valor: CorAvatar; titulo: string }[] = [
  { valor: 'ambar', titulo: 'Âmbar' }, { valor: 'azul', titulo: 'Azul' },
  { valor: 'verde', titulo: 'Verde' }, { valor: 'violeta', titulo: 'Violeta' },
  { valor: 'rosa', titulo: 'Rosa' },
];

export default function MeuPerfil() {
  const { data: perfil, isPending, isError, refetch } = usePerfil();
  if (isPending) return <div className="space-y-4"><Skeleton className="h-12 w-64" /><Skeleton className="h-64" /><Skeleton className="h-64" /></div>;
  if (isError || !perfil) return <ErroCarga onTentar={() => void refetch()} />;
  // O formulário nasce com os valores do perfil já carregado (sem useEffect copiando estado).
  return <FormularioPerfil perfil={perfil} />;
}

function FormularioPerfil({ perfil }: { perfil: Perfil }) {
  const atualizar = useAtualizarPerfil();
  const [nome, setNome] = useState(perfil.nome);
  const [tema, setTema] = useState<Tema>(perfil.tema);
  const [menuModo, setMenuModo] = useState<MenuModo>(perfil.menuModo);
  const [menuFixado, setMenuFixado] = useState(perfil.menuFixado);
  const [avatarCor, setAvatarCor] = useState<CorAvatar>(perfil.avatarCor);
  const [erroNome, setErroNome] = useState('');

  const salvar = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const nomeFinal = nome.trim();
    if (nomeFinal.length < 2 || nomeFinal.length > 120) {
      setErroNome('O nome deve ter entre 2 e 120 caracteres.');
      return;
    }
    setErroNome('');
    atualizar.mutate({ nome: nomeFinal, tema, menuModo, menuFixado, avatarCor });
  };

  return (
    <>
      <PageHeader titulo="Meu perfil" descricao="Seus dados, preferências e segurança. Tudo acompanha a sua conta em qualquer dispositivo." />
      <div className="mx-auto max-w-5xl space-y-8 pb-8">
        <form onSubmit={salvar} className="space-y-8">
          <Card>
            <div className="grid gap-8 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <section aria-labelledby="titulo-foto" className="space-y-4">
                <div><h2 id="titulo-foto" className="font-bold text-slate-900">Foto de perfil</h2><p className="text-sm text-slate-500">Aparece no topo das páginas. É salva assim que você confirma o ajuste.</p></div>
                <SecaoFotoPerfil nome={nome.trim() || perfil.nome} cor={avatarCor} foto={perfil.foto} />
              </section>
              <section aria-labelledby="titulo-dados" className="space-y-4 lg:border-l lg:border-slate-100 lg:pl-8">
                <div className="flex items-center gap-2"><UserRound className="size-5 text-amber-600" aria-hidden /><h2 id="titulo-dados" className="font-bold text-slate-900">Seus dados</h2></div>
                <div><label htmlFor="nome" className="mb-1 block text-sm font-semibold text-slate-700">Nome de exibição</label>
                  <input id="nome" className={inputCls} value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} aria-invalid={!!erroNome} aria-describedby={erroNome ? 'erro-nome' : undefined} />
                  {erroNome && <p id="erro-nome" role="alert" className="mt-1 text-xs text-red-600">{erroNome}</p>}
                </div>
                <dl className="grid gap-3 text-sm sm:grid-cols-2">
                  <div className="rounded-xl bg-slate-50 px-3 py-2.5"><dt className="text-xs text-slate-500">E-mail de acesso</dt><dd className="truncate font-medium text-slate-800" title={perfil.email}>{perfil.email}</dd></div>
                  <div className="rounded-xl bg-slate-50 px-3 py-2.5"><dt className="text-xs text-slate-500">Permissão</dt><dd className="flex items-center gap-1.5 font-medium text-slate-800"><ShieldCheck className="size-4 text-teal-600" aria-hidden />{ROTULO_PAPEL[perfil.papel]}</dd></div>
                </dl>
                <fieldset><legend className="text-sm font-semibold text-slate-700">Cor do avatar <span className="font-normal text-slate-500">(usada quando não há foto)</span></legend>
                  <div className="mt-2 flex flex-wrap gap-3">{CORES.map((cor) => <button type="button" key={cor.valor} onClick={() => setAvatarCor(cor.valor)} aria-label={`Avatar ${cor.titulo}`} aria-pressed={avatarCor === cor.valor} className={`flex size-9 items-center justify-center rounded-full ring-offset-2 transition ${COR_AVATAR[cor.valor]} ${avatarCor === cor.valor ? 'ring-2 ring-amber-500' : 'opacity-70 hover:scale-105 hover:opacity-100'}`}>
                    {avatarCor === cor.valor && <Check className="size-4" />}
                  </button>)}</div>
                </fieldset>
              </section>
            </div>
          </Card>

          <section aria-labelledby="titulo-preferencias" className="space-y-4">
            <h2 id="titulo-preferencias" className="text-xs font-bold uppercase tracking-wider text-slate-500">Preferências</h2>
            <div className="grid gap-5 lg:grid-cols-2">
              <Card className="p-5 sm:p-6">
                <div className="mb-4 flex items-center gap-3"><Palette className="size-5 text-amber-600" aria-hidden /><div><h3 className="font-bold text-slate-900">Aparência</h3><p className="text-sm text-slate-500">Escolha a iluminação mais confortável.</p></div></div>
                <div role="group" aria-label="Tema do sistema" className="grid grid-cols-3 gap-2">
                  {([['claro', Sun, 'Claro'], ['escuro', Moon, 'Escuro'], ['sistema', MonitorSmartphone, 'Automático']] as const).map(([valor, Icone, rotulo]) =>
                    <button key={valor} type="button" aria-pressed={tema === valor} onClick={() => setTema(valor)} className={`flex flex-col items-center gap-1.5 rounded-xl border-2 px-2 py-3 text-sm font-medium transition ${tema === valor ? 'border-amber-500 bg-amber-50 text-slate-900' : 'border-slate-200 text-slate-700 hover:border-amber-300'}`}>
                      <Icone className="size-5" aria-hidden />{rotulo}
                    </button>)}
                </div>
                <p className="mt-3 text-xs text-slate-500">Automático segue a aparência do seu computador ou celular.</p>
              </Card>
              <Card className="p-5 sm:p-6">
                <div className="mb-4 flex items-center gap-3"><PanelLeft className="size-5 text-amber-600" aria-hidden /><div><h3 className="font-bold text-slate-900">Barra lateral</h3><p className="text-sm text-slate-500">Mais espaço para tabelas ou mais atalhos visíveis.</p></div></div>
                <div role="group" aria-label="Modo da barra lateral" className="grid grid-cols-2 gap-2">
                  {([['expandido', 'Ícones e nomes'], ['recolhido', 'Só ícones']] as const).map(([valor, rotulo]) =>
                    <button key={valor} type="button" aria-pressed={menuModo === valor} onClick={() => setMenuModo(valor)} className={`flex items-center justify-between rounded-xl border-2 px-3 py-3 text-left text-sm font-medium transition ${menuModo === valor ? 'border-amber-500 bg-amber-50 text-slate-900' : 'border-slate-200 text-slate-700 hover:border-amber-300'}`}>{rotulo}{menuModo === valor && <Check className="size-4" aria-hidden />}</button>)}
                </div>
                <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl bg-slate-50 p-3">
                  <input type="checkbox" className="mt-1 accent-amber-500" checked={menuFixado} onChange={(e) => setMenuFixado(e.target.checked)} />
                  <span><span className="block text-sm font-semibold text-slate-800">Manter a barra fixada no computador</span><span className="block text-xs text-slate-500">Desmarque para escondê-la e abrir pelo menu ☰ quando precisar.</span></span>
                </label>
              </Card>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-end gap-3">
            <p className="text-xs text-slate-500">Nome, cor e preferências são salvos juntos.</p>
            <Button type="submit" variante="primario" carregando={atualizar.isPending}>Salvar alterações</Button>
          </div>
        </form>

        <section aria-labelledby="titulo-seguranca" className="space-y-4">
          <h2 id="titulo-seguranca" className="text-xs font-bold uppercase tracking-wider text-slate-500">Segurança</h2>
          <AlterarSenha />
        </section>
      </div>
    </>
  );
}
