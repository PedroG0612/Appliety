# Banco de dados

PostgreSQL 17 (Supabase) com pgvector. O esquema é definido **exclusivamente** pelos *models* e migrações do Django.
Row Level Security está ativo em todas as tabelas (ver [SUPABASE.md](SUPABASE.md)).

## Diagrama de entidades

```
accounts_user ─1:1─ profiles_candidateprofile ─1:N─ profiles_candidateskill ─N:1─ core_skill ─N:N─ core_skill (relacionadas)
      │                     │  ├─1:N─ profiles_experience                         │
      │                     │  ├─1:N─ profiles_education                          └─1:N─ core_skillalias
      │                     │  ├─1:N─ profiles_certification
      │                     │  ├─1:N─ profiles_language
      │                     │  ├─1:1─ matching_candidateembedding (vector 384 ×4)
      │                     │  ├─1:N─ jobs_savedjob ─N:1─┐
      │                     │  └─1:N─ jobs_application ─N:1─ jobs_job ─1:N─ jobs_jobskill ─N:1─ core_skill
      │                     │            └─1:N─ jobs_applicationstatushistory      ├─1:1─ matching_jobembedding
      │                     └──────────1:N─ matching_matchresult ─N:1──────────────┘
      │
      ├─1:1─ companies_companyprofile ─1:N─ jobs_job
      │            └─1:1─ companies_companyverification ─1:N─ companies_verificationdocument
      │                                                └─1:N─ companies_verificationreview ─N:1─ accounts_user (admin)
      ├─1:N─ accounts_accounttoken
      ├─1:N─ social_post ─1:N─ social_comment ; social_post ─1:N─ social_postlike
      ├─── social_connection (requester, addressee)
      ├─── messaging_conversationparticipant ─N:1─ messaging_conversation ─1:N─ messaging_message
      ├─1:N─ notifications_notification ; 1:1─ notifications_notificationpreference
      └─── moderation_report / moderation_adminactionlog
companies_cnpjlookup (cache BrasilAPI) · matching_matchingconfig (pesos) · matching_matchingtask (fila)
```

## Tabelas principais

| Tabela | Campos relevantes | Restrições / índices |
|---|---|---|
| `accounts_user` | email (login), role, is_active, email_verified, is_demo, suspended_reason | email único; índice (role, is_active) |
| `accounts_accounttoken` | purpose, token_hash (SHA-256), expires_at, used_at | token_hash único; índice (user, purpose, used_at) |
| `profiles_candidateprofile` | nome, título, cidade/UF, sobre, avatar/capa/CV (caminhos no Storage), interesses, objetivos, preferências (arrays), pretensão salarial, visibility, open_to_recommendations | 1:1 com usuário; índice (open_to_recommendations, visibility) |
| `profiles_candidateskill` | skill, level, years | único (perfil, habilidade) |
| `profiles_experience` / `education` / `certification` / `language` | seções do perfil | idioma único por perfil |
| `core_skill` / `core_skillalias` | taxonomia e sinônimos | slug único; alias único |
| `companies_companyprofile` | nome, razão social, nome fantasia, CNPJ, representante, logo/capa, descrição, setor, local, site, porte, contatos, verification_status, verified_at, is_demo | CNPJ único; índice em verification_status |
| `companies_companyverification` | status, api_status, api_data, comparison, qsa_evidence, automated_summary | 1:1 com empresa |
| `companies_verificationdocument` | kind, path (bucket privado), tamanho, tipo, is_demo_placeholder | — |
| `companies_verificationreview` | actor (admin), action, from/to status, reason, created_at | ordenado por data |
| `companies_cnpjlookup` | cnpj, found, data, fetched_at | cnpj único |
| `jobs_job` | título, descrição, responsabilidades, área, senioridade, contratação, modelo, local, faixa salarial, anos mínimos, formação, certificações, status, published_at | CHECK salário máx ≥ mín; índices (status, -published_at), (company, status), (status, modelo/senioridade/área/contratação) |
| `jobs_jobskill` | skill, is_required | único (vaga, habilidade) |
| `jobs_application` | status, cover_letter, cv_path (cópia do caminho), match_score | **único (vaga, candidato)** — impede candidatura duplicada; índices (job, status), (candidate, -created_at) |
| `jobs_applicationstatushistory` | from/to status, changed_by, note | — |
| `jobs_savedjob` | — | único (candidato, vaga) |
| `matching_candidateembedding` / `matching_jobembedding` | vetores `vector(384)`, source_hash, model_name | índice HNSW cosseno no vetor de perfil |
| `matching_matchresult` | score, coverage, rank_score, breakdown (JSON), summary, algorithm_version | único (candidato, vaga); índices (candidate, -rank), (job, -rank) |
| `matching_matchingtask` | kind, object_id, attempts, last_error | único (kind, object_id) |
| `matching_matchingconfig` | weights (JSON), mínimos de nota e cobertura | singleton |
| `social_post` / `social_comment` / `social_postlike` | conteúdo, imagem, contadores, is_hidden | curtida única (post, usuário); índices por data |
| `social_connection` | requester, addressee, pair_key, status | **único parcial** em pair_key para PENDENTE/ACEITA (impede duplicata e pedido inverso); CHECK sem auto-conexão |
| `messaging_conversation` / `participant` / `message` | pair_key, last_message_at, last_read_at | conversa única por par; participante único |
| `notifications_notification` | type, title, body, link, read_at | índices (recipient, read_at), (recipient, -created_at) |
| `notifications_notificationpreference` | applications, connections, messages, social, recommendations (booleans) | 1:1 com usuário; criada só quando o usuário altera algo |
| `moderation_report` | target_type/id, reason, status, resolution | denúncia aberta única por (denunciante, alvo) |
| `moderation_adminactionlog` | admin, action, target, note | auditoria |

## Migrações

```powershell
backend\.venv\Scripts\python backend\manage.py migrate
```

* `matching.0001` habilita `CREATE EXTENSION vector` (idempotente).
* `core.0002` carrega a taxonomia de habilidades (idempotente; recarregável).
* Após cada `migrate`, o *hook* `post_migrate` habilita RLS em tabelas novas.

Nunca use `flush`/`reset` como procedimento normal: o comando de demonstração é idempotente e não apaga dados.
