# Implantação em nuvem — guia de reprodução

## Ambiente publicado (30/11/2026)

- GitHub: https://github.com/DarlanMelo-eng/Solaria-RiseUp — branch main, release v2.0.0, commit `96dc1dad130110be3f255201bfa0089ea50201d9`.
- CI: https://github.com/DarlanMelo-eng/Solaria-RiseUp/actions/runs/46328984913 — aprovado no commit publicado. A evidência anterior de 379 testes em 32 arquivos permanece histórica; não equivale ao resultado desta reorganização.
- Vercel: https://solaria-management-eight.vercel.app — projeto `solaria-management`, Next.js, Node 22.x. Deploy de produção confirmado READY. O vínculo automático Git–Vercel ainda precisa ser confirmado; o deploy explícito a partir do commit foi bem-sucedido.
- Neon: projeto Solaria, branch production, banco `neondb`, PostgreSQL, região São Paulo. Migrações 0000–0004 aplicadas; usuário da aplicação dedicado, sem usar o proprietário no deploy.
- Brevo: relay SMTP, remetente verificado no serviço, recuperação de senha confirmada pelo responsável pela apresentação.

## Variáveis de produção (Vercel > Settings > Environment Variables)

| Variável | Valor ou origem |
|---|---|
| DATABASE_URL | URL privada do usuário da aplicação no Neon; TLS verify-full |
| DATABASE_SSL | true |
| SESSION_SECRET | Segredo aleatório privado de 32 bytes em base64 ou hexadecimal |
| APP_URL | https://solaria-management-eight.vercel.app |
| FUSO_HORARIO | America/Recife |
| SIMULAR_LATENCIA_MS | 0 |
| SMTP_HOST | smtp-relay.brevo.com |
| SMTP_PORT | 587 |
| SMTP_SECURE | false (STARTTLS) |
| SMTP_USER | Login SMTP fornecido pelo Brevo (privado) |
| SMTP_PASSWORD | Chave SMTP do Brevo (privada) |
| SMTP_FROM | Endereço verificado no Brevo |

Não publique valores secretos, senhas de usuários, URLs de conexão com credenciais, arquivos .env reais ou backups. O `.env.example` é o modelo local, não contém segredos. Para reproduzir em outra conta, gere seus próprios valores. `TRUST_PROXY` não foi configurado em produção; somente altere após verificar a política de encaminhamento de IPs. A configuração de região de funções não foi confirmada.

## Como a infraestrutura foi montada

1. Versionamento: integrar código revisado na main, rodar CI e publicar a release.
2. Banco: criar projeto PostgreSQL Neon, preparar backup e restauração, aplicar/validar migrações e integridade. Criar usuário dedicado com permissões DML necessárias. Manter backup privado e testar restauração em banco separado.
3. Hospedagem: criar projeto Next.js na Vercel, configurar Node e variáveis acima em Production. Associar GitHub e confirmar o commit. Não executar seeds automaticamente durante build ou deploy.
4. E-mail: cadastrar remetente no Brevo, verificar endereço, gerar chave SMTP e configurar login/senha. O destinatário não precisa de cadastro no Brevo. Solicitar recuperação com endereço real e conferir caixa de entrada e spam.
5. Homologação: verificar domínio HTTPS, status READY, logs, login e permissões, operações CRUD, documentos, alertas e recuperação de senha. Os demais fluxos autenticados ainda exigem teste manual completo.

## Segurança e operação

## Criação do primeiro administrador em um banco novo

Este procedimento é necessário somente em instalações novas, sem usuários cadastrados. Não se aplica ao ambiente de produção atual, que já possui um administrador ativo.

O comando `npm run db:seed` cria a conta administrativa e também registros demonstrativos. Portanto, não deve ser executado diretamente no banco de produção.
## Criação do primeiro administrador em um banco novo

Procedimento exclusivo para instalações novas, com banco de destino vazio e migrações aplicadas. Não executar no ambiente atual, que já possui um administrador.

O comando `npm run db:seed` também cria dados demonstrativos. Sua execução deve ocorrer exclusivamente em um banco local temporário.

### Procedimento seguro

1. Criar um banco PostgreSQL local temporário chamado `solaria_bootstrap`, separado dos bancos de produção e de testes.
2. Utilizar uma cópia isolada do projeto, sem arquivos de ambiente de produção nem variáveis previamente exportadas. Configurar `DATABASE_URL` para `localhost:5432/solaria_bootstrap` e preencher `SEED_ADMIN_EMAIL`, `SEED_ADMIN_NOME` e `SEED_ADMIN_SENHA`. Utilizar senha forte e escapar cada caractere `$` como `\$` no `.env`, evitando a expansão de variáveis pelo Next.js.
3. Antes das migrações e do seed, confirmar o host e o nome do banco efetivamente carregados pela aplicação, considerando a precedência das variáveis de ambiente. Nunca imprimir a URL completa ou as credenciais. Interromper o procedimento se o destino não for o banco temporário local.
4. Aplicar as migrações com a confirmação exigida pelo Drizzle e executar `npm run db:seed` exclusivamente no banco temporário.
5. Confirmar que existe exatamente um usuário administrador ativo. Executar a aplicação localmente e validar suas credenciais antes da exportação.
6. Exportar somente a tabela de usuários para um diretório privado, fora do repositório:

   ```bash
   pg_dump -h localhost -p 5432 -U solaria -d solaria_bootstrap --data-only --table=public.usuarios --column-inserts --no-owner --no-privileges --file=usuarios-admin.sql
   ```

   Executar esse comando a partir do diretório privado. O usuário `solaria` é apenas um exemplo: substitua-o pelo usuário PostgreSQL autorizado utilizado na criação do banco temporário. A senha deve ser informada de forma privada. Não exportar as tabelas demonstrativas.
   
8. Confirmar que o banco de destino possui todas as migrações aplicadas, que a tabela de usuários está vazia e que a conexão utiliza TLS com verificação de certificado.
9. Importar exclusivamente o arquivo `usuarios-admin.sql` usando uma conexão administrativa autorizada, configurada privadamente no cliente PostgreSQL, com `psql -X -v ON_ERROR_STOP=1 --single-transaction --file=usuarios-admin.sql`. Confirmar o destino efetivo antes da importação e manter a aplicação indisponível durante o procedimento.
10. Validar a existência de um único administrador ativo e testar o login antes de liberar o acesso. Remover os arquivos temporários privados e descartar o banco temporário após a confirmação.

Esse procedimento utiliza a geração de hash Argon2id já existente no projeto e não insere dados demonstrativos em produção.

Nunca publicar credenciais, arquivos de ambiente ou exportações contendo hashes de senha. As contas adicionais devem ser criadas pelo mecanismo de convites da aplicação.

- Renovar as credenciais anteriormente compartilhadas, atualizar Vercel e arquivos privados e testar antes de revogar as antigas quando possível. Nunca compartilhe novas chaves no chat.
- Para ambiente local, use banco separado de produção e `APP_URL=http://localhost:3000`; configure `TEST_DATABASE_URL` apenas com `solaria_test` descartável. Consulte README.
- Proteger a branch main; exigir revisão e CI. Não alterar produção por meio de scripts de seed ou testes.
- Fazer backup privado do Neon e verificar restauração. Dados e credenciais de produção não fazem parte desta distribuição.
- A reorganização de pastas não está publicada; aguardar CI e homologação. Nenhuma migração é necessária apenas para mudar caminhos de código.
