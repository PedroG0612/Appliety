# API REST

Base: `VITE_API_URL` (local: `http://localhost:8000/api`). JSON; autenticação por cookie de sessão; requisições que alteram
dados exigem o cabeçalho `X-CSRFToken` (obtido em `GET /auth/csrf/`). Erros: `{"detail": "...", "errors": {"campo": ["..."]}, "code"?: "..."}`.
Listas paginadas: `{count, next, previous, results}` (feed usa cursor: `{next, previous, results}`).

Legenda de acesso: 🌐 público · 👤 logado · 🎓 candidato · 🏢 empresa · 🛡️ administrador.

## Autenticação e conta

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET | `/auth/csrf/` | 🌐 | Define o cookie CSRF |
| POST | `/auth/register/candidate/` | 🌐 | `{email, password, full_name, accept_terms}` — cria conta, inicia sessão, envia confirmação |
| POST | `/auth/register/company/` | 🌐 | `{email, password, accept_terms, legal_name, trade_name?, cnpj, representative_name, representative_role?, city?, state?}` |
| POST | `/auth/login/` · `/auth/logout/` | 🌐 | Sessão |
| GET | `/auth/me/` | 🌐 | `{user: Me \| null}` |
| POST | `/auth/confirm-email/` | 🌐 | `{token}` |
| POST | `/auth/resend-confirmation/` | 👤 | Novo link (invalida o anterior) |
| POST | `/auth/password-reset/` | 🌐 | `{email}` — resposta sempre genérica |
| POST | `/auth/password-reset/confirm/` | 🌐 | `{token, password}` |
| POST | `/auth/change-password/` | 👤 | `{current_password, new_password}` |
| POST | `/auth/delete-account/` | 👤 | `{password}` — exclui conta, dados e arquivos |

## Perfis de candidato

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET/PATCH | `/profiles/me/` | 🎓 | Perfil completo (preferências, privacidade, completude) |
| PUT | `/profiles/me/skills/` | 🎓 | `{skills: [{name, level?, years?}]}` substitui a lista (normaliza sinônimos) |
| CRUD | `/profiles/me/experiences/`, `/educations/`, `/certifications/`, `/languages/` | 🎓 | Seções |
| POST/DELETE | `/profiles/me/image/{avatar\|cover}/` | 🎓 | Upload multipart `file` |
| POST/DELETE | `/profiles/me/cv/` | 🎓 | Currículo PDF (bucket privado) |
| GET | `/profiles/search/?q=` | 👤 | Busca de pessoas (respeita privacidade) |
| GET | `/profiles/{id}/` | 👤 | Perfil público (403 se privado para o visitante) |
| GET | `/profiles/{id}/cv-url/` | 👤 | URL assinada do currículo (dono, admin, empresa com candidatura) |

## Empresas e verificação

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET | `/companies/{id}/` | 🌐 | Perfil público |
| GET/PATCH | `/companies/me/` | 🏢 | Edita perfil (campos oficiais bloqueados após aprovação) |
| POST/DELETE | `/companies/me/image/{logo\|cover}/` | 🏢 | Imagens |
| GET | `/companies/cnpj-lookup/?cnpj=` | 🌐 | Autopreenchimento via BrasilAPI (cacheado, limitado) |
| GET | `/companies/me/verification/` | 🏢 | Status, resumo, documentos, histórico |
| POST | `/companies/me/verification/retry/` | 🏢 | Refaz a consulta quando a API estava indisponível |
| POST | `/companies/me/verification/documents/` | 🏢 | `kind`, `file` (PDF/JPG/PNG) |
| GET | `/verification-documents/{id}/url/` | 🏢 dona · 🛡️ | URL assinada |

## Vagas e candidaturas

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET | `/jobs/` | 🌐 | Busca: `q, location, include_remote, work_arrangement*, seniority*, category*, employment_type*, posted_within (dias), salary_min, salary_max (faixas que se sobrepõem), company, scope=recommended\|saved, sort=match\|recent\|salary, page` (* múltiplos). Resposta inclui `facets.work_arrangement` |
| GET | `/jobs/featured/` | 🌐 | 4 vagas mais recentes (página inicial) |
| GET | `/jobs/{id}/` | 🌐 | Detalhe (+ `match` com explicação para candidatos) |
| POST/DELETE | `/jobs/{id}/save/` | 🎓 | Salvar/remover |
| GET | `/jobs/saved/` | 🎓 | Vagas salvas |
| POST | `/jobs/{id}/apply/` | 🎓 | `{cover_letter?}` — 409 se duplicada |
| GET | `/applications/?status=active\|closed` | 🎓 | Minhas candidaturas com histórico |
| POST | `/applications/{id}/withdraw/` | 🎓 | Retirar candidatura |
| GET | `/recruiter/stats/` | 🏢 | Estatísticas |
| GET/POST | `/recruiter/jobs/` | 🏢 | Lista (`?status=`) / cria (`publish: true` publica) |
| GET/PATCH/DELETE | `/recruiter/jobs/{id}/` | 🏢 dona | Edita; exclusão só sem candidaturas |
| POST | `/recruiter/jobs/{id}/{publish\|close}/` | 🏢 dona | Publicar / encerrar |
| GET | `/recruiter/applications/` | 🏢 | `job, status*, q, skill, sort=match` |
| GET/PATCH | `/recruiter/applications/{id}/` | 🏢 dona | Detalhe com explicação / `{status, note}` |

## Recomendações

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET | `/recommendations/jobs/?limit=` | 🎓 | Vagas recomendadas com nota, cobertura, resumo e explicação; `updating` indica recálculo em andamento |
| GET | `/recommendations/jobs/{job_id}/candidates/?limit=` | 🏢 dona | Candidatos recomendados (somente perfis que permitem) |
| GET | `/matching/info/` | 👤 | Pesos e modelo em uso (transparência) |

## Comunidade, conexões, mensagens e notificações

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET | `/feed/?author=` | 👤 | Feed (cursor) |
| POST | `/posts/` | 👤 | `content`, `image?` (multipart) |
| PATCH/DELETE | `/posts/{id}/` | autor | Editar / excluir |
| GET | `/posts/{id}/view/` | 👤 | Publicação única |
| POST/DELETE | `/posts/{id}/like/` | 👤 | Curtir / descurtir (idempotente) |
| GET/POST | `/posts/{id}/comments/` | 👤 | Comentários |
| PATCH/DELETE | `/comments/{id}/` | autor | Editar / excluir |
| GET | `/connections/?type=accepted\|incoming\|outgoing` | 🎓 | Conexões e pedidos |
| GET | `/connections/suggestions/` | 🎓 | Sugestões por habilidades em comum |
| POST | `/connections/request/` | 🎓 | `{user_id}` |
| GET | `/connections/status/{user_id}/` | 👤 | Estado da conexão |
| POST | `/connections/{id}/{accept\|reject\|cancel\|remove}/` | 🎓 | Transições válidas apenas |
| GET/POST | `/conversations/` | 👤 | Lista / inicia `{user_id, job_id?, body?}` |
| GET | `/conversations/can-message/{user_id}/` | 👤 | Permissão de contato |
| GET | `/conversations/{id}/` | participante | Detalhe |
| GET/POST | `/conversations/{id}/messages/?after=&before=` | participante | Histórico/polling incremental; marca como lida |
| POST | `/conversations/{id}/read/` | participante | Marcar como lida |
| GET | `/notifications/?unread=1&category=` | 👤 | Histórico; `category` = applications, connections, messages, social ou recommendations. Resposta inclui `counts` por categoria |
| GET · PATCH | `/notifications/preferences/` | 👤 | Categorias de notificação que o usuário recebe (booleans); verificação e moderação nunca são silenciadas |
| GET | `/notifications/unread-count/` | 👤 | `{notifications, messages}` |
| POST | `/notifications/{id}/read/` · `/notifications/read-all/` | 👤 | Marcar lida(s) |
| POST | `/reports/` | 👤 | Denúncia `{target_type, target_id, reason, details?}` |

## Administração 🛡️

| Método | Rota | Descrição |
|---|---|---|
| GET | `/admin/stats/` | Indicadores |
| GET | `/admin/users/?q=&role=&active=` | Usuários |
| POST | `/admin/users/{id}/{suspend\|reactivate}/` | `{reason}` (suspensão encerra sessões) |
| GET | `/admin/verifications/?status=queue\|…` | Fila de verificação |
| GET | `/admin/verifications/{id}/` | Caso completo (API, comparação, QSA, documentos, histórico) |
| POST | `/admin/verifications/{id}/decide/` | `{action: approve\|reject\|request_documents\|start_review, reason}` |
| GET | `/admin/jobs/` · POST `/admin/jobs/{id}/{remove\|restore}/` | Moderação de vagas |
| GET | `/admin/applications/` | Candidaturas (somente leitura) |
| GET | `/admin/reports/?status=` · POST `/admin/reports/{id}/resolve/` | `{action: hide_content\|suspend_user\|dismiss, note}` |
| GET | `/admin/activity/` | Log de auditoria |
| GET/PUT | `/admin/matching/` | Pesos e mínimos (recalcula tudo ao salvar) |
| GET | `/admin/export/{usuarios\|empresas\|vagas\|candidaturas\|denuncias\|verificacoes}.{pdf\|xlsx}` | Exportações |
