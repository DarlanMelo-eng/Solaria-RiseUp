# Arquitetura do Solaria Management

A aplicação Next.js 16 utiliza React 19 e TypeScript, com App Router. Interface e API REST fazem parte do mesmo projeto. O PostgreSQL é acessado pelo Drizzle ORM; as validações são compartilhadas por meio de Zod.

## Caminho de uma requisição

```mermaid
flowchart LR
    A[Navegador] --> B[proxy.ts]
    B --> C[App Router]
    C --> D[Paginas e layouts]
    C --> E[Rotas da API REST]
    E --> F[Autorizacao e validacao]
    D --> G[Consultas do servidor]
    F --> G
    G --> H[Drizzle ORM]
    H --> I[(PostgreSQL)]
```

- `src/proxy.ts`: valida a autoridade configurada em `APP_URL`, trata a sessão e aplica a política CSP. Não substitui as verificações de autorização do servidor.
- `src/app/(app)/layout.tsx`: confere a sessão no banco, busca perfil, dados operacionais e metadados de documentos, hidrata o cache do navegador e inicializa a data de referência.
- `src/app/api/`: rotas REST; rotas protegidas verificam sessão, permissão e origem conforme a operação. Os fluxos públicos de autenticação têm controles próprios.
- `src/shared/schemas/`: validação de entradas; `src/backend/lib/`: consultas, regras de sessão, autenticação, armazenamento e tratamento de erros; `src/backend/lib/db/`: conexão, schema e migrações.

## Autenticação e segurança

As senhas são armazenadas como hashes Argon2id. A sessão utiliza cookie assinado com HMAC; a versão do token é conferida no banco para permitir revogação. Alterar senha invalida sessões antigas. O servidor confere o perfil e as permissões antes de executar operações protegidas. A recuperação de senha usa token temporário, cujo hash fica no banco; o envio real exige SMTP configurado. A proteção CSRF verifica origem e a CSP limita scripts. O segredo de sessão e as credenciais vêm do ambiente, nunca de arquivos versionados.

O mapa de permissões está em `src/shared/lib/permissoes.ts`: administrador possui permissões de escrita, exclusão, exclusão de usina e gestão de usuários; gestor possui escrita e exclusão de registros operacionais; consulta não possui permissões de mutação operacional. Regras específicas das rotas também se aplicam. Esconder botões não substitui autorização no servidor.

## Interface, consultas e cache

A interface utiliza Tailwind CSS, componentes reutilizáveis, formulários React Hook Form e Zod. O TanStack Query mantém cache de sessão, perfil, dados e documentos. A hidratação inicial evita requisições desnecessárias na abertura; as mutações atualizam ou invalidam caches conforme o contrato. Os alertas são calculados a partir das fontes operacionais e dos documentos, com data de referência compartilhada.

Documentos têm metadados e bytes em tabelas distintas; listagens não carregam o arquivo binário. Fotos de perfil também têm tabela própria. A leitura inicial do catálogo de metadados ainda não é paginada no servidor e pode crescer com o volume de registros.

## Banco de dados

O schema `src/backend/lib/db/schema.ts` descreve as 13 tabelas da aplicação. As cinco migrações SQL (`0000`–`0004`) preservam a evolução da estrutura. As restrições, índices e triggers complementam a validação da aplicação. Nunca edite migrações já aplicadas; use uma migração nova. O [modelo de dados](BANCO-DE-DADOS.md) relaciona as tabelas e indica as fontes físicas oficiais.

## Testes e integração contínua

Vitest cobre lógica e integração com PostgreSQL. As suítes de integração exigem `TEST_DATABASE_URL` apontando para o banco descartável `solaria_test`; não use o banco principal. Sem URL de testes, as suítes que precisam de banco podem ser puladas. O CI executa instalação, lint, checagem de tipos, testes e build. A [baseline verificada](ESTADO-DO-PROJETO.md) é de 379 testes aprovados em 32 arquivos.

A aplicação não foi certificada para produção: validação manual, capacidade do banco, SMTP, HTTPS e operação de infraestrutura são etapas adicionais.
