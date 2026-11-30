# Solaria Management

Plataforma web para gestão de usinas solares, conformidade ambiental e acompanhamento operacional. Centraliza usinas, licenças, condicionantes, documentos, manutenções e alertas, com controle de acesso por perfil.

Projeto acadêmico da **Residência Tecnológica Motiron Technologies — Squad 2**.

*Energia que transforma. Gestão que simplifica.*

[![CI](https://github.com/DarlanMelo-eng/Solaria-RiseUp/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/DarlanMelo-eng/Solaria-RiseUp/actions/workflows/ci.yml)

**Baseline verificada em 29/11/2026:** 379 testes aprovados em 32 arquivos, ESLint, TypeScript e build aprovados no GitHub Actions ([execução oficial](https://github.com/DarlanMelo-eng/Solaria-RiseUp/actions/runs/46324253148)). Esta evidência se refere ao commit `81e415a`, não a alterações futuras.

## Funcionalidades

- Gestão de usinas, licenças e condicionantes ambientais, incluindo histórico de cumprimentos.
- Cadastro de manutenções, documentos e acompanhamento de prazos.
- Dashboard e central de alertas, com filtros e estados de carregamento e erro.
- Autenticação, convites, recuperação de senha e permissões por perfil.
- Preferências de tema e navegação, foto de perfil e interface responsiva.

**Stack:** Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · PostgreSQL + Drizzle ORM · TanStack Query · React Hook Form + Zod · Argon2id · Vitest

---

## Rodando na sua máquina (Windows, macOS ou Linux)

Você precisa de **Node.js 22+**, **Git** e **PostgreSQL**. O jeito mais fácil de ter o PostgreSQL é o **Docker Desktop**; se preferir, instale o PostgreSQL 16+ direto.

```bat
git clone https://github.com/DarlanMelo-eng/Solaria-RiseUp.git
cd Solaria-RiseUp
npm ci
copy .env.example .env
```

No macOS/Linux, use `cp .env.example .env` no lugar de `copy`. Em uma instalação existente, preserve seu `.env` e o banco já configurado.

Abra o `.env` e preencha:

| Variável | O que colocar |
|---|---|
| `SESSION_SECRET` | Rode `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` e cole o resultado |
| `POSTGRES_PASSWORD` | Uma senha qualquer para o banco local |
| `DATABASE_URL` | Troque `SENHA_AQUI` pela mesma senha acima |
| `TEST_DATABASE_URL` | Mesma senha, banco `solaria_test` |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_NOME`, `SEED_ADMIN_SENHA` | A primeira conta de administrador (senha com 10+ caracteres) |

Depois, suba o PostgreSQL (escolha **uma** das opções):

- **Com Docker:** `docker compose up -d` (cria o usuário `solaria` e os bancos `solaria` e `solaria_test`).
- **PostgreSQL instalado no Windows (sem Docker):** no PowerShell, com a senha do usuário `postgres` definida na instalação e a mesma senha do `.env` no lugar de `SENHA_AQUI` (neste exemplo, use senha forte composta somente de letras e números):

  ```powershell
  # Se "psql" não for reconhecido, use o caminho completo, ex.: & "C:\Program Files\PostgreSQL\16\bin\psql.exe"
  psql -U postgres -c "CREATE ROLE solaria LOGIN PASSWORD 'SENHA_AQUI'"
  psql -U postgres -c "CREATE DATABASE solaria OWNER solaria"
  psql -U postgres -c "CREATE DATABASE solaria_test OWNER solaria"
  ```

Em seguida, crie as tabelas, o admin e abra o sistema. **Por segurança, `db:migrate` só altera um banco que não seja o de testes se você confirmar o nome dele** (faça backup antes, quando já houver dados). Os comandos abaixo usam `solaria` apenas como exemplo: substitua pelo nome exato do banco indicado em `DATABASE_URL`, como `solaria_final`, quando for o caso:

```powershell
# PowerShell (Windows)
$env:CONFIRMO_BACKUP="solaria"; try { npm run db:migrate } finally { Remove-Item Env:CONFIRMO_BACKUP }
```

```bat
:: Prompt de Comando (cmd.exe)
set CONFIRMO_BACKUP=solaria&& npm run db:migrate
set CONFIRMO_BACKUP=
```

```bash
# macOS/Linux
CONFIRMO_BACKUP=solaria npm run db:migrate
```

```powershell
npm run db:seed          # cria o admin e dados de exemplo (pode rodar de novo, não apaga nada)
npm run dev              # abre em http://localhost:3000
```

### Dados de demonstração (opcional)

Para a apresentação acadêmica, após migrar o banco local `solaria_final` e criar o administrador com o seed original, faça backup e execute:

```powershell
npx --no-install tsx src/backend/lib/db/seed-demonstracao.ts --confirmar=solaria_final
```

O carregador exige uma `DATABASE_URL` local explícita, sem parâmetros na URL, e nunca roda em produção. Cria dados fictícios e contas de demonstração sem apagar registros; guarde as senhas aleatórias exibidas no terminal em local privado. Use `TEST_DATABASE_URL` exclusivamente com um banco descartável chamado `solaria_test`, em uma URL PostgreSQL explícita sem parâmetros adicionais. O banco da aplicação deve ter outro nome.

As migrações vão de `0000` a `0004` (a `0004` só acrescenta a tabela da foto de perfil). Num banco que já tinha as anteriores, `db:migrate` aplica apenas as que faltam.

> Se a senha tiver caracteres como `@`, `#` ou `/`, eles precisam ser codificados na `DATABASE_URL` (ex.: `@` vira `%40`). Para evitar dor de cabeça, use só letras e números na senha local.

> `FUSO_HORARIO` (padrão `America/Recife`) define o "hoje" do negócio no servidor: datas de conclusão e de cumprimento e a primeira renderização das telas. No Brasil, `America/Recife` e `America/Sao_Paulo` dão o mesmo dia.

**A primeira visita a cada página no `npm run dev` demora mais.** É o Next.js compilando aquela página na hora; depois fica rápido. No Windows, prefira uma pasta local fora de diretórios sincronizados, se possível. Não desative proteções de segurança para melhorar o desempenho. **Antes de uma apresentação com `npm run dev`, abra uma vez cada página** (pública, login, dashboard, usinas, licenças, manutenções, condicionantes, documentos, alertas, usuários e perfil) para que nenhuma seja compilada na frente do público.

> Para parar o `npm run dev`, use **Ctrl+C** (não feche a janela à força): assim o cache de compilação é salvo e a próxima abertura é rápida.

---

## Comandos

| Comando | Para que serve |
|---|---|
| `npm run dev` | Servidor de desenvolvimento |
| `npm run verificar` | **Roda tudo antes de abrir um PR:** lint, tipos, testes e build |
| `npm test` | Testes (unitários + integração com PostgreSQL, se `TEST_DATABASE_URL` existir) |
| `npm run lint` / `npm run typecheck` | Estilo do código / erros de tipo |
| `npm run build` e `npm start` | Versão de produção (o `start` exige as variáveis de produção) |
| `npm run db:migrate` | Aplica as migrações pendentes |
| `npm run db:generate` | Gera uma nova migração depois de mudar `src/backend/lib/db/schema.ts` |
| `npm run db:seed` | Admin + dados de exemplo |

---

## Estrutura de pastas

Esta edição reorganiza os módulos por camada sem criar dois serviços independentes. A versão online permanece a v2.0.0 até a revisão e homologação desta proposta. Veja [separação das camadas](docs/SEPARACAO-CAMADAS.md).

```
src/
├── app/                  Rotas Next.js: páginas, layouts e API REST
│   ├── (app)/            Área autenticada
│   ├── api/              Entradas HTTP do backend
│   ├── login/, esqueci-senha/, redefinir-senha/
│   └── page.tsx          Página pública
├── frontend/
│   ├── components/       Componentes React e interface
│   └── hooks/            Comunicação com API, cache e estado
├── backend/lib/          Serviços de servidor, autorização, e-mail, sessão
│   └── db/               Drizzle, schema, migrações, consultas e seeds
├── shared/               Tipos, schemas, utilitários e regras compartilháveis
├── proxy.ts              Entrada de proteção das requisições
└── __tests__/            Testes automatizados
```

## Documentação técnica

| Documento | Conteúdo |
|---|---|
| [Mapa de rotas HTTP](docs/ROTAS-API.md) | Endpoints e arquivos de implementação |
| [Validação da reorganização](docs/VALIDACAO-REORGANIZACAO.md) | Evidências e testes ainda necessários |
| [Separação das camadas](docs/SEPARACAO-CAMADAS.md) | Mapa dos arquivos, responsabilidades e validação da reorganização |
| [Implantação em nuvem](docs/IMPLANTACAO-NUVEM.md) | Guia de reprodução, configuração e segurança |
| [Arquitetura](docs/ARQUITETURA.md) | Requisições, autenticação, cache e segurança |
| [Banco de dados](docs/BANCO-DE-DADOS.md) | Visão conceitual, modelo lógico e referência física resumida das 13 tabelas |
| [Estado do projeto](docs/ESTADO-DO-PROJETO.md) | Evidências do CI e limites da entrega acadêmica |
| [Próximas melhorias](docs/PROXIMAS-MELHORIAS.md) | Evolução e homologação |
| [Histórico de versões](CHANGELOG.md) | Entrega e correções |

---

## Perfis de acesso

| Perfil | Pode |
|---|---|
| **Administrador** | Tudo, inclusive convidar usuários e mudar permissões |
| **Gestor** | Escrever e excluir registros operacionais conforme as regras de negócio; não excluir usinas nem administrar usuários |
| **Consulta** | Apenas visualizar |

---

## Produção

O `npm start` se recusa a subir sem: `SESSION_SECRET`, `DATABASE_URL` com `DATABASE_SSL=true`, `APP_URL` com `https://`, `SMTP_HOST` e `SMTP_FROM`. Isso é proposital: impede publicar o sistema inseguro por engano.

- Rode `npm run db:migrate` antes de cada deploy. **Faça backup do banco antes.**
- Nunca rode `db:seed` automaticamente em produção.
- `TRUST_PROXY=true` só se o servidor estiver atrás de um proxy que reescreve o `X-Forwarded-For`.

---

## Contribuindo

Veja [`CONTRIBUTING.md`](CONTRIBUTING.md): fluxo com branches, Pull Requests e o que conferir antes de pedir revisão.


### Homologação e histórico técnico

Consulte [docs/LOTE19.md](docs/LOTE19.md) para o registro histórico de desenvolvimento e os procedimentos de homologação. A versão acadêmica não equivale à certificação de prontidão para produção.
