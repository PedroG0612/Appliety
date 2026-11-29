import { fireEvent, screen, within } from '@testing-library/react'
import MyApplicationsPage from '@/pages/applications/MyApplicationsPage'
import { mockApi, renderApp } from './utils'

const company = { id: 1, name: 'Empresa X', logo_url: null, industry: '', city: '', state: '', is_verified: true, is_demo: true }
const job = (id: number, title: string) => ({
  id, title, company, city: '', state: '', work_arrangement: 'REMOTO', seniority: 'PLENO', employment_type: 'CLT', category: 'DESENVOLVIMENTO',
  salary_min: null, salary_max: null, published_at: '2026-11-01T10:00:00Z', status: 'PUBLICADA', is_saved: false, has_applied: true, match: null,
  labels: { work_arrangement: 'Remoto', seniority: 'Pleno', employment_type: 'CLT', category: 'Dev' }, excerpt: '', skill_names: [],
})
const app = (id: number, title: string, status: string, note = '') => ({
  id, job: job(id, title), status, status_label: status, cover_letter: '', cv_filename: '',
  created_at: '2026-11-20T10:00:00Z', updated_at: '2026-11-21T10:00:00Z',
  history: [
    { from_status: '', to_status: 'ENVIADA', to_status_label: 'Enviada', note: '', created_at: '2026-11-20T10:00:00Z' },
    ...(status !== 'ENVIADA' ? [{ from_status: 'ENVIADA', to_status: status, to_status_label: status, note, created_at: '2026-11-21T10:00:00Z' }] : []),
  ],
})
const candidate = { id: 1, email: 'a@x', role: 'CANDIDATE', email_verified: true, display_name: 'Ana', avatar_url: null, headline: '', profile_id: 1, is_demo: false }

describe('my applications', () => {
  it('shows counters, filters by stage and highlights the interview as the next step', async () => {
    mockApi({
      'GET /auth/me/': { user: candidate },
      'GET /profiles/me/': { completeness: { percent: 75, missing: ['Portfólio'] } },
      'GET /applications/': {
        count: 3, next: null, previous: null,
        results: [app(1, 'Dev React', 'EM_ANALISE'), app(2, 'Dev Python', 'ENTREVISTA', 'Entrevista online amanhã às 14h.'), app(3, 'Dev Go', 'RECUSADA')],
      },
    })
    renderApp(<MyApplicationsPage />, { route: '/candidaturas', path: '/candidaturas' })
    expect(await screen.findByText('3 candidaturas no total')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Entrevistas (1)' })).toBeInTheDocument()
    expect(screen.getByText('Uma nova conversa te espera.')).toBeInTheDocument()
    expect(screen.getAllByText('Entrevista online amanhã às 14h.').length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('tab', { name: 'Encerradas (1)' }))
    const list = screen.getByRole('region', { name: 'Candidaturas' })
    expect(within(list).getByText('Dev Go')).toBeInTheDocument()
    expect(within(list).queryByText('Dev React')).not.toBeInTheDocument()
  })
})
