"""Shared enumerations used by profiles, jobs and matching."""
from django.db import models


class WorkArrangement(models.TextChoices):
    REMOTE = "REMOTO", "Remoto"
    HYBRID = "HIBRIDO", "Híbrido"
    ONSITE = "PRESENCIAL", "Presencial"


class EmploymentType(models.TextChoices):
    FULL_TIME = "CLT", "Tempo integral (CLT)"
    PJ = "PJ", "PJ"
    PART_TIME = "MEIO_PERIODO", "Meio período"
    INTERNSHIP = "ESTAGIO", "Estágio"
    TEMPORARY = "TEMPORARIO", "Temporário"
    APPRENTICE = "APRENDIZ", "Jovem aprendiz"
    FREELANCE = "FREELANCER", "Freelancer"


class Seniority(models.TextChoices):
    INTERN = "ESTAGIO", "Estágio"
    JUNIOR = "JUNIOR", "Júnior"
    MID = "PLENO", "Pleno"
    SENIOR = "SENIOR", "Sênior"
    LEAD = "ESPECIALISTA", "Especialista / Liderança"


SENIORITY_ORDER = {
    Seniority.INTERN: 0,
    Seniority.JUNIOR: 1,
    Seniority.MID: 2,
    Seniority.SENIOR: 3,
    Seniority.LEAD: 4,
}


class JobCategory(models.TextChoices):
    SOFTWARE = "DESENVOLVIMENTO", "Desenvolvimento de software"
    DATA = "DADOS", "Dados e IA"
    INFRA = "INFRAESTRUTURA", "Infraestrutura e DevOps"
    SECURITY = "SEGURANCA", "Segurança da informação"
    DESIGN = "DESIGN", "Design e UX"
    PRODUCT = "PRODUTO", "Produto e projetos"
    MARKETING = "MARKETING", "Marketing"
    SALES = "VENDAS", "Vendas e comercial"
    FINANCE = "FINANCAS", "Finanças e contabilidade"
    HR = "RH", "Recursos humanos"
    ADMIN = "ADMINISTRATIVO", "Administrativo"
    SUPPORT = "SUPORTE", "Suporte e atendimento"
    ENGINEERING = "ENGENHARIA", "Engenharia"
    HEALTH = "SAUDE", "Saúde"
    EDUCATION = "EDUCACAO", "Educação"
    LOGISTICS = "LOGISTICA", "Logística"
    OTHER = "OUTROS", "Outros"


class EducationLevel(models.TextChoices):
    HIGH_SCHOOL = "MEDIO", "Ensino médio"
    TECHNICAL = "TECNICO", "Técnico"
    TECHNOLOGIST = "TECNOLOGO", "Tecnólogo"
    BACHELOR = "GRADUACAO", "Graduação"
    POSTGRAD = "POS", "Pós-graduação / MBA"
    MASTER = "MESTRADO", "Mestrado"
    DOCTORATE = "DOUTORADO", "Doutorado"


EDUCATION_ORDER = {
    EducationLevel.HIGH_SCHOOL: 0,
    EducationLevel.TECHNICAL: 1,
    EducationLevel.TECHNOLOGIST: 2,
    EducationLevel.BACHELOR: 3,
    EducationLevel.POSTGRAD: 4,
    EducationLevel.MASTER: 5,
    EducationLevel.DOCTORATE: 6,
}


class SkillLevel(models.TextChoices):
    BASIC = "BASICO", "Básico"
    INTERMEDIATE = "INTERMEDIARIO", "Intermediário"
    ADVANCED = "AVANCADO", "Avançado"
    EXPERT = "ESPECIALISTA", "Especialista"


SKILL_LEVEL_FACTOR = {
    SkillLevel.BASIC: 0.7,
    SkillLevel.INTERMEDIATE: 0.85,
    SkillLevel.ADVANCED: 1.0,
    SkillLevel.EXPERT: 1.0,
}

BR_STATES = [
    "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB",
    "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO",
]
