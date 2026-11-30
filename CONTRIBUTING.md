# Como contribuir

## Fluxo de trabalho

A branch `main` é a referência da entrega. Faça alterações em branches separadas e integre por Pull Request após revisão e CI.

1. Atualize sua cópia: `git switch main` e `git pull`
2. Crie uma branch para a tarefa:
   - `feat/filtro-licencas-por-emissor` para algo novo
   - `fix/data-vencimento-errada` para correção
   - `docs/...`, `refactor/...`, `test/...` para o resto
3. Faça commits pequenos com mensagens claras: `fix: corrige contagem de manutenções atrasadas`
4. Antes de enviar, rode **`npm run verificar`** e só continue se tudo passar
5. `git push -u origin nome-da-branch` e abra um **Pull Request** para a `main`
6. Pelo menos **uma pessoa revisa** antes do merge. O GitHub Actions roda os mesmos testes automaticamente

> Sugestão para o responsável pelo repositório: em *Settings → Branches*, proteja a `main` exigindo PR com 1 aprovação e o check **CI** passando.

## Checklist do Pull Request

- [ ] `npm run verificar` passou na minha máquina
- [ ] Mudou regra de negócio? Adicionei ou atualizei um teste em `src/__tests__/`
- [ ] Mudei `schema.ts`? Rodei `npm run db:generate` e conferi o SQL gerado antes de commitar
- [ ] Nenhum segredo no código (`.env` nunca é commitado)
- [ ] Testei a tela no modo claro, no escuro e numa janela estreita (celular)

## Regras do projeto

- **TypeScript estrito, sem `any`.** Se o tipo está difícil, peça ajuda no PR.
- **Toda entrada é validada com Zod** em `src/shared/schemas/`. O mesmo schema vale no navegador e no servidor.
- **Rotas protegidas usam `exigir(req, permissao)` ou as verificações específicas do fluxo.** Preserve autenticação, origem (CSRF) e autorização. Rotas públicas de autenticação têm controles próprios.
- **Mudanças no banco só por migração.** Nunca edite uma migração que já foi aplicada; crie outra.
- Nomes, mensagens e comentários **em português**. Comentários explicam o *porquê*, não o *o quê*.
- Não adicione bibliotecas sem conversar com o time: cada dependência é código a mais para manter e atualizar.

## Mudando o banco de dados

```powershell
# 1. edite src/backend/lib/db/schema.ts
npm run db:generate      # cria src/backend/lib/db/migrations/000X_nome.sql
# 2. LEIA o SQL gerado. Se tiver DROP, pare e converse com o time
# 3. Faça backup e substitua o texto abaixo pelo nome EXATO de DATABASE_URL
$env:CONFIRMO_BACKUP="NOME_EXATO_DO_BANCO"; try { npm run db:migrate } finally { Remove-Item Env:CONFIRMO_BACKUP -ErrorAction SilentlyContinue }
npm test
```

No Prompt de Comando (cmd.exe), após conferir o destino e fazer backup, use `set CONFIRMO_BACKUP=NOME_EXATO_DO_BANCO&& npm run db:migrate` e depois `set CONFIRMO_BACKUP=` mesmo se a migração falhar. Substitua o nome de exemplo antes de executar.

Commite o `.sql` **e** os arquivos de `migrations/meta/` juntos. Execute testes apenas no banco descartável `solaria_test`, distinto do banco de aplicação.

## Ficou com dúvida?

Abra uma *Issue* descrevendo o problema, o que você tentou e a mensagem de erro completa.
