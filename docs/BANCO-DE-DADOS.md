# Banco de dados — modelos e referência física

Base documental: schema da entrega integrada em 29/11/2026 (commit `31f6f6a`), agora localizado em `src/backend/lib/db/schema.ts`. PostgreSQL + Drizzle ORM. São 13 tabelas da aplicação, sem contar tabelas internas do PostgreSQL e controle de migrações do Drizzle. Este documento não contém registros reais.

## 1. Modelo conceitual — domínio

```mermaid
flowchart TD
    U[Usina] -->|possui| L[Licenca]
    U -->|recebe| M[Manutencao]
    L -->|estabelece| C[Condicionante]
    C -->|registra| H[Cumprimento]
    U -->|possui| D[Documento]
    L -.->|vinculo opcional| D
    C -.->|vinculo opcional| D
    P[Usuario] -->|envia| D
    P -->|registra ou cancela| H
```

Uma usina concentra as obrigações operacionais e ambientais. Uma licença pertence a uma usina; suas condicionantes podem ter cumprimentos periódicos. Documentos sempre pertencem a uma usina e podem estar vinculados à licença e à condicionante. Usuários registram ações conforme suas permissões.

## 2. Modelo lógico — entidades e chaves

```mermaid
erDiagram
    USINAS ||--o{ LICENCAS : possui
    USINAS ||--o{ MANUTENCOES : recebe
    LICENCAS ||--o{ CONDICIONANTES : estabelece
    CONDICIONANTES ||--o{ CONDICIONANTE_CUMPRIMENTOS : historico
    USINAS ||--o{ DOCUMENTOS : possui
    LICENCAS o|--o{ DOCUMENTOS : vinculo
    CONDICIONANTES o|--o{ DOCUMENTOS : vinculo
    USUARIOS ||--o{ DOCUMENTOS : envia
    USUARIOS ||--o{ CONDICIONANTE_CUMPRIMENTOS : registra
    USUARIOS o|--o{ CONDICIONANTE_CUMPRIMENTOS : cancela
    DOCUMENTOS ||--|| DOCUMENTOS_CONTEUDO : armazena
    USUARIOS ||--o{ RESET_TOKENS : recuperacao
    USUARIOS ||--o| PREFERENCIAS_USUARIO : configura
    USUARIOS ||--o| FOTOS_PERFIL : personaliza
    ATIVIDADES {
        uuid id PK
    }
    TENTATIVAS_LOGIN {
        varchar chave PK
    }
```

`atividades` e `tentativas_login` não têm FK para usuários no schema: a primeira registra o nome do autor como texto, a segunda possui chave textual. A cardinalidade obrigatória entre documento e conteúdo representa a regra de integridade da migração `0003` (transação com verificação de conteúdo).

| Tabela | PK | FK (destino) |
|---|---|---|
| `usuarios` | `id` | — |
| `reset_tokens` | `id` | `usuario_id` → usuários |
| `usinas` | `id` | — |
| `licencas` | `id` | `usina_id` → usinas |
| `manutencoes` | `id` | `usina_id` → usinas |
| `atividades` | `id` | — |
| `tentativas_login` | `chave` | — |
| `condicionantes` | `id` | `licenca_id` → licenças |
| `condicionante_cumprimentos` | `id` | `condicionante_id` → condicionantes; `registrado_por`, `cancelado_por` → usuários (cancelamento opcional) |
| `preferencias_usuario` | `usuario_id` | `usuario_id` → usuários |
| `documentos` | `id` | `usina_id` → usinas; `licenca_id` → licenças (opcional); `condicionante_id` → condicionantes (opcional); `enviado_por` → usuários |
| `documentos_conteudo` | `documento_id` | `documento_id` → documentos |
| `fotos_perfil` | `usuario_id` | `usuario_id` → usuários |

## 3. Referência física resumida

| Tabela | Principais colunas e tipos PostgreSQL |
|---|---|
| `usuarios` | `id uuid`, `email varchar(254)`, `nome varchar(120)`, `papel papel_usuario`, `senha_hash text`, `ativo boolean`, `versao_token integer`, datas `timestamptz` |
| `reset_tokens` | `id uuid`, `usuario_id uuid`, `token_hash varchar(64)`, `expira_em`, `usado_em`, `criado_em` (`timestamptz`), `ip varchar(64)` |
| `usinas` | `id uuid`, `nome varchar(80)`, `localizacao varchar(180)`, `capacidade_kwp double precision`, `status status_usina` |
| `licencas` | `id uuid`, `usina_id uuid`, `tipo varchar(80)`, `emissor varchar(80)`, `numero varchar(40)`, `data_validade date`, `observacao varchar(300)` |
| `manutencoes` | `id uuid`, `usina_id uuid`, `titulo varchar(100)`, `responsavel varchar(80)`, `prazo date`, `prioridade prioridade_manutencao`, `status status_manutencao`, `concluida_em date` |
| `atividades` | `id uuid`, `em timestamptz`, `usuario varchar(120)`, `descricao text` |
| `tentativas_login` | `chave varchar(320)`, `contagem integer`, `bloqueado_ate timestamptz`, `atualizado_em timestamptz` |
| `condicionantes` | `id uuid`, `licenca_id uuid`, `codigo varchar(20)`, `descricao varchar(500)`, `categoria categoria_condicionante`, `responsavel varchar(80)`, `periodicidade periodicidade_condicionante`, datas de prazo `date`, `calendario`/`ciclo integer`, `status status_condicionante`, demais campos de observação e auditoria |
| `condicionante_cumprimentos` | `id uuid`, `condicionante_id uuid`, `calendario`/`ciclo integer`, `prazo_referencia`/`cumprida_em date`, `registrado_por`/`cancelado_por uuid`, observação e campos de cancelamento/auditoria |
| `preferencias_usuario` | `usuario_id uuid`, `tema`, `menu_modo`, `avatar_cor varchar(12)`, `menu_fixado boolean`, `atualizado_em timestamptz` |
| `documentos` | IDs e vínculos `uuid`, `titulo varchar(120)`, `tipo tipo_documento`, `nome_arquivo varchar(200)`, `mime varchar(30)`, `tamanho_bytes integer`, `sha256 char(64)`, `validade date`, datas `timestamptz` |
| `documentos_conteudo` | `documento_id uuid`, `dados bytea` |
| `fotos_perfil` | `usuario_id uuid`, `mime varchar(12)`, `largura`/`altura integer`, `sha256 char(64)`, `dados bytea`, `atualizado_em timestamptz` |

### Integridade e armazenamento

- Chaves estrangeiras protegem referências; `RESTRICT` impede exclusões incompatíveis com registros dependentes. O conteúdo do documento, preferências, tokens e foto utilizam cascata nas relações indicadas no schema.
- Restrições `CHECK`, índices únicos e enums representam regras de integridade. O histórico de cumprimento usa índice único parcial para impedir dois cumprimentos não cancelados do mesmo período.
- O documento possui até 8 MiB; a foto até 300 KiB. Metadados e conteúdo são separados, e a migração de documentos valida coerência de vínculos e conteúdo por triggers.
- Hashes de senhas, tokens e arquivos têm finalidades distintas. Não publique os valores reais.

### Fonte física executável

O modelo físico completo (DDL, nulabilidade, defaults, índices, checks e triggers) está no [schema TypeScript](../src/backend/lib/db/schema.ts) e nas [migrações SQL](../src/backend/lib/db/migrations/). O quadro é uma referência resumida, não um substituto da DDL. A migração `0004_foto_perfil.sql` acrescenta a tabela de fotos. Para criar uma instância, siga o README e aplique as migrações na ordem registrada pelo Drizzle, nunca execute SQL de reversão no banco de entrega.
