# Mapa das rotas HTTP

Gerado a partir dos arquivos `route.ts` desta entrega. Métodos e URLs foram preservados. Consulte cada handler para as validações e permissões específicas.

| Rota | Métodos | Arquivo |
|---|---|---|
| `/api/atividades` | GET | `src/app/api/atividades/route.ts` |
| `/api/auth/alterar-senha` | POST | `src/app/api/auth/alterar-senha/route.ts` |
| `/api/auth/esqueci-senha` | POST | `src/app/api/auth/esqueci-senha/route.ts` |
| `/api/auth/login` | POST | `src/app/api/auth/login/route.ts` |
| `/api/auth/logout` | POST | `src/app/api/auth/logout/route.ts` |
| `/api/auth/me` | GET | `src/app/api/auth/me/route.ts` |
| `/api/auth/redefinir-senha` | POST | `src/app/api/auth/redefinir-senha/route.ts` |
| `/api/condicionantes/[id]/cumprimentos/cancelar` | POST | `src/app/api/condicionantes/[id]/cumprimentos/cancelar/route.ts` |
| `/api/condicionantes/[id]/cumprimentos` | GET, POST | `src/app/api/condicionantes/[id]/cumprimentos/route.ts` |
| `/api/condicionantes/[id]` | GET, PATCH, DELETE | `src/app/api/condicionantes/[id]/route.ts` |
| `/api/condicionantes` | GET, POST | `src/app/api/condicionantes/route.ts` |
| `/api/dados` | GET | `src/app/api/dados/route.ts` |
| `/api/documentos/[id]/arquivo` | GET | `src/app/api/documentos/[id]/arquivo/route.ts` |
| `/api/documentos/[id]` | GET, PATCH, DELETE | `src/app/api/documentos/[id]/route.ts` |
| `/api/documentos` | GET, POST | `src/app/api/documentos/route.ts` |
| `/api/licencas/[id]` | PATCH, DELETE | `src/app/api/licencas/[id]/route.ts` |
| `/api/licencas` | GET, POST | `src/app/api/licencas/route.ts` |
| `/api/manutencoes/[id]` | PATCH, DELETE | `src/app/api/manutencoes/[id]/route.ts` |
| `/api/manutencoes` | GET, POST | `src/app/api/manutencoes/route.ts` |
| `/api/perfil/foto` | GET, PUT, DELETE | `src/app/api/perfil/foto/route.ts` |
| `/api/perfil` | GET, PATCH | `src/app/api/perfil/route.ts` |
| `/api/usinas/[id]` | GET, PATCH, DELETE | `src/app/api/usinas/[id]/route.ts` |
| `/api/usinas` | GET, POST | `src/app/api/usinas/route.ts` |
| `/api/usuarios/[id]/foto` | GET | `src/app/api/usuarios/[id]/foto/route.ts` |
| `/api/usuarios/convite` | GET, POST | `src/app/api/usuarios/convite/route.ts` |
| `/api/usuarios` | GET, POST, PATCH | `src/app/api/usuarios/route.ts` |
| `/sessao-expirada` | GET | `src/app/sessao-expirada/route.ts` |
