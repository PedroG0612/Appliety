# Appliety

Plataforma profissional de vagas e recrutamento que conecta **candidatos** e **empresas** por meio de um
**sistema híbrido e explicável de compatibilidade** (matching). Projeto de TCC — SENAI.

> **Versão estável: v1.0.0 (Code Freeze)** — tag Git [`v1.0.0`](https://github.com/PedroG0612/Appliety/releases/tag/v1.0.0).
> Documentação técnica em PDF: [docs/Documentacao_Tecnica_Appliety_v1.0.0.pdf](docs/Documentacao_Tecnica_Appliety_v1.0.0.pdf) ·
> evidências dos testes: [docs/evidencias/](docs/evidencias/) · histórico: [CHANGELOG.md](CHANGELOG.md).

**Equipe:** Pedro Garcia · Guilherme Coutinho · Daniel Vara · Guilherme Lima · Pedro Matos

| Camada | Tecnologia |
|---|---|
| Frontend | React 19 · TypeScript · Vite 6 · Tailwind CSS 4 · TanStack Query · React Router 7 |
| Backend | Python 3.13 · Django 5.2 · Django REST Framework 3.16 |
| Banco de dados | PostgreSQL 17 no Supabase (com pgvector 0.8) |
| Arquivos | Supabase Storage (bucket público para imagens, privado para documentos) |
| Matching | `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` (local, CPU) + regras estruturadas |

O Django é o **único backend**: autenticação, permissões, regras de negócio, acesso ao banco (ORM) e
autorização de arquivos. O React só conversa com a API REST do Django; ele nunca acessa o PostgreSQL nem usa
o cliente JavaScript do Supabase, e o `frontend/.env` não contém chaves do Supabase.

## Documentação

| Documento | Conteúdo |
|---|---|
| [docs/ARQUITETURA.md](docs/ARQUITETURA.md) | Arquitetura, estrutura de pastas, autenticação, segurança e LGPD, desempenho |
| [docs/BANCO_DE_DADOS.md](docs/BANCO_DE_DADOS.md) | Esquema, entidades e relacionamentos, índices e restrições |
| [docs/API.md](docs/API.md) | Todos os endpoints REST |
| [docs/MATCHING.md](docs/MATCHING.md) | Algoritmo, pesos, normalização, modelo semântico, embeddings, limitações e equidade |
| [docs/VERIFICACAO_EMPRESAS.md](docs/VERIFICACAO_EMPRESAS.md) | BrasilAPI, QSA e fluxo de aprovação manual |
| [docs/SUPABASE.md](docs/SUPABASE.md) | Guia do Supabase: criação do projeto, conexão, Storage, políticas e verificação |
| [docs/Documentacao_Tecnica_Appliety_v1.0.0.pdf](docs/Documentacao_Tecnica_Appliety_v1.0.0.pdf) | Documentação técnica da entrega (Code Freeze), com testes e evidências |
| [docs/CREDITOS_IMAGENS.md](docs/CREDITOS_IMAGENS.md) | Créditos das fotos usadas nos dados de demonstração |

## Pré-requisitos

- Python 3.12+ (testado com 3.13) e Node.js 20+ (testado com 22).
- Um projeto Supabase próprio, com as credenciais em `backend/.env` (veja [docs/SUPABASE.md](docs/SUPABASE.md)).
- ~1 GB livre em disco para o PyTorch (CPU) e o modelo de linguagem (baixado automaticamente na primeira execução).

## Instalação

### 1. Variáveis de ambiente

```powershell
Copy-Item backend/.env.example backend/.env
```

```powershell
Copy-Item frontend/.env.example frontend/.env
```

Preencha `backend/.env` com os dados do seu projeto Supabase (os nomes e a finalidade de cada variável estão
comentados no `.env.example`). O Django valida as variáveis ao iniciar e informa qual está faltando ou
inválida — sem nunca exibir valores. Os arquivos `.env` estão no `.gitignore`.

### 2. Backend

```powershell
cd backend
```

```powershell
python -m venv .venv
```

```powershell
.venv\Scripts\python -m pip install torch --index-url https://download.pytorch.org/whl/cpu
```

```powershell
.venv\Scripts\python -m pip install -r requirements.txt
```

```powershell
.venv\Scripts\python manage.py migrate
```

```powershell
.venv\Scripts\python manage.py setup_storage
```

```powershell
.venv\Scripts\python manage.py check_supabase
```

`migrate` cria todas as tabelas, habilita o pgvector, carrega a taxonomia de habilidades e ativa o Row Level
Security em todas as tabelas. `setup_storage` cria/atualiza os buckets. `check_supabase` testa banco, pgvector,
RLS, upload, download, bloqueio de acesso público a arquivos privados e URLs assinadas.

> No Windows, se acentos aparecerem trocados no terminal, rode `$env:PYTHONIOENCODING="utf-8"` antes.

### 3. Dados de demonstração (opcional)

```powershell
.venv\Scripts\python manage.py setup_demo_accounts
```

Idempotente (pode rodar várias vezes) e bloqueado quando `DJANGO_ENV=production`. Cria 6 candidatos, 4 empresas
**fictícias** (marcadas como demonstração, com documentos fictícios "sem valor"), vagas, publicações, conexões,
mensagens, candidaturas, notificações e as recomendações calculadas pelo algoritmo real.

| Conta | E-mail | Senha |
|---|---|---|
| Administrador | valor de `DEMO_ADMIN_EMAIL` | `DEMO_ADMIN_PASSWORD` |
| Candidatos | `ana.souza@demo.appliety.local`, `bruno.lima@…`, `carla.mendes@…`, `diego.santos@…`, `elisa.rocha@…`, `felipe.araujo@…` | `DEMO_USER_PASSWORD` |
| Empresas | `rh@nuvemazul.demo.appliety.local`, `talentos@dataviva.demo.appliety.local`, `contato@pixel.demo.appliety.local`, `rh@rotacerta.demo.appliety.local` | `DEMO_USER_PASSWORD` |

### 4. Frontend

```powershell
cd frontend
```

```powershell
npm install
```

## Executar

Em dois terminais:

```powershell
backend\.venv\Scripts\python backend\manage.py runserver 127.0.0.1:8000
```

```powershell
npm --prefix frontend run dev
```

Acesse <http://localhost:5173>. Com o backend de e-mail de console (`EMAIL_BACKEND=django.core.mail.backends.console.EmailBackend`),
os e-mails de confirmação e de redefinição de senha aparecem no terminal do Django com links funcionais.
Para usar SMTP real, altere apenas o `.env` (`EMAIL_BACKEND=django.core.mail.backends.smtp.EmailBackend` e os campos `EMAIL_*`).

### Recomendações em segundo plano

As recomendações são recalculadas automaticamente por uma *thread* do próprio Django logo após cada alteração
de perfil ou vaga (fila persistente `matching_matchingtask`). Para processar a fila fora do servidor web — por
exemplo após reiniciar, ou num agendador — use:

```powershell
backend\.venv\Scripts\python backend\manage.py process_matching
```

`--rebuild` recalcula tudo; `--watch` mantém o processamento contínuo.

## Testes

```powershell
cd backend
```

```powershell
.venv\Scripts\python -m pytest
```

```powershell
npm --prefix ..\frontend test
```

Os testes do backend usam um banco temporário `appliety_test` no mesmo servidor PostgreSQL (criado e reutilizado
pelo pytest-django; os dados reais não são tocados), Storage em memória e o modelo semântico real. Os testes
marcados com `supabase` exercitam o Supabase real (banco, pgvector, RLS e Storage) e limpam o que criam.
Use `-m "not supabase"` para pulá-los.

## Estrutura

```
backend/
  config/            settings (validação do .env), urls, settings_test
  apps/
    core/            taxonomia de habilidades, Storage, permissões, paginação, comandos (setup_storage, check_supabase, setup_demo_accounts)
    accounts/        usuário, tokens de e-mail/senha, autenticação
    profiles/        perfil do candidato, seções, CV, regras de visibilidade
    companies/       perfil da empresa, verificação (BrasilAPI, QSA, documentos, revisões)
    jobs/            vagas, habilidades da vaga, vagas salvas, candidaturas e histórico
    matching/        embeddings, pontuação, motor, fila, recomendações
    social/          publicações, curtidas, comentários, conexões
    messaging/       conversas e mensagens
    notifications/   notificações
    moderation/      denúncias, painel administrativo, exportações PDF/Excel, auditoria
  templates/emails/  e-mails HTML + texto
frontend/
  src/
    auth/            contexto de sessão e guardas de rota
    components/      ui (design system), layout, jobs, match, feed, profile, moderation
    pages/           landing, auth, feed, jobs, applications, profile, company, connections, messages,
                     notifications, settings, recruiter, admin, info
    lib/             cliente da API, formatação, opções, hooks
    types/           tipos TypeScript espelhando os serializers
```

## O que foi feito automaticamente × o que depende de você

**Feito e verificado nesta configuração:** conexão com o Supabase PostgreSQL, migrações, pgvector, taxonomia de habilidades,
RLS em todas as tabelas, criação dos buckets, upload/download/URLs assinadas e bloqueio de acesso público a arquivos privados,
dados de demonstração e recomendações calculadas (detalhes em [docs/SUPABASE.md](docs/SUPABASE.md)).

**Depende de você:**

1. **Gerar um `DJANGO_SECRET_KEY` real** — o `backend/.env` ainda usa o texto de exemplo. Gere com
   `python -c "from django.core.management.utils import get_random_secret_key as g; print(g())"` e cole no `.env`
   (sessões abertas serão encerradas).
2. **Senhas de demonstração** — `DEMO_ADMIN_PASSWORD` e `DEMO_USER_PASSWORD` ainda estão com o texto de exemplo. Elas só são
   aplicadas quando a conta é criada; para trocar as contas já existentes use `manage.py changepassword <e-mail>`.
3. **SMTP real** (quando quiser): altere `EMAIL_BACKEND` e os campos `EMAIL_*`/`DEFAULT_FROM_EMAIL` no `.env`.
4. **Região do Supabase**: a latência medida (~250 ms por consulta) deixa as páginas mais lentas do que o necessário; um projeto
   em `sa-east-1` (São Paulo) resolve trocando apenas o `.env`.
5. **Logotipos de terceiros na página inicial**: a faixa "A confiança de grandes empresas" (Google, Microsoft, Meta…) segue o
   Figma, mas sugere parceria. Antes de qualquer publicação real, substitua por parceiros reais ou remova.

## Limitações conhecidas

* O matching é uma recomendação explicável; pesos e limiares são valores iniciais a calibrar (ver [docs/MATCHING.md](docs/MATCHING.md)).
* Mensagens usam *polling* (5 s na conversa aberta), não WebSocket.
* Compartilhamento (repost) de publicações não foi implementado.
* O ESLint mostra 14 avisos de *fast refresh* (arquivos que exportam componentes e funções juntos); eles só afetam o
  recarregamento rápido em desenvolvimento, não o funcionamento.
* A verificação de empresas depende de análise humana por design; a BrasilAPI é apenas evidência preliminar.
