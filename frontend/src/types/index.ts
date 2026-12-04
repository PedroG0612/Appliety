// Domain types mirroring the Django REST serializers.

export type Role = 'CANDIDATE' | 'COMPANY' | 'ADMIN'
export type WorkArrangement = 'REMOTO' | 'HIBRIDO' | 'PRESENCIAL'
export type EmploymentType = 'CLT' | 'PJ' | 'MEIO_PERIODO' | 'ESTAGIO' | 'TEMPORARIO' | 'APRENDIZ' | 'FREELANCER'
export type Seniority = 'ESTAGIO' | 'JUNIOR' | 'PLENO' | 'SENIOR' | 'ESPECIALISTA'
export type VerificationStatus = 'PENDENTE' | 'EM_ANALISE' | 'APROVADA' | 'REJEITADA' | 'NECESSITA_DOCUMENTOS'
export type ApplicationStatus = 'ENVIADA' | 'EM_ANALISE' | 'EM_ANDAMENTO' | 'ENTREVISTA' | 'ACEITA' | 'RECUSADA' | 'RETIRADA'
export type JobStatus = 'RASCUNHO' | 'PUBLICADA' | 'ENCERRADA' | 'REMOVIDA'
export type Visibility = 'PUBLICO' | 'CONEXOES' | 'PRIVADO'

export interface Me {
  id: number
  email: string
  role: Role
  email_verified: boolean
  display_name: string
  avatar_url: string | null
  headline: string
  profile_id: number | null
  is_demo: boolean
  verification_status?: VerificationStatus
}

export interface Paginated<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

export interface CursorPage<T> {
  next: string | null
  previous: string | null
  results: T[]
}

// -- profiles ------------------------------------------------------------------
export interface CandidateSkill {
  id: number
  skill_id: number
  name: string
  level: string
  years: number | null
}
export interface Experience {
  id: number
  title: string
  company_name: string
  employment_type: EmploymentType | ''
  location: string
  start_date: string
  end_date: string | null
  is_current: boolean
  description: string
}
export interface Education {
  id: number
  institution: string
  level: string
  level_label: string
  field_of_study: string
  start_year: number | null
  end_year: number | null
  is_current: boolean
}
export interface Certification {
  id: number
  name: string
  issuer: string
  issued_at: string | null
  credential_url: string
}
export interface Language {
  id: number
  name: string
  proficiency: string
  proficiency_label: string
}
export interface CandidateSummary {
  id: number
  user_id: number
  full_name: string
  headline: string
  city: string
  state: string
  avatar_url: string | null
}
export interface CandidatePublic extends CandidateSummary {
  cover_url: string | null
  about: string
  professional_interests: string
  skills: CandidateSkill[]
  experiences: Experience[]
  educations: Education[]
  certifications: Certification[]
  languages: Language[]
  has_cv: boolean
  can_view_cv?: boolean
  connections_count: number
  created_at: string
}
export interface CandidateOwn extends CandidatePublic {
  career_goals: string
  preferred_categories: string[]
  preferred_work_arrangements: WorkArrangement[]
  preferred_employment_types: EmploymentType[]
  preferred_locations: string[]
  salary_expectation: number | null
  open_to_relocation: boolean
  visibility: Visibility
  open_to_recommendations: boolean
  cv_filename: string
  cv_uploaded_at: string | null
  completeness: { percent: number; missing: string[] }
}

// -- companies -------------------------------------------------------------------
export interface CompanySummary {
  id: number
  name: string
  logo_url: string | null
  industry: string
  city: string
  state: string
  is_verified: boolean
  is_demo: boolean
}
export interface CompanyPublic extends CompanySummary {
  user_id: number
  legal_name: string
  trade_name: string
  cnpj: string
  cover_url: string | null
  description: string
  website: string
  size: string
  contact_email: string
  contact_phone: string
  verification_status: VerificationStatus
  verified_at: string | null
  open_jobs_count: number
  created_at: string
}
export interface VerificationDocument {
  id: number
  kind: string
  kind_label: string
  original_name: string
  content_type: string
  size: number
  uploaded_at: string
  is_demo_placeholder: boolean
}
export interface VerificationReview {
  id: number
  action: string
  action_label: string
  from_status: string
  to_status: string
  reason: string
  created_at: string
  actor_email: string | null
}
export interface Verification {
  status: VerificationStatus
  status_label: string
  api_status: 'OK' | 'NOT_FOUND' | 'UNAVAILABLE' | 'NOT_RUN'
  automated_summary: string
  checked_at: string | null
  submitted_at: string | null
  requested_documents_note: string
  documents: VerificationDocument[]
  reviews: VerificationReview[]
}

// -- matching ------------------------------------------------------------------------
export type DimensionKey = 'skills' | 'experience' | 'education' | 'responsibilities' | 'preferences' | 'career'
export interface MatchDimension {
  key: DimensionKey
  label: string
  weight: number
  status: 'evaluated' | 'insufficient' | 'not_applicable'
  score: number | null
  level: 'forte' | 'parcial' | 'fraca' | null
  explanation: string
  details: Record<string, unknown>
}
export interface MatchBreakdown {
  algorithm_version: string
  dimensions: MatchDimension[]
}
export interface MatchInfo {
  score: number
  coverage: number
  summary: string
  breakdown?: MatchBreakdown
  computed_at?: string
}

// -- jobs ----------------------------------------------------------------------------
export interface JobLabels {
  work_arrangement: string
  seniority: string
  employment_type: string
  category: string
}
export interface JobListItem {
  id: number
  title: string
  company: CompanySummary
  city: string
  state: string
  work_arrangement: WorkArrangement
  seniority: Seniority
  employment_type: EmploymentType
  category: string
  salary_min: number | null
  salary_max: number | null
  published_at: string | null
  status: JobStatus
  is_saved: boolean
  has_applied: boolean
  match: MatchInfo | null
  labels: JobLabels
  excerpt: string
  skill_names: string[]
}
export interface JobSearchPage extends Paginated<JobListItem> {
  facets: { work_arrangement: Record<string, number> }
}
export interface JobDetail extends JobListItem {
  description: string
  responsibilities: string
  skills: { name: string; is_required: boolean }[]
  min_years_experience: number | null
  required_education_level: string
  education_field: string
  education_required: boolean
  certifications: string[]
  certifications_required: boolean
  created_at: string
  updated_at: string
}
export interface RecruiterJob extends JobDetail {
  applications_count: number
  new_applications_count: number
  moderation_note: string
}
export interface StatusHistory {
  from_status: string
  to_status: ApplicationStatus
  to_status_label: string
  note: string
  created_at: string
}
export interface CandidateApplication {
  id: number
  job: JobListItem
  status: ApplicationStatus
  status_label: string
  cover_letter: string
  cv_filename: string
  created_at: string
  updated_at: string
  history: StatusHistory[]
}
export interface RecruiterApplication {
  id: number
  job_id: number
  job_title: string
  candidate: CandidateSummary
  status: ApplicationStatus
  status_label: string
  created_at: string
  updated_at: string
  has_cv: boolean
  cv_filename: string
  match: MatchInfo | null
  top_skills: string[]
  cover_letter?: string
  history?: StatusHistory[]
}
export interface CandidateRecommendation {
  candidate: CandidateSummary
  skills: string[]
  experience_summary: string
  has_applied: boolean
  match: MatchInfo
}

// -- social ------------------------------------------------------------------------
export interface Author {
  user_id: number
  role: Role
  name: string
  avatar_url: string | null
  headline: string
  profile_id: number | null
  is_verified: boolean
}
export interface Post {
  id: number
  author: Author
  content: string
  image_url: string | null
  likes_count: number
  comments_count: number
  liked_by_me: boolean
  edited: boolean
  created_at: string
  updated_at: string
  is_mine: boolean
  /** Only on the response to creating a post with "share on LinkedIn" ticked. */
  linkedin?: LinkedInShareResult
}
export interface LinkedInShareResult {
  status: 'shared' | 'failed' | 'not_connected' | 'expired'
  detail: string
}
export interface LinkedInStatus {
  /** False when the server has no LinkedIn app configured: hide the feature. */
  available: boolean
  connected: boolean
  expired: boolean
  name: string
  expires_at: string | null
}
export interface Comment {
  id: number
  author: Author
  content: string
  edited: boolean
  created_at: string
  is_mine: boolean
}
export interface ConnectionItem {
  id: number
  status: 'PENDENTE' | 'ACEITA' | 'RECUSADA'
  direction: 'incoming' | 'outgoing'
  created_at: string
  user: CandidateSummary
}

// -- messaging / notifications ---------------------------------------------------------
export interface Conversation {
  id: number
  other: Author | null
  job: { id: number; title: string } | null
  last_message: { body: string; is_mine: boolean } | null
  last_message_at: string | null
  unread_count: number
  can_send: boolean
  blocked_reason: string
}
export interface ChatMessage {
  id: number
  body: string
  created_at: string
  sender_id: number
  is_mine: boolean
}
export interface AppNotification {
  id: number
  type: string
  title: string
  body: string
  link: string
  is_read: boolean
  created_at: string
  actor_name: string | null
  actor: Author | null
  category: NotificationCategory | 'other'
}
export type NotificationCategory = 'applications' | 'connections' | 'messages' | 'social' | 'recommendations'
export type NotificationPreferences = Record<NotificationCategory, boolean>
export interface NotificationPage extends Paginated<AppNotification> {
  counts: Record<NotificationCategory | 'all' | 'unread', number>
}
