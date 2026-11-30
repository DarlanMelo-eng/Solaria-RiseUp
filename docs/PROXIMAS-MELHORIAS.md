# Próximas melhorias

Este roteiro registra pendências de evolução, não funcionalidades já entregues. Faça cada alteração em um Pull Request separado, com testes e revisão.

| Prioridade | Ação | Objetivo |
|---|---|---|
| Entrega acadêmica | Homologar todos os fluxos em navegador e ensaiar a demonstração com dados fictícios | Confirmar usabilidade e instalação |
| Produção | Configurar HTTPS, autoridade canônica, TLS do PostgreSQL e segredo de sessão | Evitar falhas de configuração e sessão |
| Produção | Homologar SMTP e adotar entrega durável de e-mails quando necessário | Evitar perda de envio após interrupções |
| Produção | Investigar os quatro avisos moderados do `npm audit` registrados no CI | Avaliar alcance e corrigir sem quebrar dependências |
| Escalabilidade | Paginar consultas no servidor e produzir resumo compacto de alertas | Evitar carregar catálogos inteiros em páginas autenticadas |
| Escalabilidade | Definir orçamento de armazenamento de documentos e política de retenção | Limitar crescimento de arquivos no banco |
| Qualidade | Adicionar testes ponta a ponta no navegador | Cobrir interações que testes unitários e de integração não substituem |
| Desempenho | Medir login, CRUD e fotos em ambiente aquecido e homologado | Separar compilação, autenticação, rede e banco |
| Manutenção | Refinar componentes grandes e o tema por variáveis CSS | Facilitar evolução sem alterar a identidade visual |

Preserve as migrações já aplicadas, os contratos da API, as verificações de autorização e as evidências de teste. Atualize a documentação à medida que as melhorias forem validadas.
