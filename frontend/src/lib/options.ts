// Choice lists (values match the Django TextChoices).

export interface Option {
  value: string
  label: string
}

export const WORK_ARRANGEMENTS: Option[] = [
  { value: 'REMOTO', label: 'Remoto' },
  { value: 'HIBRIDO', label: 'Híbrido' },
  { value: 'PRESENCIAL', label: 'Presencial' },
]

export const EMPLOYMENT_TYPES: Option[] = [
  { value: 'CLT', label: 'Tempo integral (CLT)' },
  { value: 'PJ', label: 'PJ' },
  { value: 'MEIO_PERIODO', label: 'Meio período' },
  { value: 'ESTAGIO', label: 'Estágio' },
  { value: 'TEMPORARIO', label: 'Temporário' },
  { value: 'APRENDIZ', label: 'Jovem aprendiz' },
  { value: 'FREELANCER', label: 'Freelancer' },
]

export const SENIORITIES: Option[] = [
  { value: 'ESTAGIO', label: 'Estágio' },
  { value: 'JUNIOR', label: 'Júnior' },
  { value: 'PLENO', label: 'Pleno' },
  { value: 'SENIOR', label: 'Sênior' },
  { value: 'ESPECIALISTA', label: 'Especialista / Liderança' },
]

export const CATEGORIES: Option[] = [
  { value: 'DESENVOLVIMENTO', label: 'Desenvolvimento de software' },
  { value: 'DADOS', label: 'Dados e IA' },
  { value: 'INFRAESTRUTURA', label: 'Infraestrutura e DevOps' },
  { value: 'SEGURANCA', label: 'Segurança da informação' },
  { value: 'DESIGN', label: 'Design e UX' },
  { value: 'PRODUTO', label: 'Produto e projetos' },
  { value: 'MARKETING', label: 'Marketing' },
  { value: 'VENDAS', label: 'Vendas e comercial' },
  { value: 'FINANCAS', label: 'Finanças e contabilidade' },
  { value: 'RH', label: 'Recursos humanos' },
  { value: 'ADMINISTRATIVO', label: 'Administrativo' },
  { value: 'SUPORTE', label: 'Suporte e atendimento' },
  { value: 'ENGENHARIA', label: 'Engenharia' },
  { value: 'SAUDE', label: 'Saúde' },
  { value: 'EDUCACAO', label: 'Educação' },
  { value: 'LOGISTICA', label: 'Logística' },
  { value: 'OUTROS', label: 'Outros' },
]

export const EDUCATION_LEVELS: Option[] = [
  { value: 'MEDIO', label: 'Ensino médio' },
  { value: 'TECNICO', label: 'Técnico' },
  { value: 'TECNOLOGO', label: 'Tecnólogo' },
  { value: 'GRADUACAO', label: 'Graduação' },
  { value: 'POS', label: 'Pós-graduação / MBA' },
  { value: 'MESTRADO', label: 'Mestrado' },
  { value: 'DOUTORADO', label: 'Doutorado' },
]

export const SKILL_LEVELS: Option[] = [
  { value: '', label: 'Nível não informado' },
  { value: 'BASICO', label: 'Básico' },
  { value: 'INTERMEDIARIO', label: 'Intermediário' },
  { value: 'AVANCADO', label: 'Avançado' },
  { value: 'ESPECIALISTA', label: 'Especialista' },
]

export const LANGUAGE_LEVELS: Option[] = [
  { value: 'BASICO', label: 'Básico' },
  { value: 'INTERMEDIARIO', label: 'Intermediário' },
  { value: 'AVANCADO', label: 'Avançado' },
  { value: 'FLUENTE', label: 'Fluente' },
  { value: 'NATIVO', label: 'Nativo' },
]

export const COMPANY_SIZES: Option[] = [
  { value: '1-10', label: '1 a 10 funcionários' },
  { value: '11-50', label: '11 a 50 funcionários' },
  { value: '51-200', label: '51 a 200 funcionários' },
  { value: '201-1000', label: '201 a 1.000 funcionários' },
  { value: '1000+', label: 'Mais de 1.000 funcionários' },
]

export const VISIBILITY: Option[] = [
  { value: 'PUBLICO', label: 'Todos os usuários da Appliety' },
  { value: 'CONEXOES', label: 'Somente conexões e empresas com quem me candidatei' },
  { value: 'PRIVADO', label: 'Somente eu' },
]

export const POSTED_WITHIN: Option[] = [
  { value: '', label: 'Qualquer data' },
  { value: '1', label: 'Últimas 24 horas' },
  { value: '7', label: 'Última semana' },
  { value: '30', label: 'Último mês' },
]

export const APPLICATION_STATUS: Record<string, { label: string; tone: Tone }> = {
  ENVIADA: { label: 'Enviada', tone: 'neutral' },
  EM_ANALISE: { label: 'Em análise', tone: 'info' },
  EM_ANDAMENTO: { label: 'Em andamento', tone: 'info' },
  ENTREVISTA: { label: 'Entrevista', tone: 'brand' },
  ACEITA: { label: 'Aceita', tone: 'success' },
  RECUSADA: { label: 'Recusada', tone: 'danger' },
  RETIRADA: { label: 'Retirada', tone: 'muted' },
}

export const COMPANY_APPLICATION_STATUSES = ['EM_ANALISE', 'EM_ANDAMENTO', 'ENTREVISTA', 'ACEITA', 'RECUSADA'] as const

export const VERIFICATION_STATUS: Record<string, { label: string; tone: Tone }> = {
  PENDENTE: { label: 'Pendente', tone: 'warning' },
  EM_ANALISE: { label: 'Em análise', tone: 'info' },
  APROVADA: { label: 'Verificada', tone: 'success' },
  REJEITADA: { label: 'Rejeitada', tone: 'danger' },
  NECESSITA_DOCUMENTOS: { label: 'Necessita documentos', tone: 'warning' },
}

export const JOB_STATUS: Record<string, { label: string; tone: Tone }> = {
  RASCUNHO: { label: 'Rascunho', tone: 'muted' },
  PUBLICADA: { label: 'Publicada', tone: 'success' },
  ENCERRADA: { label: 'Encerrada', tone: 'neutral' },
  REMOVIDA: { label: 'Removida', tone: 'danger' },
}

export const VERIFICATION_DOCUMENT_KINDS: Option[] = [
  { value: 'CARTAO_CNPJ', label: 'Cartão CNPJ' },
  { value: 'CONTRATO_SOCIAL', label: 'Contrato social / estatuto' },
  { value: 'PROCURACAO', label: 'Procuração / autorização' },
  { value: 'IDENTIDADE', label: 'Documento de identidade do representante' },
  { value: 'OUTRO', label: 'Outro' },
]

export const REPORT_REASONS: Option[] = [
  { value: 'SPAM', label: 'Spam' },
  { value: 'OFENSIVO', label: 'Conteúdo ofensivo' },
  { value: 'FRAUDE', label: 'Fraude ou golpe' },
  { value: 'DISCRIMINACAO', label: 'Discriminação' },
  { value: 'FALSO', label: 'Informação falsa' },
  { value: 'OUTRO', label: 'Outro' },
]

export const BR_STATES = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB',
  'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
]

export type Tone = 'neutral' | 'info' | 'brand' | 'success' | 'warning' | 'danger' | 'muted'

export function labelOf(options: Option[], value: string | null | undefined): string {
  return options.find((o) => o.value === value)?.label ?? value ?? ''
}
