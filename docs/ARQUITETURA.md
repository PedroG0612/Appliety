# Arquitetura

```
┌──────────────────────────────┐        HTTPS/JSON (cookies de sessão + CSRF)        ┌──────────────────────────────────┐
│ React + TypeScript (Vite)    │  ─────────────────────────────────────────────────► │ Django + Django REST Framework   │
│ Tailwind · TanStack Query    │                                                      │ regras de negócio, permissões,   │
│ React Router                 │ ◄──────────── imagens públicas (URL do bucket) ───── │ validação, matching, e-mail      │
└──────────────────────────────┘ ◄──── arquivos privados (URL assinada temporária) ── └───────┬───────────────┬──────────┘
                                                                                              │ ORM (psycopg) │ REST (chave secreta)
                                                                                              ▼               ▼
                                                                              ┌─────────────────────┐  ┌──────────────────┐
                                                                              │ Supabase PostgreSQL │  │ Supabase Storage │
                                                                              │ + pgvector · RLS    │  │ público / privado │
                                                                              └─────────────────────┘  └──────────────────┘
                                                                              BrasilAPI (consulta de CNPJ, chamada pelo Django)
```

* O **Django é o único backend**. O React nunca acessa o banco nem o Storage diretamente e não tem chaves do Supabase.
* O frontend recebe apenas: URLs públicas de imagens e URLs assinadas (válidas por poucos minutos) emitidas pelo Django.

## Backend — apps Django

| App | Responsabilidade |
|---|---|
| `core` | Taxonomia de habilidades, Storage (validação e upload), permissões, paginação, tratamento de erros, *throttles*, comandos (`setup_storage`, `check_supabase`, `setup_demo_accounts`), RLS pós-migração |
| `accounts` | Usuário (`email` como login, papéis CANDIDATE/COMPANY/ADMIN), tokens de uso único, cadastro, login, confirmação, recuperação, exclusão de conta |
| `profiles` | Perfil do candidato e seções; regras de visibilidade e acesso ao currículo |
| `companies` | Perfil da empresa, BrasilAPI, verificação, documentos e revisões |
| `jobs` | Vagas, habilidades da vaga, vagas salvas, candidaturas, histórico de status, painel de recrutamento |
| `matching` | Embeddings, pontuação, motor, fila, sinais de invalidação, endpoints de recomendação |
| `social` | Publicações, curtidas, comentários, conexões |
| `messaging` | Conversas 1:1 e mensagens (polling incremental) |
| `notifications` | Notificações geradas por eventos reais |
| `moderation` | Denúncias, painel administrativo, exportações PDF/Excel, log de auditoria |

Padrão: *views* finas → **serviços** (`services.py`, `verification.py`, `engine.py`) com as regras e transações → ORM.

## Frontend

* `auth/AuthContext` — a sessão é **uma única entrada do React Query** (`['auth','me']`). Login/cadastro escrevem a resposta do
  servidor nessa entrada e cancelam a consulta pendente, então uma resposta lenta de `/auth/me/` nunca sobrescreve dados novos.
  *Logout* e exclusão de conta limpam todo o cache e recarregam a página inicial (nada da conta anterior fica em memória).
* Perfis usam chaves por id (`['profile', id]`) e o próprio perfil usa `['profile','me']`; ao navegar entre perfis nunca aparecem
  dados do perfil anterior. Edições gravam a resposta do servidor no cache (sem "voltar" para dados antigos).
* `auth/guards` — `RequireAuth` (com papéis) e `PublicOnly` (faz o único redirecionamento pós-login, respeitando `?next=` interno).
* `components/ui` — design system (botões, campos, modal, abas, *badges*, avatar, *skeletons*, estados vazios/erro, *toasts*).
* Páginas carregadas sob demanda (`React.lazy`) para reduzir o JavaScript inicial.

### Identidade visual

A página inicial reproduz o frame **"Appliety — Landing page"** do Figma (posições e medidas conferidas com o arquivo). As demais
telas estendem os mesmos *tokens* (`src/index.css`): azul `#0052DC`, tinta `#071027`, texto secundário `#536187`, bordas
`#DEE6F5`, fundos `#F1F5FF`/`#E8EEFF`, raios de 12–20 px, Inter (interface) e Poppins Bold (logotipo, sem alterações).
Navegação autenticada com ícones acima dos rótulos (estilo LinkedIn), foto/logo real no cabeçalho, sem ícones de localização
nas telas internas.

## Autenticação e sessão

* Sessão do Django em cookie **HttpOnly** (`SameSite=Lax`; `Secure` em produção) + token CSRF no cabeçalho `X-CSRFToken`.
* Senhas com PBKDF2 (padrão do Django) e validadores (tamanho mínimo, senhas comuns, só números, semelhança com o e-mail).
* Tokens de confirmação e redefinição: aleatórios (256 bits), **apenas o hash SHA-256 é salvo**, expiram
  (`EMAIL_CONFIRMATION_TOKEN_HOURS`, `PASSWORD_RESET_TOKEN_HOURS`), são de uso único e um novo invalida os anteriores.
* Recuperação de senha com resposta genérica (não revela se o e-mail existe).
* Limites de taxa por usuário/IP: login 10/min, cadastro 10/h, recuperação 5/h, reenvio de confirmação 5/h, consulta CNPJ 20/h,
  mensagens 60/min; limites gerais 120/min (anônimo) e 600/min (logado).
* Sem e-mail confirmado: o usuário entra, mas não publica, comenta, curte, conecta, envia mensagens ou se candidata; empresas não
  publicam vagas.
* Não existe cadastro público de administrador; administradores são criados por `createsuperuser` ou pelo comando de demonstração.

## Permissões (sempre no servidor)

| Recurso | Regra |
|---|---|
| Painel de recrutamento, vagas próprias, candidaturas recebidas | apenas a empresa dona (`company__user=request.user`) |
| Status de candidatura | só a empresa da vaga altera; o candidato só pode **retirar** a própria |
| Perfil do candidato | dono, admin; `PUBLICO` para usuários logados; `CONEXOES` para conexões; empresas: se houve candidatura ou se o candidato optou por recomendações (e não é privado) |
| Currículo | dono, admin e empresas com candidatura do candidato |
| Documentos de verificação | empresa dona e admin |
| Mensagens | candidato↔candidato só com conexão aceita; empresa→candidato se houve candidatura ou o candidato aceita contato; candidato→empresa se houve candidatura ou a empresa iniciou |
| Admin | `role=ADMIN` e `is_staff` |

## Segurança e LGPD

* Variáveis validadas ao iniciar (`config/env.py`), sem nunca exibir valores; `.env` no `.gitignore`.
* CORS restrito a `CORS_ALLOWED_ORIGINS`, CSRF com `CSRF_TRUSTED_ORIGINS`, `X-Frame-Options: DENY`, `nosniff`; HSTS e redirecionamento
  HTTPS quando `DJANGO_ENV=production`.
* Uploads: tipo verificado pelo conteúdo, tamanho limitado, imagens re-codificadas (remove EXIF), nomes aleatórios.
* RLS em todas as tabelas bloqueia a Data API do Supabase.
* Erros 500 retornam mensagem genérica (detalhes só no log do servidor).
* LGPD: minimização (sem dados sensíveis), controle de visibilidade e de recomendações pelo titular, exclusão de conta com remoção
  dos arquivos, política de privacidade em `/privacidade`, log de auditoria das ações administrativas.

## Desempenho

* **Latência medida até o banco: ~210–255 ms por consulta** (região do projeto Supabase). Por isso o código minimiza o número de
  consultas por requisição:
  * `select_related`/`prefetch_related` e anotações (`Exists`, `Count`, `Subquery`) — testes garantem limite fixo de consultas
    na busca de vagas (≤ 6, independente do tamanho da página) e nas recomendações (≤ 12);
  * contadores desnormalizados (`likes_count`, `comments_count`);
  * paginação em todas as listas (cursor no feed, páginas na busca), *infinite scroll* com `IntersectionObserver`;
  * índices compostos para filtros de vagas, candidaturas, notificações, mensagens e ranking de matching; HNSW no pgvector;
  * conexões persistentes (`DATABASE_CONN_MAX_AGE`) e cache da BrasilAPI.
* Matching nunca roda ao carregar páginas (fila em segundo plano; resultados persistidos).
* Frontend: React Query com deduplicação e cache, *lazy loading* de rotas e imagens, imagens convertidas para WebP e
  redimensionadas (avatar/logo 480 px, capa 1600×500), *skeletons* em todas as listas.
* Mensagens e notificações usam *polling* leve (mensagens novas a cada 5 s apenas na conversa aberta, contadores a cada 30 s).

### Medições (banco Supabase real, usuária de demonstração, após aquecimento)

| Endpoint | Consultas SQL | Tempo |
|---|---:|---:|
| `GET /auth/me/` | 3 | ~0,7 s |
| `GET /feed/` | 3 | ~0,7 s |
| `GET /jobs/` (busca, página de 20) | 6 | ~1,4 s |
| `GET /jobs/{id}/` (com explicação do matching) | 8 | ~1,9 s |
| `GET /recommendations/jobs/` | 7 | ~1,6 s |
| `GET /profiles/me/` | 8 | ~1,9 s |
| `GET /conversations/` | 5 (fixo, sem N+1) | ~1,1 s |
| `GET /notifications/unread-count/` | 4 | ~0,9 s |

O número de consultas é fixo (não cresce com o tamanho da página) e quase todo o tempo é latência de rede até o banco
(~225 ms por ida e volta). Com o banco em `sa-east-1`, a mesma quantidade de consultas levaria tipicamente poucas dezenas de ms.
