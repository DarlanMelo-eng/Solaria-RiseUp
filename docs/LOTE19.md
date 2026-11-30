# Lote 19 — registro histórico de correções e homologação

> Registro preservado para rastreabilidade. Os números de testes e as limitações de ambiente das seções iniciais são históricos. A validação mais recente da entrega está na seção final e em [Estado do projeto](ESTADO-DO-PROJETO.md).

Base: ZIP enviado após o teste no Windows. Preservadas as cinco migrações e a compatibilidade PostgreSQL 17/18 no teste de condicionantes. Não há migração nova nem dependência nova.

## Alterações

- Proxy rejeita Host/porta diferentes da autoridade de APP_URL, inclusive páginas públicas e APIs GET. Não confia em X-Forwarded-Host. O proxy reverso de produção precisa preservar o Host canônico e impedir acesso direto ao backend. Recursos estáticos do Next continuam fora do matcher; isso não concede acesso à aplicação. O controle de Origin/CSRF e as verificações de usuário/permissão continuam ativos. Cookies não são isolados por porta; use segredos e bancos distintos entre ambientes.
- `npm run dev` usa porta 3000 explícita; não alterna silenciosamente. A opção explícita de outra porta continua possível, mas precisa de APP_URL correspondente. `SESSION_SECRET` é validado no início de dev/start e na assinatura: 32 bytes em Base64 canônico ou hex, rejeitando padrões óbvios (não comprova entropia). A chave HMAC importada é reutilizada enquanto o segredo não muda. Rotação invalida sessões antigas.
- A foto usa EXCLUDED no upsert (não duplica o parâmetro binário) e o hash confirmado pela gravação no retorno do perfil. Leitura inicial do cabeçalho em blocos, feedback durante compressão e proteção contra clique duplo. Pool mantém conexões ociosas por 120s (antes 30s), limite de conexão de 10s. Mantidos limites de imagem, transações, histórico e no-store; avatar ainda lê a URL privada após confirmação.
- Lista Usuários retorna apenas metadados e URL versionada da foto. GET `/api/usuarios/[id]/foto` exige `gerir_usuarios`, valida UUID, devolve imagem com mesmos cabeçalhos de segurança. Rota pessoal não muda. A lista é invalidada após alterar/remover a foto própria. Na ausência da tabela, a lista permanece disponível com iniciais.
- Novos testes de host canônico, rotação do segredo e autorização administrativa de fotos. Testes existentes preservados. CI original mantido.

## Instalação Windows (sem recriar banco)

1. Feche todos os servidores Solaria. Extraia a nova versão em outra pasta. Copie seu `.env` LOCAL, não o envie para terceiros; nenhum `.env` real acompanha o ZIP. Não copie `.next` ou `node_modules` de outro SO. Gere novo segredo local: `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` e substitua SESSION_SECRET. Rotacione credenciais compartilhadas anteriormente (incluindo as do banco) antes de publicar; ajuste URLs juntas. Preserve o banco `solaria_final` e faça backup.
2. `npm ci`; `npm run verificar`. Na etapa original eram esperados 30 arquivos e 371 casos; a manutenção posterior elevou a baseline para 32 arquivos e 379 casos, sem skips quando TEST_DATABASE_URL aponta para solaria_test separado. Não execute seed novamente se os dados já estão prontos. Nenhuma migração adicional é necessária se a 0004 já foi aplicada.
3. Defina `APP_URL=http://localhost:3000` no `.env` antes de iniciar. `npm run dev -- --hostname localhost`. Acesse http://localhost:3000, faça login novamente. Com APP_URL apontando para localhost:3000, um segundo servidor forçado em 3001 deve dar 403 nas páginas/APIs. Teste em janela privada, inclusive acesso sem cookie. `127.0.0.1:3000` também é outra autoridade, salvo mudança de APP_URL.
4. Troque foto, confira perfil/topo/lista Usuários e remova/reenvie. Um gestor/consulta não deve obter fotos pela API administrativa. Valide os convites e a revogação da sessão.

## Convites reais e produção

O sistema já gera tokens de uso único de 30 minutos, e SMTP real. Não retornar tokens por API nem registrar em logs de produção. Sem SMTP no dev, copiar o link do console não envia e-mail. Localhost não é acessível de outra máquina. Para usuários reais configure hospedagem HTTPS, PostgreSQL com TLS validado e endereço APP_URL público, depois SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASSWORD, SMTP_FROM conforme o provedor e remetente verificado. Não exponha PostgreSQL nem o servidor dev na internet. Use um ambiente homologado com dados fictícios antes de publicar. Em proxy reverso, preserve Host e só habilite TRUST_PROXY quando o proxy controlado sobrescreve os cabeçalhos. O `npm start` conserva todas as travas de produção. Não use senhas reais por HTTP em rede compartilhada.

## Medição de desempenho

Baseline observado no Windows: PUT completo 11,9s e 6,7s; rota instrumentada 2.173ms; gravação isolada de 40 KB no banco de testes 2,58–19,1ms, conexão inicial 308–488ms; Webpack 96s (91s compilação inicial). Esses ensaios não são equivalentes. Não atribuir a demora integralmente ao banco nem prometer ganho. Voltar ao Turbopack. Medir pelo menos 5 trocas de foto após aquecimento, com arquivo igual e com arquivos diferentes, anotando PUT, GET e `[foto-perfil:PUT]`. Medir também login/CRUD. A medição de produção deve usar build e servidor com configuração HTTPS/TLS/SMTP válida; nunca desligar as travas para simular produção. Se autenticação ou gravação continuarem lentas, coletar timings e wait events do banco principal, CPU/disco/memória durante operação. Não remover Argon2, verificações de sessão ou registro de auditoria.

## Validação do pacote

TypeScript e ESLint executados no ambiente de revisão com dependências JS do ZIP Windows: ambos passaram. Vitest não iniciou por ausência de binding nativo Linux do Rolldown; npm ci offline não tinha todos os pacotes em cache. Não houve execução de integração com PostgreSQL nem build completo neste ambiente. Smoke direto de host, proxy e sessão executado separadamente (não substitui Vitest). Não houve deploy, SMTP real, benchmark de produção ou teste visual no Windows. A homologação local é obrigatória antes da entrega. A revisão de desempenho global permanece dependente de medições; não há garantia de atingir 500ms.

## Manutenção após revisão do Pull Request 1

A execução inicial no GitHub aprovou lint, TypeScript e 370 dos 371 testes; o build não foi executado. O teste de permissão usava um superusuário PostgreSQL, que ignora REVOKE. A revisão apontou ainda a dependência de data real nos testes, as proteções de isolamento e do seed e inconsistências na interface. O pacote de manutenção contém correções e novos testes de regressão.

O teste de permissão usa um papel temporário restrito quando o usuário de apoio é superusuário. A carga demonstrativa aceita somente uma URL local sem parâmetros adicionais, e as suítes de integração exigem banco descartável chamado solaria_test. Os renames de tabelas do teste de documentos são agrupados em transações; uma interrupção abrupta depois do commit ainda pode exigir a recuperação prevista no início da suíte. Não há migrações novas. O limite dos formulários JSON é 64 KiB; upload multipart permanece separado.

A revisão arquitetural de escalabilidade da consulta de documentos, entrega durável de SMTP e configuração de ingress/sessão em produção permanece para homologação futura. Não foi alterada a arquitetura dessas áreas para a entrega acadêmica.

## Evidência da entrega de 29/11/2026

A execução [CI 46324253148](https://github.com/DarlanMelo-eng/Solaria-RiseUp/actions/runs/46324253148), associada ao commit `81e415a`, aprovou instalação, lint, TypeScript, 379 testes em 32 arquivos e build de produção. O [Pull Request 1](https://github.com/DarlanMelo-eng/Solaria-RiseUp/pull/1) foi integrado à `main` no commit `31f6f6a`. A validação manual, SMTP real, desempenho em produção e deploy continuam como etapas distintas.
