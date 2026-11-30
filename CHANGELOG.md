# Histórico de versões

## Próxima revisão — reorganização de camadas (não publicada)

- Separação física de módulos em `src/frontend`, `src/backend` e `src/shared`, mantendo o App Router, URLs e o deploy único.
- Imports, caminhos de migrações, scripts e testes de inspeção ajustados; nenhuma mudança intencional de regra de negócio.
- A homologação da reorganização depende de CI e testes em ambiente isolado; não confundir com a v2.0.0 publicada.


## 2.0.0 — Entrega acadêmica de 29/11/2026

- Gestão operacional e ambiental: usinas, licenças, condicionantes, cumprimentos, manutenções, documentos, dashboard e alertas.
- Autenticação, perfis, permissões, convites, recuperação de senha, personalização e foto de perfil.
- Cinco migrações PostgreSQL e dados fictícios opcionais para demonstração.
- Revisão técnica: correção do teste de permissões em CI, datas determinísticas, isolamento dos testes, proteções de seed, alertas parciais e melhorias de interface.
- Validação registrada no [CI 46324253148](https://github.com/DarlanMelo-eng/Solaria-RiseUp/actions/runs/46324253148): 379 testes em 32 arquivos, lint, tipos e build aprovados para `81e415a`.
- Integração pelo [PR #1](https://github.com/DarlanMelo-eng/Solaria-RiseUp/pull/1), commit `31f6f6a`.

### Organização documental após a integração

Documentação atualizada para a entrega, referência de modelos do banco, histórico de manutenção, remoção de listagem antiga e arquivamento do script de reversão. Nenhuma alteração de regra de negócio ou migração nesta etapa. A publicação da tag/release depende da integração do PR documental.

### Pendências conhecidas

Homologação manual, SMTP real, implantação, desempenho e capacidade de armazenamento, paginação no servidor e investigação dos avisos de dependências. Consulte [Próximas melhorias](docs/PROXIMAS-MELHORIAS.md).
