from django.conf import settings
from django.db import models


class CompanySize(models.TextChoices):
    MICRO = "1-10", "1 a 10 funcionários"
    SMALL = "11-50", "11 a 50 funcionários"
    MEDIUM = "51-200", "51 a 200 funcionários"
    LARGE = "201-1000", "201 a 1.000 funcionários"
    XL = "1000+", "Mais de 1.000 funcionários"


class VerificationStatus(models.TextChoices):
    PENDING = "PENDENTE", "Pendente"
    IN_REVIEW = "EM_ANALISE", "Em análise"
    APPROVED = "APROVADA", "Aprovada"
    REJECTED = "REJEITADA", "Rejeitada"
    NEEDS_DOCUMENTS = "NECESSITA_DOCUMENTOS", "Necessita documentos"


class CompanyProfile(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="company_profile")
    name = models.CharField(max_length=120, help_text="Nome exibido na plataforma.")
    legal_name = models.CharField(max_length=200, help_text="Razão social.")
    trade_name = models.CharField(max_length=160, blank=True, help_text="Nome fantasia.")
    cnpj = models.CharField(max_length=14, unique=True, help_text="Somente dígitos.")
    representative_name = models.CharField(max_length=120, help_text="Nome de quem registrou a conta.")
    representative_role = models.CharField(max_length=80, blank=True)
    logo_path = models.CharField(max_length=255, blank=True)
    cover_path = models.CharField(max_length=255, blank=True)
    description = models.TextField(blank=True, max_length=4000)
    industry = models.CharField(max_length=80, blank=True)
    city = models.CharField(max_length=80, blank=True)
    state = models.CharField(max_length=2, blank=True)
    website = models.URLField(blank=True)
    size = models.CharField(max_length=10, choices=CompanySize.choices, blank=True)
    contact_email = models.EmailField(blank=True)
    contact_phone = models.CharField(max_length=20, blank=True)
    verification_status = models.CharField(
        max_length=22, choices=VerificationStatus.choices, default=VerificationStatus.PENDING, db_index=True
    )
    verified_at = models.DateTimeField(null=True, blank=True)
    is_demo = models.BooleanField(default=False, help_text="Empresa fictícia de demonstração.")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    OFFICIAL_FIELDS = ("legal_name", "trade_name", "cnpj")

    def __str__(self):
        return self.name

    @property
    def is_verified(self) -> bool:
        return self.verification_status == VerificationStatus.APPROVED

    @property
    def location(self) -> str:
        return ", ".join(p for p in [self.city, self.state] if p)


class CnpjLookup(models.Model):
    """Cache of BrasilAPI responses (avoids repeated calls for the same CNPJ)."""

    cnpj = models.CharField(max_length=14, unique=True)
    found = models.BooleanField()
    data = models.JSONField(default=dict)
    fetched_at = models.DateTimeField()


class CompanyVerification(models.Model):
    """One verification case per company; reopened when documents are requested."""

    company = models.OneToOneField(CompanyProfile, on_delete=models.CASCADE, related_name="verification")
    status = models.CharField(max_length=22, choices=VerificationStatus.choices, default=VerificationStatus.PENDING)
    api_status = models.CharField(
        max_length=20,
        choices=[("OK", "Consultada"), ("NOT_FOUND", "CNPJ não encontrado"), ("UNAVAILABLE", "API indisponível"), ("NOT_RUN", "Não consultada")],
        default="NOT_RUN",
    )
    api_data = models.JSONField(default=dict, blank=True, help_text="Resumo da resposta da BrasilAPI.")
    comparison = models.JSONField(default=dict, blank=True, help_text="Comparação entre dados informados e oficiais.")
    qsa_evidence = models.JSONField(default=dict, blank=True, help_text="Evidência preliminar do QSA (não é prova).")
    automated_summary = models.TextField(blank=True)
    checked_at = models.DateTimeField(null=True, blank=True)
    submitted_at = models.DateTimeField(null=True, blank=True)
    requested_documents_note = models.TextField(blank=True)
    updated_at = models.DateTimeField(auto_now=True)


class VerificationDocument(models.Model):
    class Kind(models.TextChoices):
        CONTRACT = "CONTRATO_SOCIAL", "Contrato social / estatuto"
        CNPJ_CARD = "CARTAO_CNPJ", "Cartão CNPJ"
        POWER_OF_ATTORNEY = "PROCURACAO", "Procuração / autorização"
        IDENTITY = "IDENTIDADE", "Documento de identidade do representante"
        OTHER = "OUTRO", "Outro"

    verification = models.ForeignKey(CompanyVerification, on_delete=models.CASCADE, related_name="documents")
    kind = models.CharField(max_length=20, choices=Kind.choices)
    path = models.CharField(max_length=255, help_text="Bucket privado; nunca exposto publicamente.")
    original_name = models.CharField(max_length=160)
    content_type = models.CharField(max_length=40)
    size = models.PositiveIntegerField()
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True)
    uploaded_at = models.DateTimeField(auto_now_add=True)
    is_demo_placeholder = models.BooleanField(default=False, help_text="Arquivo fictício de demonstração — não é documento real.")


class VerificationReview(models.Model):
    class Action(models.TextChoices):
        SUBMITTED = "ENVIADA", "Enviada para análise"
        AUTO_CHECK = "CONSULTA_AUTOMATICA", "Consulta automática"
        START_REVIEW = "INICIOU_ANALISE", "Análise iniciada"
        APPROVE = "APROVOU", "Aprovou"
        REJECT = "REJEITOU", "Rejeitou"
        REQUEST_DOCUMENTS = "SOLICITOU_DOCUMENTOS", "Solicitou documentos"
        DOCUMENT_UPLOADED = "DOCUMENTO_ENVIADO", "Documento enviado"

    verification = models.ForeignKey(CompanyVerification, on_delete=models.CASCADE, related_name="reviews")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    action = models.CharField(max_length=22, choices=Action.choices)
    from_status = models.CharField(max_length=22, blank=True)
    to_status = models.CharField(max_length=22, blank=True)
    reason = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
