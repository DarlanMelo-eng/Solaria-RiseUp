# Validação da reorganização de camadas

**Base publicada:** `96dc1dad130110be3f255201bfa0089ea50201d9` (v2.0.0). O [CI do commit publicado](https://github.com/DarlanMelo-eng/Solaria-RiseUp/actions/runs/46328984913) está aprovado. Os resultados abaixo são da cópia reorganizada, que ainda não foi implantada.

| Verificação | Resultado |
|---|---|
| Arquivos movidos | 77 |
| Análise sintática TypeScript/JavaScript | 156 arquivos, sem diagnóstico sintático |
| Resolução dos imports internos, imports dinâmicos e mocks | 757 referências locais, mesmos alvos após o mapeamento |
| TypeScript 5.9.3 `--noEmit --incremental false` | Aprovado, código de saída 0 |
| Arquivos em `src/app` | 52 caminhos preservados |
| Arquivos em `src/__tests__` | 33 caminhos preservados (32 suítes e um helper) |
| Migrações SQL e metadados | 10 arquivos, conteúdo idêntico byte a byte |
| package-lock.json | Idêntico ao original |
| npm ci, ESLint, Vitest e next build nesta edição | Não executados: ambiente sem acesso ao registry e sem todas as dependências nativas Linux |
| Publicação | Não efetuada; integração GitHub não permite escrita (403) |

A checagem de tipos usou o compilador 5.9.3 e os arquivos de declaração extraídos das dependências da cópia anteriormente enviada, sem instalar pacotes pela rede. Os resultados não substituem o build, o lint, os testes automatizados e a homologação manual. Não afirmar que os 379 testes passaram nesta reorganização: essa contagem pertence à versão anterior.

## Critério de aceitação antes de integrar

1. `npm ci` em máquina com acesso ao registry.
2. Configure um `.env` local com um PostgreSQL separado da produção e `TEST_DATABASE_URL` apontando para um banco descartável chamado `solaria_test`.
3. Execute `npm run verificar` e confirme que nenhum teste de integração necessário foi pulado.
4. Execute `npm run dev` e teste em navegador os três perfis, autenticação, recuperação, operações e arquivos, em ambiente isolado.
5. Revise PR e CI; só então integre. A versão online continua v2.0.0 até a aprovação. Se um deploy falhar, preserve/restaure o deploy estável na Vercel. Não reaplique migrações por causa da movimentação de pastas.
