"""Create (or update) demonstration data. Idempotent: safe to run repeatedly.

* Refuses to run when DJANGO_ENV=production.
* Passwords come from DEMO_ADMIN_PASSWORD / DEMO_USER_PASSWORD in backend/.env.
* Every company and document is fictional and flagged (is_demo / is_demo_placeholder).
* Events (applications, status changes, connections, messages) go through the real
  services, so notifications are generated exactly as in normal use.
* Match scores are computed by the real matching engine at the end — never invented.
"""
from __future__ import annotations

import io
from datetime import date

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.companies.models import CompanyProfile, CompanyVerification, VerificationDocument, VerificationReview, VerificationStatus
from apps.core.demo_avatars import DEMO_AVATAR_STYLES, DEMO_LOGO_STYLES, render_avatar, render_logo
from apps.core.demo_media import DEMO_POST_PHOTOS, DEMO_PROFILE_PHOTOS, fetch_webp
from apps.core.skills import resolve_skill
from apps.core.storage import get_storage
from apps.jobs import services as job_services
from apps.jobs.models import Application, Job
from apps.matching import engine
from apps.matching.models import MatchResult
from apps.messaging import services as msg_services
from apps.messaging.models import Message
from apps.notifications.models import Notification
from apps.notifications.services import notify
from apps.profiles.models import CandidateProfile, CandidateSkill, Certification, Education, Experience, Language
from apps.social.models import Comment, Connection, Post, PostLike

DOMAIN = "demo.appliety.local"

CANDIDATES = [
    {
        "email": f"ana.souza@{DOMAIN}", "full_name": "Ana Souza", "headline": "Desenvolvedora front-end | React e TypeScript",
        "city": "São Paulo", "state": "SP",
        "about": "Desenvolvedora front-end com 3 anos de experiência criando interfaces acessíveis e responsivas. Gosto de transformar protótipos em produtos rápidos e bem testados.",
        "interests": "Desenvolvimento web, acessibilidade, design systems e performance de aplicações React.",
        "goals": "Crescer como desenvolvedora front-end pleno em um time de produto, com foco em qualidade e acessibilidade.",
        "categories": ["DESENVOLVIMENTO", "DESIGN"], "arrangements": ["REMOTO", "HIBRIDO"], "types": ["CLT", "PJ"], "locations": ["São Paulo"],
        "salary": 7000,
        "skills": [("React", "AVANCADO", 3), ("TypeScript", "AVANCADO", 2), ("JavaScript", "AVANCADO", 3), ("HTML", "AVANCADO", 4), ("CSS", "AVANCADO", 4),
                   ("Git", "INTERMEDIARIO", 3), ("Testes automatizados", "INTERMEDIARIO", 2), ("Figma", "BASICO", 1)],
        "experiences": [
            ("Desenvolvedora front-end", "Loja Online Exemplo (fictícia)", date(2022, 3, 1), None, "Desenvolvimento de telas em React e TypeScript, criação de componentes reutilizáveis, testes com Jest e melhorias de acessibilidade e performance."),
            ("Estagiária de desenvolvimento web", "Agência Web Exemplo (fictícia)", date(2021, 2, 1), date(2022, 2, 28), "Implementação de páginas responsivas com HTML, CSS e JavaScript a partir de layouts no Figma."),
        ],
        "education": [("Universidade Exemplo", "GRADUACAO", "Análise e Desenvolvimento de Sistemas", 2019, 2022)],
        "certifications": [("Certificação Exemplo em Acessibilidade Web", "Instituto Fictício")],
        "languages": [("Inglês", "AVANCADO")],
    },
    {
        "email": f"bruno.lima@{DOMAIN}", "full_name": "Bruno Lima", "headline": "Engenheiro de software back-end | Python, Django e AWS",
        "city": "Belo Horizonte", "state": "MG",
        "about": "Engenheiro back-end com foco em APIs REST, bancos de dados relacionais e infraestrutura em nuvem.",
        "interests": "Arquitetura de software, APIs escaláveis, computação em nuvem e boas práticas de engenharia.",
        "goals": "Atuar como back-end sênior em produtos de grande escala.",
        "categories": ["DESENVOLVIMENTO", "INFRAESTRUTURA"], "arrangements": ["REMOTO"], "types": ["CLT", "PJ"], "locations": [],
        "salary": 12000,
        "skills": [("Python", "ESPECIALISTA", 6), ("Django", "AVANCADO", 5), ("PostgreSQL", "AVANCADO", 5), ("REST APIs", "AVANCADO", 5),
                   ("Docker", "AVANCADO", 4), ("AWS", "INTERMEDIARIO", 3), ("Redis", "INTERMEDIARIO", 2), ("Git", "AVANCADO", 6)],
        "experiences": [
            ("Desenvolvedor back-end pleno", "Fintech Exemplo (fictícia)", date(2021, 1, 1), None, "Projeto e manutenção de APIs REST em Django, modelagem de dados em PostgreSQL, filas com Redis e implantação com Docker na AWS."),
            ("Desenvolvedor Python júnior", "Software House Exemplo (fictícia)", date(2019, 3, 1), date(2020, 12, 31), "Integrações entre sistemas, scripts de automação e APIs com Flask."),
        ],
        "education": [("Universidade Federal Exemplo", "GRADUACAO", "Ciência da Computação", 2015, 2019)],
        "certifications": [("AWS Cloud Practitioner", "Amazon Web Services")],
        "languages": [("Inglês", "FLUENTE")],
    },
    {
        "email": f"carla.mendes@{DOMAIN}", "full_name": "Carla Mendes", "headline": "Analista de dados | SQL, Power BI e Python",
        "city": "Curitiba", "state": "PR",
        "about": "Analista de dados que gosta de transformar dados em decisões: dashboards, indicadores e análises exploratórias.",
        "interests": "Análise de dados, visualização, business intelligence e aprendizado de máquina.",
        "goals": "Evoluir para ciência de dados aplicando modelos de machine learning a problemas de negócio.",
        "categories": ["DADOS"], "arrangements": ["HIBRIDO", "REMOTO"], "types": ["CLT"], "locations": ["Curitiba", "PR"],
        "salary": None,
        "skills": [("SQL", "AVANCADO", 3), ("Power BI", "AVANCADO", 3), ("Python", "INTERMEDIARIO", 2), ("Pandas", "INTERMEDIARIO", 2),
                   ("Excel", "AVANCADO", 5), ("Estatística", "INTERMEDIARIO", 2)],
        "experiences": [
            ("Analista de dados júnior", "Varejo Exemplo (fictício)", date(2022, 6, 1), None, "Criação de dashboards em Power BI, consultas SQL para indicadores de vendas e análises exploratórias em Python com Pandas."),
        ],
        "education": [("Universidade Exemplo do Paraná", "GRADUACAO", "Estatística", 2017, 2021)],
        "certifications": [],
        "languages": [("Inglês", "INTERMEDIARIO")],
    },
    {
        "email": f"diego.santos@{DOMAIN}", "full_name": "Diego Santos", "headline": "Estudante de ADS | Java e JavaScript",
        "city": "Recife", "state": "PE",
        "about": "Estudante de Análise e Desenvolvimento de Sistemas buscando o primeiro estágio. Faço projetos pessoais em Java e JavaScript.",
        "interests": "Desenvolvimento back-end com Java, aplicações web e aprendizado contínuo.",
        "goals": "Conseguir um estágio em desenvolvimento de software para ganhar experiência profissional.",
        "categories": ["DESENVOLVIMENTO"], "arrangements": ["HIBRIDO", "PRESENCIAL", "REMOTO"], "types": ["ESTAGIO"], "locations": ["Recife"],
        "salary": None,
        "skills": [("Java", "INTERMEDIARIO", 1), ("JavaScript", "BASICO", 1), ("SQL", "BASICO", 1), ("Git", "BASICO", 1)],
        "experiences": [],
        "education": [("Faculdade Exemplo de Tecnologia", "TECNOLOGO", "Análise e Desenvolvimento de Sistemas", 2023, None)],
        "certifications": [],
        "languages": [("Inglês", "BASICO")],
    },
    {
        "email": f"elisa.rocha@{DOMAIN}", "full_name": "Elisa Rocha", "headline": "Product designer | UX/UI",
        "city": "Rio de Janeiro", "state": "RJ",
        "about": "Designer de produto com experiência em pesquisa com usuários, prototipação e design systems.",
        "interests": "Experiência do usuário, pesquisa, acessibilidade e design de interfaces.",
        "goals": "Liderar iniciativas de UX em produtos digitais com impacto social.",
        "categories": ["DESIGN", "PRODUTO"], "arrangements": ["REMOTO"], "types": ["CLT", "PJ"], "locations": [],
        "salary": 9000,
        "skills": [("UX Design", "AVANCADO", 4), ("UI Design", "AVANCADO", 4), ("Figma", "ESPECIALISTA", 4), ("HTML", "INTERMEDIARIO", 2), ("CSS", "INTERMEDIARIO", 2)],
        "experiences": [
            ("Product designer", "Startup de Educação Exemplo (fictícia)", date(2020, 8, 1), None, "Pesquisa com usuários, testes de usabilidade, protótipos no Figma e manutenção do design system."),
        ],
        "education": [("Escola Exemplo de Design", "GRADUACAO", "Design Digital", 2016, 2020)],
        "certifications": [], "languages": [("Inglês", "AVANCADO"), ("Espanhol", "INTERMEDIARIO")],
    },
    {
        "email": f"felipe.araujo@{DOMAIN}", "full_name": "Felipe Araújo", "headline": "Analista de infraestrutura | Linux e DevOps",
        "city": "Porto Alegre", "state": "RS",
        "about": "Profissional de infraestrutura migrando para DevOps. Perfil com privacidade restrita para demonstrar as configurações de visibilidade.",
        "interests": "DevOps, automação de infraestrutura e confiabilidade de sistemas.",
        "goals": "Atuar como engenheiro DevOps.",
        "categories": ["INFRAESTRUTURA"], "arrangements": ["HIBRIDO"], "types": ["CLT"], "locations": ["Porto Alegre"],
        "salary": None, "visibility": CandidateProfile.Visibility.CONNECTIONS, "open_to_recommendations": False,
        "skills": [("Linux", "AVANCADO", 4), ("Redes de computadores", "AVANCADO", 4), ("Docker", "INTERMEDIARIO", 2), ("CI/CD", "BASICO", 1)],
        "experiences": [
            ("Analista de suporte e infraestrutura", "Hospital Exemplo (fictício)", date(2021, 1, 1), None, "Administração de servidores Linux, redes, monitoramento e automação de rotinas com shell script."),
        ],
        "education": [("Instituto Exemplo", "TECNICO", "Redes de Computadores", 2018, 2019)],
        "certifications": [], "languages": [],
    },
]

COMPANIES = [
    {
        "email": f"rh@nuvemazul.{DOMAIN}", "name": "Nuvem Azul Tecnologia (Demo)", "legal_name": "Nuvem Azul Tecnologia Ltda (fictícia)",
        "cnpj": "73581924000150", "representative": "Marina Costa", "role": "Head de Pessoas", "industry": "Tecnologia", "size": "51-200",
        "city": "São Paulo", "state": "SP", "status": VerificationStatus.APPROVED,
        "description": "Empresa FICTÍCIA de demonstração. Desenvolve plataformas web e mobile para o varejo, com times remotos em todo o Brasil.",
    },
    {
        "email": f"talentos@dataviva.{DOMAIN}", "name": "DataViva Analytics (Demo)", "legal_name": "DataViva Analytics S.A. (fictícia)",
        "cnpj": "41297635000108", "representative": "Rafael Nunes", "role": "Diretor de Dados", "industry": "Dados e consultoria", "size": "11-50",
        "city": "Curitiba", "state": "PR", "status": VerificationStatus.APPROVED,
        "description": "Empresa FICTÍCIA de demonstração. Consultoria de dados e inteligência de negócios.",
    },
    {
        "email": f"contato@pixel.{DOMAIN}", "name": "Estúdio Pixel Design (Demo)", "legal_name": "Estúdio Pixel Design Ltda (fictícia)",
        "cnpj": "58216470000117", "representative": "Juliana Prado", "role": "Sócia", "industry": "Design", "size": "1-10",
        "city": "Rio de Janeiro", "state": "RJ", "status": VerificationStatus.IN_REVIEW,
        "description": "Empresa FICTÍCIA de demonstração. Estúdio de design de produto e experiência do usuário.",
    },
    {
        "email": f"rh@rotacerta.{DOMAIN}", "name": "Rota Certa Logística (Demo)", "legal_name": "Rota Certa Logística Ltda (fictícia)",
        "cnpj": "62734158000196", "representative": "Carlos Teixeira", "role": "Gerente de RH", "industry": "Logística", "size": "201-1000",
        "city": "Porto Alegre", "state": "RS", "status": VerificationStatus.NEEDS_DOCUMENTS,
        "description": "Empresa FICTÍCIA de demonstração. Operações logísticas e transporte na região Sul.",
    },
]

JOBS = [
    {"company": 0, "title": "Desenvolvedor(a) front-end React", "category": "DESENVOLVIMENTO", "seniority": "PLENO", "employment_type": "CLT",
     "work_arrangement": "REMOTO", "city": "", "state": "", "salary": (7000, 10000),
     "description": "Vaga FICTÍCIA de demonstração. Buscamos uma pessoa desenvolvedora front-end para evoluir nossa plataforma de e-commerce, trabalhando junto a design e produto.",
     "responsibilities": "Desenvolver interfaces em React e TypeScript; criar componentes reutilizáveis do design system; garantir acessibilidade e performance; escrever testes automatizados; participar de revisões de código.",
     "skills": [("React", True), ("TypeScript", True), ("CSS", True), ("Testes automatizados", False), ("Next.js", False)]},
    {"company": 0, "title": "Engenheiro(a) de software back-end Python", "category": "DESENVOLVIMENTO", "seniority": "SENIOR", "employment_type": "CLT",
     "work_arrangement": "HIBRIDO", "city": "São Paulo", "state": "SP", "salary": (12000, 16000), "min_years": 5,
     "description": "Vaga FICTÍCIA de demonstração. Time de plataforma responsável pelas APIs que atendem milhões de pedidos por mês.",
     "responsibilities": "Projetar e manter APIs REST em Python e Django; modelar bancos PostgreSQL; implantar serviços com Docker na AWS; monitorar desempenho e mentorar pessoas desenvolvedoras.",
     "skills": [("Python", True), ("Django", True), ("PostgreSQL", True), ("Docker", True), ("AWS", False), ("Kubernetes", False)],
     "certifications": ["AWS Cloud Practitioner"]},
    {"company": 0, "title": "Estágio em desenvolvimento de software", "category": "DESENVOLVIMENTO", "seniority": "ESTAGIO", "employment_type": "ESTAGIO",
     "work_arrangement": "HIBRIDO", "city": "Recife", "state": "PE", "salary": (1800, 2200),
     "description": "Vaga FICTÍCIA de demonstração. Programa de estágio para estudantes de tecnologia, com mentoria e trilha de aprendizado.",
     "responsibilities": "Apoiar o desenvolvimento de funcionalidades em Java; corrigir bugs; escrever testes; aprender boas práticas com o time.",
     "skills": [("Java", True), ("Git", False), ("SQL", False)],
     "education_level": "TECNOLOGO", "education_field": "Computação ou Análise e Desenvolvimento de Sistemas"},
    {"company": 1, "title": "Analista de dados júnior", "category": "DADOS", "seniority": "JUNIOR", "employment_type": "CLT",
     "work_arrangement": "HIBRIDO", "city": "Curitiba", "state": "PR", "salary": (4500, 6000),
     "description": "Vaga FICTÍCIA de demonstração. Apoie clientes de varejo com indicadores e dashboards.",
     "responsibilities": "Construir dashboards em Power BI; escrever consultas SQL; realizar análises exploratórias; apresentar resultados para áreas de negócio.",
     "skills": [("SQL", True), ("Power BI", True), ("Excel", False), ("Python", False)]},
    {"company": 1, "title": "Cientista de dados pleno", "category": "DADOS", "seniority": "PLENO", "employment_type": "PJ",
     "work_arrangement": "REMOTO", "city": "", "state": "", "salary": (10000, 14000),
     "description": "Vaga FICTÍCIA de demonstração. Desenvolva modelos preditivos para demanda e churn.",
     "responsibilities": "Criar modelos de machine learning em Python; preparar dados com Pandas e SQL; avaliar e monitorar modelos em produção.",
     "skills": [("Python", True), ("Machine Learning", True), ("SQL", True), ("Pandas", True), ("Estatística", False)],
     "education_level": "GRADUACAO", "education_field": "Estatística, Matemática ou Computação"},
    {"company": 2, "title": "Product designer (UX/UI)", "category": "DESIGN", "seniority": "PLENO", "employment_type": "PJ",
     "work_arrangement": "REMOTO", "city": "", "state": "", "salary": None,
     "description": "Vaga FICTÍCIA de demonstração. Projetos de produto digital para clientes de educação e saúde.",
     "responsibilities": "Conduzir pesquisas com usuários; criar fluxos, wireframes e protótipos no Figma; manter design system; testar usabilidade.",
     "skills": [("Figma", True), ("UX Design", True), ("UI Design", True), ("HTML", False)]},
    {"company": 3, "title": "Analista de suporte técnico", "category": "SUPORTE", "seniority": "JUNIOR", "employment_type": "CLT",
     "work_arrangement": "PRESENCIAL", "city": "Porto Alegre", "state": "RS", "salary": (3000, 3800), "draft": True,
     "description": "Vaga FICTÍCIA de demonstração (rascunho). Suporte a usuários internos e manutenção de equipamentos.",
     "responsibilities": "Atender chamados de TI; configurar computadores e redes; documentar soluções.",
     "skills": [("Suporte técnico", True), ("Redes de computadores", True), ("Linux", False)]},
]

POSTS = [
    (f"ana.souza@{DOMAIN}", "Terminei hoje uma auditoria de acessibilidade no nosso checkout: contraste, navegação por teclado e leitores de tela. Pequenos ajustes, grande diferença para quem usa tecnologia assistiva. ♿️"),
    (f"bruno.lima@{DOMAIN}", "Dica rápida de Django: use select_related e prefetch_related para evitar o problema de N+1 consultas. Num endpoint aqui caímos de 120 para 4 queries."),
    (f"carla.mendes@{DOMAIN}", "Publiquei um dashboard de indicadores de vendas em Power BI para estudo. O mais difícil não foi o DAX, foi entender quais perguntas o negócio realmente queria responder."),
    (f"rh@nuvemazul.{DOMAIN}", "Estamos contratando! Temos vagas para front-end, back-end e estágio. Veja os detalhes na aba de vagas. (Empresa fictícia de demonstração)"),
    (f"diego.santos@{DOMAIN}", "Primeiro projeto em Java com Spring concluído para a faculdade: uma API de biblioteca com testes. Buscando meu primeiro estágio!"),
    (f"elisa.rocha@{DOMAIN}", "Pesquisa com usuários não precisa ser cara: 5 entrevistas bem conduzidas já revelam a maior parte dos problemas de usabilidade."),
    (f"talentos@dataviva.{DOMAIN}", "Dados sem contexto viram ruído. Nosso time está crescendo — procuramos pessoas analistas de dados curiosas. (Empresa fictícia de demonstração)"),
]


class Command(BaseCommand):
    help = "Cria dados de demonstração (idempotente). Não roda em produção."

    def handle(self, *args, **options):
        if settings.APP_ENV == "production":
            raise CommandError("setup_demo_accounts não pode rodar com DJANGO_ENV=production.")
        missing = [n for n in ("DEMO_ADMIN_EMAIL", "DEMO_ADMIN_PASSWORD", "DEMO_USER_PASSWORD") if not getattr(settings, n)]
        if missing:
            raise CommandError("Defina em backend/.env: " + ", ".join(missing))
        settings.MATCHING_ASYNC = False  # compute synchronously at the end of this command
        self.storage = get_storage()
        self.stdout.write("Criando dados de demonstração…")
        admin = self._admin()
        candidates = {c["email"]: self._candidate(c) for c in CANDIDATES}
        companies = [self._company(c, admin) for c in COMPANIES]
        jobs = [self._job(j, companies) for j in JOBS]
        self._social(candidates, companies)
        self._applications(candidates, jobs)
        self._connections_and_messages(candidates, companies, jobs)
        self.stdout.write("Calculando recomendações com o algoritmo de matching (pode levar alguns minutos na primeira vez)…")
        done = engine.process_queue()
        self.stdout.write(self.style.SUCCESS(
            f"Pronto. {len(candidates)} candidatos, {len(companies)} empresas, {Job.objects.filter(company__is_demo=True).count()} vagas, "
            f"{MatchResult.objects.count()} resultados de matching ({done} tarefas processadas)."))
        self.stdout.write(f"Administrador: {settings.DEMO_ADMIN_EMAIL} · demais contas: e-mails @{DOMAIN} (senha definida em DEMO_USER_PASSWORD).")

    # -- users --------------------------------------------------------------
    def _user(self, email, role, password, **extra):
        user, created = User.objects.get_or_create(email=email.lower(), defaults={"role": role, "is_demo": True, "email_verified": True, **extra})
        if created:
            user.set_password(password)
            user.save()
        return user, created

    def _admin(self):
        user, _ = self._user(settings.DEMO_ADMIN_EMAIL, User.Role.ADMIN, settings.DEMO_ADMIN_PASSWORD, is_staff=True, is_superuser=True)
        return user

    @transaction.atomic
    def _candidate(self, data):
        user, created = self._user(data["email"], User.Role.CANDIDATE, settings.DEMO_USER_PASSWORD)
        profile, _ = CandidateProfile.objects.get_or_create(user=user, defaults={"full_name": data["full_name"]})
        self._avatar(profile, data["email"].split("@")[0])
        if not created and profile.skills.exists():
            return profile
        for key, value in {
            "full_name": data["full_name"], "headline": data["headline"], "city": data["city"], "state": data["state"], "about": data["about"],
            "professional_interests": data["interests"], "career_goals": data["goals"], "preferred_categories": data["categories"],
            "preferred_work_arrangements": data["arrangements"], "preferred_employment_types": data["types"],
            "preferred_locations": data["locations"], "salary_expectation": data["salary"],
            "visibility": data.get("visibility", CandidateProfile.Visibility.PUBLIC),
            "open_to_recommendations": data.get("open_to_recommendations", True),
        }.items():
            setattr(profile, key, value)
        profile.save()
        for name, level, years in data["skills"]:
            CandidateSkill.objects.get_or_create(profile=profile, skill=resolve_skill(name), defaults={"level": level, "years": years})
        for title, company, start, end, desc in data["experiences"]:
            Experience.objects.get_or_create(profile=profile, title=title, company_name=company, defaults={
                "start_date": start, "end_date": end, "is_current": end is None, "description": desc})
        for inst, level, field, start, end in data["education"]:
            Education.objects.get_or_create(profile=profile, institution=inst, defaults={
                "level": level, "field_of_study": field, "start_year": start, "end_year": end, "is_current": end is None})
        for name, issuer in data["certifications"]:
            Certification.objects.get_or_create(profile=profile, name=name, defaults={"issuer": issuer})
        for name, prof in data["languages"]:
            Language.objects.get_or_create(profile=profile, name=name, defaults={"proficiency": prof})
        return profile

    def _avatar(self, profile, key: str) -> None:
        """Stock profile photo (Unsplash License), falling back to the illustrated avatar.

        Replaces only an empty picture or one this command generated earlier — never a
        picture uploaded through the app.
        """
        illustrated = f"avatar/{profile.user_id}/demo-avatar.webp"
        photo_path = f"avatar/{profile.user_id}/demo-photo.webp"
        if profile.avatar_path not in ("", illustrated):
            return
        photo = DEMO_PROFILE_PHOTOS.get(key)
        data, path = None, illustrated
        if photo is not None:
            try:
                data, path = fetch_webp(photo, 480, 480, crop="faces"), photo_path
            except Exception as exc:  # network issues must not break the demo setup
                self.stdout.write(self.style.WARNING(f"Foto de {key} indisponível ({type(exc).__name__}); usando ilustração."))
        if data is None:
            if profile.avatar_path == illustrated or key not in DEMO_AVATAR_STYLES:
                return
            data = render_avatar(DEMO_AVATAR_STYLES[key])
        self.storage.upload(settings.SUPABASE_BUCKET_PUBLIC, path, data, "image/webp")
        # .update() skips the post_save signal: a picture does not change compatibility scores.
        CandidateProfile.objects.filter(pk=profile.pk).update(avatar_path=path)
        if profile.avatar_path and profile.avatar_path != path:
            self.storage.delete(settings.SUPABASE_BUCKET_PUBLIC, profile.avatar_path)
        profile.avatar_path = path

    # -- companies + verification --------------------------------------------------------
    def _logo(self, company, email: str) -> None:
        """Illustrated demo logo. Replaces only an empty logo or one generated by an earlier
        version of this command — never a logo uploaded through the app."""
        style = DEMO_LOGO_STYLES.get(email.split("@")[1].split(".")[0])
        generated = {f"logo/{company.user_id}/{name}" for name in ("demo-logo.webp", "demo-logo-v2.webp")}
        path = f"logo/{company.user_id}/demo-logo-v3.webp"
        if style is None or (company.logo_path and company.logo_path not in generated):
            return
        self.storage.upload(settings.SUPABASE_BUCKET_PUBLIC, path, render_logo(style), "image/webp")
        CompanyProfile.objects.filter(pk=company.pk).update(logo_path=path)
        company.logo_path = path
        for old in generated:
            self.storage.delete(settings.SUPABASE_BUCKET_PUBLIC, old)

    def _post_image(self, post) -> None:
        """Attach a stock photo to a demo post that has no image yet."""
        if post.image_path:
            return
        local, domain = post.author.email.split("@")
        photo = DEMO_POST_PHOTOS.get(local) or DEMO_POST_PHOTOS.get(f"{local}@{domain.split('.')[0]}")
        if photo is None:
            return
        try:
            data = fetch_webp(photo, 1200, 750)
        except Exception as exc:
            self.stdout.write(self.style.WARNING(f"Imagem da publicação {post.pk} indisponível ({type(exc).__name__})."))
            return
        path = f"post/{post.author_id}/demo-post-{post.pk}.webp"
        self.storage.upload(settings.SUPABASE_BUCKET_PUBLIC, path, data, "image/webp")
        Post.objects.filter(pk=post.pk).update(image_path=path)
        post.image_path = path

    def _placeholder_pdf(self, company_name: str) -> bytes:
        from reportlab.lib.pagesizes import A4
        from reportlab.pdfgen import canvas

        buf = io.BytesIO()
        c = canvas.Canvas(buf, pagesize=A4)
        c.setFont("Helvetica-Bold", 20)
        c.drawString(60, 760, "DOCUMENTO FICTÍCIO DE DEMONSTRAÇÃO")
        c.setFont("Helvetica", 13)
        c.drawString(60, 730, f"Empresa fictícia: {company_name}")
        c.drawString(60, 710, "Este arquivo NÃO é um documento real e NÃO tem valor legal.")
        c.drawString(60, 690, "Gerado automaticamente por setup_demo_accounts (Appliety).")
        c.save()
        return buf.getvalue()

    @transaction.atomic
    def _company(self, data, admin):
        user, _ = self._user(data["email"], User.Role.COMPANY, settings.DEMO_USER_PASSWORD)
        company, created = CompanyProfile.objects.get_or_create(user=user, defaults={
            "name": data["name"], "legal_name": data["legal_name"], "trade_name": data["name"], "cnpj": data["cnpj"],
            "representative_name": data["representative"], "representative_role": data["role"], "industry": data["industry"],
            "size": data["size"], "city": data["city"], "state": data["state"], "description": data["description"],
            "contact_email": data["email"], "is_demo": True,
        })
        self._logo(company, data["email"])
        verification, v_created = CompanyVerification.objects.get_or_create(company=company)
        if v_created or not verification.reviews.exists():
            verification.api_status = "NOT_RUN"
            verification.automated_summary = "Empresa fictícia de demonstração: a BrasilAPI não foi consultada e o CNPJ não pertence a uma empresa real."
            verification.submitted_at = timezone.now()
            verification.save()
            VerificationReview.objects.create(verification=verification, action=VerificationReview.Action.SUBMITTED,
                                              to_status=VerificationStatus.PENDING, reason="Cadastro de demonstração")
            status = data["status"]
            if status in (VerificationStatus.IN_REVIEW, VerificationStatus.APPROVED):
                path = f"verification/{user.id}/demo-placeholder.pdf"
                pdf = self._placeholder_pdf(data["name"])
                self.storage.upload(settings.SUPABASE_BUCKET_PRIVATE, path, pdf, "application/pdf")
                VerificationDocument.objects.create(
                    verification=verification, kind=VerificationDocument.Kind.CNPJ_CARD, path=path,
                    original_name="documento-ficticio-demonstracao.pdf", content_type="application/pdf", size=len(pdf),
                    uploaded_by=user, is_demo_placeholder=True,
                )
            reason = {
                VerificationStatus.APPROVED: "Aprovação de DEMONSTRAÇÃO: empresa fictícia criada por setup_demo_accounts (não é uma verificação real).",
                VerificationStatus.IN_REVIEW: "Exemplo de empresa em análise (fictícia).",
                VerificationStatus.NEEDS_DOCUMENTS: "Exemplo: envie o contrato social ou o cartão CNPJ (empresa fictícia).",
            }[status]
            verification.status = company.verification_status = status
            if status == VerificationStatus.NEEDS_DOCUMENTS:
                verification.requested_documents_note = reason
            company.verified_at = timezone.now() if status == VerificationStatus.APPROVED else None
            verification.save()
            company.save(update_fields=["verification_status", "verified_at"])
            action = {VerificationStatus.APPROVED: VerificationReview.Action.APPROVE, VerificationStatus.IN_REVIEW: VerificationReview.Action.START_REVIEW,
                      VerificationStatus.NEEDS_DOCUMENTS: VerificationReview.Action.REQUEST_DOCUMENTS}[status]
            VerificationReview.objects.create(verification=verification, actor=admin, action=action,
                                              from_status=VerificationStatus.PENDING, to_status=status, reason=reason)
            notify(user, Notification.Type.VERIFICATION, "Atualização da verificação", reason, "/empresa/verificacao")
        return company

    # -- jobs ------------------------------------------------------------------------------
    def _job(self, data, companies):
        company = companies[data["company"]]
        job = Job.objects.filter(company=company, title=data["title"]).first()
        if job:
            return job
        salary = data.get("salary") or (None, None)
        job = job_services.save_job(company, {
            "title": data["title"], "description": data["description"], "responsibilities": data["responsibilities"],
            "category": data["category"], "seniority": data["seniority"], "employment_type": data["employment_type"],
            "work_arrangement": data["work_arrangement"], "city": data["city"], "state": data["state"],
            "salary_min": salary[0], "salary_max": salary[1], "min_years_experience": data.get("min_years"),
            "required_education_level": data.get("education_level", ""), "education_field": data.get("education_field", ""),
            "certifications": data.get("certifications", []),
        }, [{"name": n, "is_required": r} for n, r in data["skills"]])
        if not data.get("draft"):
            job.status = Job.Status.PUBLISHED
            job.published_at = timezone.now()
            job.save(update_fields=["status", "published_at", "updated_at"])
        return job

    # -- social --------------------------------------------------------------------------------
    def _social(self, candidates, companies):
        users = {u.email: u for u in User.objects.filter(is_demo=True)}
        posts = []
        for email, content in POSTS:
            post, _ = Post.objects.get_or_create(author=users[email], content=content)
            self._post_image(post)
            posts.append(post)
        likes = [(1, f"ana.souza@{DOMAIN}"), (0, f"bruno.lima@{DOMAIN}"), (0, f"elisa.rocha@{DOMAIN}"), (2, f"ana.souza@{DOMAIN}"),
                 (4, f"ana.souza@{DOMAIN}"), (3, f"diego.santos@{DOMAIN}")]
        for idx, email in likes:
            _, created = PostLike.objects.get_or_create(post=posts[idx], user=users[email])
            if created:
                Post.objects.filter(pk=posts[idx].pk).update(likes_count=PostLike.objects.filter(post=posts[idx]).count())
                notify(posts[idx].author, Notification.Type.POST_LIKE, f"{users[email].display_name} curtiu sua publicação",
                       posts[idx].content[:120], f"/publicacoes/{posts[idx].id}", actor=users[email])
        comments = [(1, f"carla.mendes@{DOMAIN}", "Ótima dica! Vou aplicar nos meus scripts de análise também."),
                    (4, f"bruno.lima@{DOMAIN}", "Parabéns, Diego! Projetos assim contam muito no começo da carreira."),
                    (0, f"elisa.rocha@{DOMAIN}", "Acessibilidade precisa estar no processo desde o design. Excelente trabalho!")]
        for idx, email, text in comments:
            _, created = Comment.objects.get_or_create(post=posts[idx], author=users[email], content=text)
            if created:
                Post.objects.filter(pk=posts[idx].pk).update(comments_count=Comment.objects.filter(post=posts[idx]).count())
                notify(posts[idx].author, Notification.Type.POST_COMMENT, f"{users[email].display_name} comentou sua publicação",
                       text, f"/publicacoes/{posts[idx].id}", actor=users[email])

    def _applications(self, candidates, jobs):
        plan = [
            (f"ana.souza@{DOMAIN}", 0, [Application.Status.UNDER_REVIEW]),
            (f"bruno.lima@{DOMAIN}", 1, [Application.Status.UNDER_REVIEW, Application.Status.INTERVIEW]),
            (f"carla.mendes@{DOMAIN}", 3, []),
            (f"diego.santos@{DOMAIN}", 2, []),
        ]
        for email, job_idx, steps in plan:
            profile = candidates[email]
            job = Job.objects.select_related("company__user").get(pk=jobs[job_idx].pk)
            if Application.objects.filter(job=job, candidate=profile).exists():
                continue
            app = job_services.apply(job, profile, "Candidatura de demonstração.")
            for st in steps:
                job_services.change_status(app, st, job.company.user, "Etapa de demonstração")

    def _connections_and_messages(self, candidates, companies, jobs):
        u = {email: p.user for email, p in candidates.items()}
        pairs = [(f"ana.souza@{DOMAIN}", f"bruno.lima@{DOMAIN}", True), (f"ana.souza@{DOMAIN}", f"carla.mendes@{DOMAIN}", True),
                 (f"elisa.rocha@{DOMAIN}", f"carla.mendes@{DOMAIN}", True), (f"diego.santos@{DOMAIN}", f"ana.souza@{DOMAIN}", False)]
        for a, b, accepted in pairs:
            key = Connection.make_pair_key(u[a].id, u[b].id)
            if Connection.objects.filter(pair_key=key).exists():
                continue
            conn = Connection.objects.create(requester=u[a], addressee=u[b], pair_key=key)
            notify(u[b], Notification.Type.CONNECTION_REQUEST, f"{u[a].display_name} quer se conectar com você", "", "/conexoes?aba=recebidos", actor=u[a])
            if accepted:
                conn.status, conn.responded_at = Connection.Status.ACCEPTED, timezone.now()
                conn.save()
                notify(u[a], Notification.Type.CONNECTION_ACCEPTED, f"{u[b].display_name} aceitou sua conexão", "", f"/perfil/{candidates[b].id}", actor=u[b])
        conversations = [
            (u[f"ana.souza@{DOMAIN}"], u[f"bruno.lima@{DOMAIN}"], None,
             ["Oi Bruno! Vi seu post sobre N+1. Você usa Django Debug Toolbar para encontrar essas consultas?",
              "Oi Ana! Uso sim, e também o assertNumQueries nos testes para não deixar regressões passarem."]),
            (companies[0].user, u[f"bruno.lima@{DOMAIN}"], jobs[1],
             ["Olá, Bruno! Gostamos do seu perfil para a vaga de back-end. Podemos agendar uma entrevista?",
              "Olá! Claro, tenho disponibilidade na quinta-feira à tarde."]),
        ]
        for a, b, job, texts in conversations:
            conv = msg_services.get_or_start(a, b, job)
            if Message.objects.filter(conversation=conv).exists():
                continue
            for i, text in enumerate(texts):
                msg_services.send(conv, a if i % 2 == 0 else b, text)
