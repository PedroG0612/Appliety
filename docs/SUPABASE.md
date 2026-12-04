# Supabase — guia de configuração

O Supabase fornece **PostgreSQL** (com **pgvector**) e **Storage**. Autenticação, regras e acesso a dados ficam no Django.
Não usamos Supabase Auth, Edge Functions nem o cliente JavaScript do Supabase.

## O que já foi feito neste projeto (verificado)

| Item | Status |
|---|---|
| Conexão do Django ao PostgreSQL pelo *Session pooler* (porta 5432, SSL `require`) | ✅ testado |
| 26+ migrações aplicadas (todas as tabelas, índices, restrições) | ✅ |
| Extensão `vector` 0.8.2 habilitada pela migração `matching.0001` | ✅ |
| Taxonomia de habilidades carregada (migração `core.0002`) | ✅ |
| Row Level Security habilitado em **todas** as tabelas do schema `public` (sem políticas) | ✅ 44/44 tabelas |
| Bucket público `appliety-public` (WebP/JPEG/PNG, limite `UPLOAD_MAX_IMAGE_MB`) | ✅ criado |
| Bucket privado `appliety-private` (PDF/JPEG/PNG, limite `UPLOAD_MAX_DOCUMENT_MB`) | ✅ criado |
| Upload, download autenticado, URL assinada temporária | ✅ testado |
| Arquivo privado inacessível por URL pública ou sem chave (HTTP 400) | ✅ testado |
| Dados de demonstração e recomendações persistidos | ✅ |

Reproduza a verificação a qualquer momento:

```powershell
backend\.venv\Scripts\python backend\manage.py check_supabase
```

## O que você faz manualmente

### 1. Criar o projeto (já feito por você)

1. <https://supabase.com/dashboard> → **New project**.
2. Escolha uma senha forte para o banco e guarde-a num gerenciador de senhas.
3. **Região:** escolha a mais próxima dos usuários/servidor — para o Brasil, **South America (São Paulo) `sa-east-1`**.

> ⚠️ **Latência medida neste projeto: ~210–255 ms por consulta.** Isso indica que o projeto atual não está em São Paulo (ou
> que a rede local adiciona atraso). Cada página faz algumas consultas, então isso se soma. A região não pode ser alterada depois
> de criada; se quiser páginas mais rápidas, crie um projeto em `sa-east-1` e troque apenas o `.env` (as migrações recriam tudo).

### 2. Copiar as credenciais para `backend/.env`

| Variável | Onde encontrar |
|---|---|
| `DATABASE_URL` | Dashboard → botão **Connect** → **Session pooler** → URI (`postgresql://postgres.<ref>:<senha>@<host>.pooler.supabase.com:5432/postgres`). Codifique caracteres especiais da senha (`@` → `%40`, `#` → `%23`…). |
| `SUPABASE_URL` | Project Settings → **Data API** → Project URL (`https://<ref>.supabase.co`) |
| `SUPABASE_SECRET_KEY` | Project Settings → **API Keys** → **Secret keys** (`sb_secret_…`). Só o Django usa; **nunca** coloque no frontend. |

Por que *Session pooler*: o Django mantém conexões persistentes (`DATABASE_CONN_MAX_AGE`) e usa transações/`SELECT FOR UPDATE`,
o que é compatível com o modo sessão (o *Transaction pooler*, porta 6543, não suporta bem *prepared statements* e locks longos).
A conexão direta (IPv6) também funciona se sua rede tiver IPv6.

**Em produção na Vercel, use o *Transaction pooler* (porta 6543).** Cada requisição simultânea pode
rodar em uma instância serverless própria, e o *Session pooler* reserva uma conexão por cliente até
ela ser fechada: um pico de acessos esgota o limite de clientes e a API passa a responder 500
(`MaxClientsInSessionMode`) por vários minutos. No modo transação a conexão é liberada ao fim de cada
transação. As configurações já se ajustam sozinhas à porta 6543 (sem *prepared statements* nem
cursores do lado do servidor), e todo `SELECT FOR UPDATE` do projeto roda dentro de
`transaction.atomic`, o que funciona normalmente nesse modo. Na Vercel, o `settings.py` também
desliga as conexões persistentes (`CONN_MAX_AGE = 0`).

### 3. Rodar a configuração

```powershell
backend\.venv\Scripts\python backend\manage.py migrate
```

```powershell
backend\.venv\Scripts\python backend\manage.py setup_storage
```

```powershell
backend\.venv\Scripts\python backend\manage.py check_supabase
```

## Segurança do banco (Data API)

O Supabase expõe o schema `public` via PostgREST para quem tiver a chave *publishable/anon*. Como o Appliety não usa essa API,
o Django habilita **RLS em todas as tabelas sem nenhuma política** (hook `post_migrate` em `apps/core/apps.py`):

* os papéis `anon` e `authenticated` do Supabase não leem nem escrevem nada;
* o Django conecta como dono das tabelas (`postgres`), que ignora RLS, e aplica as regras de acesso na API REST.

Opcional (defesa extra): em **Project Settings → Data API**, remova `public` de *Exposed schemas* ou desative a Data API.

## Storage e políticas

| Bucket | Público | Conteúdo | Acesso |
|---|---|---|---|
| `appliety-public` | sim | fotos de perfil, capas, logos, imagens de publicações | URL pública; upload só pelo Django após validação |
| `appliety-private` | não | currículos, documentos de verificação, identidades | só por **URL assinada** de `SUPABASE_SIGNED_URL_EXPIRES` segundos (padrão 300), emitida pelo Django após checar permissão |

Políticas: nenhuma política foi criada em `storage.objects` — portanto *nenhum* papel do Supabase além da chave secreta consegue
enviar, listar ou baixar objetos. Todo upload passa pelo Django, que:

* valida o tipo pelo **conteúdo** do arquivo (assinatura PDF/JPEG/PNG; imagens abertas e re-codificadas com Pillow);
* limita o tamanho (`UPLOAD_MAX_IMAGE_MB`, `UPLOAD_MAX_DOCUMENT_MB`; os buckets também têm limite e lista de MIME types);
* remove metadados EXIF e redimensiona imagens (WebP);
* gera nomes aleatórios (`<tipo>/<id do usuário>/<uuid>.<ext>`).

Quem pode obter um link assinado: o dono do currículo, empresas para as quais a pessoa se candidatou e administradores; documentos
de verificação: a própria empresa e administradores.

## Vazamento de credenciais — como rotacionar

* **`SUPABASE_SECRET_KEY`**: Project Settings → API Keys → crie uma nova *secret key*, atualize o `.env`, reinicie o Django e
  **revogue** a antiga.
* **Senha do banco (`DATABASE_URL`)**: Project Settings → Database → *Reset database password*; atualize o `.env`.
* **`DJANGO_SECRET_KEY`**: gere outra (`python -c "from django.core.management.utils import get_random_secret_key as g; print(g())"`);
  sessões e links de e-mail pendentes deixam de valer.
* Nunca faça commit de `.env` (ele está no `.gitignore`).

## Testes contra o Supabase

`pytest` cria um banco temporário `appliety_test` no mesmo servidor (requer que o usuário `postgres` possa criar bancos, o que é
o padrão no Supabase) e o reutiliza (`--reuse-db`). Os testes `-m supabase` usam o Storage real com o prefixo `_tests/` e apagam
o que criam.
