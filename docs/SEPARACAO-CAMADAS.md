# Separação de frontend e backend

## Decisão arquitetural

A aplicação continua como monólito modular Next.js App Router. A separação é física no código, não em servidores, domínios ou repositórios independentes. Isso preserva rotas, cookies de sessão, política CSP, autorização, origem das requisições, cache, implantação e banco. Não é uma migração para microserviços nem uma SPA separada.

| Camada | Local | Responsabilidade |
|---|---|---|
| Frontend | `src/frontend/components`, `src/frontend/hooks` | Interface React, formulários, tabela, modais, TanStack Query, chamadas HTTP e estados de tela |
| Páginas | `src/app` (exceto route.ts e api) | Entradas do App Router, layouts, renderização de servidor/cliente |
| Backend HTTP | `src/app/api`, `src/app/sessao-expirada/route.ts`, `src/proxy.ts` | Rotas, proteção das requisições, respostas HTTP |
| Backend | `src/backend/lib` | Autenticação, sessão, autorização no servidor, acesso a dados, e-mail, armazenamento, recuperação de senha |
| Banco | `src/backend/lib/db` | Schema Drizzle, consultas, cinco migrações SQL e seeds |
| Compartilhado | `src/shared` | Contratos TypeScript, validação Zod, regras puras, permissões, utilitários |
| Testes | `src/__tests__` | Mesma suíte da versão base, com caminhos ajustados |

## Fluxo

```mermaid
flowchart TD
  U[Usuário] --> P[Proxy e App Router]
  P --> F[Frontend React]
  F --> A[API REST - mesma origem]
  A --> B[Serviços backend e autorização]
  B --> D[(Neon PostgreSQL)]
  B --> E[Brevo SMTP]
  F -. contratos .-> S[Shared]
  B -. contratos .-> S
```

Páginas e layouts podem executar código no servidor; não confundir `app` com código exclusivamente cliente. O frontend usa a API na mesma origem, e o backend valida de novo as permissões: ocultar um botão não é autorização. Os módulos compartilhados não devem carregar credenciais nem dependências de banco, SMTP ou Argon2. Não importar serviços de backend em componentes com `use client`.

## O que mudou

- Diretórios `components` e `hooks` movidos integralmente para `frontend`.
- `lib/db` e serviços de servidor movidos para `backend/lib`.
- `schemas`, `types`, `utils` e helpers puros `avatar`, `cx`, `mesclar-lista`, `permissoes` movidos para `shared`.
- Mantidos `src/app`, `src/proxy.ts`, configuração do App Router e todos os contratos HTTP.
- Atualizados imports, caminhos do Drizzle e dos seeds e referências de arquivos nos testes. O SQL e os snapshots das migrações não foram modificados.
- Nenhuma mudança de schema de produção; não execute migrações ou seed apenas por esta reorganização.

## Validação necessária antes de publicar

No Windows, com Node 22 e banco de testes local descartável `solaria_test`: `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`. Para o ensaio, use uma base isolada e faça login nos três perfis, CRUD, upload/download, alertas, alteração de tema e recuperação de senha. Nunca use o Neon de produção nos testes. Abra PR, aguarde CI e revise antes do merge. Em caso de falha, mantenha o deploy v2.0.0.

A checagem estática e o TypeScript 5.9.3 passaram nesta edição; o build, lint e Vitest ainda precisam ser executados no ambiente completo. Veja [validação](VALIDACAO-REORGANIZACAO.md). A matriz completa de mudanças consta de `docs/MAPA-DE-ARQUIVOS.md`. O histórico em `docs/LOTE19.md` descreve a estrutura anterior.
