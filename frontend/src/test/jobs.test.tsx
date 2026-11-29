import { screen } from '@testing-library/react'
import JobSearchPage from '@/pages/jobs/JobSearchPage'
import { mockApi, renderApp } from './utils'

const job = {
  id: 7, title: 'Desenvolvedor(a) React',
  company: { id: 1, name: 'Empresa X', logo_url: null, industry: '', city: '', state: '', is_verified: true, is_demo: true },
  city: '', state: '', work_arrangement: 'REMOTO', seniority: 'PLENO', employment_type: 'CLT', category: 'DESENVOLVIMENTO',
  salary_min: null, salary_max: null, published_at: new Date().toISOString(), status: 'PUBLICADA', is_saved: false, has_applied: true, match: null,
  labels: { work_arrangement: 'Remoto', seniority: 'Pleno', employment_type: 'CLT', category: 'Dev' },
  excerpt: 'Construa interfaces modernas.', skill_names: ['React'],
}
const candidate = { id: 1, email: 'a@x', role: 'CANDIDATE', email_verified: true, display_name: 'Ana', avatar_url: null, headline: '', profile_id: 1, is_demo: false }

describe('job search', () => {
  beforeAll(() => {
    window.IntersectionObserver = class {
      observe() {}
      disconnect() {}
      unobserve() {}
    } as unknown as typeof IntersectionObserver
    window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia
  })

  it('lists jobs from the API and never asks a logged-in applicant to register', async () => {
    mockApi({
      'GET /auth/me/': { user: candidate },
      'GET /jobs/': { count: 1, next: null, previous: null, results: [job], facets: { work_arrangement: { REMOTO: 1 } } },
      'GET /profiles/me/': { completeness: { percent: 50, missing: ['Currículo (PDF)'] } },
      'GET /applications/': { count: 0, next: null, previous: null, results: [] },
      'GET /jobs/7/': {
        ...job, description: 'Descrição', responsibilities: '', skills: [{ name: 'React', is_required: true }], min_years_experience: null,
        required_education_level: '', education_field: '', education_required: false, certifications: [], certifications_required: false,
        created_at: '', updated_at: '',
      },
    })
    renderApp(<JobSearchPage />, { route: '/vagas?vaga=7', path: '/vagas' })
    // once the session loads, a candidate lands on the recommended scope
    expect(await screen.findByRole('heading', { name: 'Vagas recomendadas' })).toBeInTheDocument()
    expect(await screen.findByText('Mostrando 1 de 1 vaga')).toBeInTheDocument()
    expect(screen.getByText('Construa interfaces modernas.')).toBeInTheDocument()
    expect(screen.getAllByText('React').length).toBeGreaterThan(0)
    // ?vaga=7 opens the job detail dialog
    expect(await screen.findByRole('dialog', { name: 'Detalhes da vaga' })).toBeInTheDocument()
    expect(screen.getAllByText('Candidatura enviada').length).toBeGreaterThan(0)
    expect(screen.queryByText(/Entrar para se candidatar/)).not.toBeInTheDocument()
  })
})
