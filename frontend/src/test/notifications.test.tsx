import { fireEvent, screen } from '@testing-library/react'
import NotificationsPage from '@/pages/notifications/NotificationsPage'
import { mockApi, renderApp } from './utils'

const company = { user_id: 9, role: 'COMPANY', name: 'Empresa X', avatar_url: null, headline: 'Tecnologia', profile_id: 3, is_verified: true }
const notification = {
  id: 1, type: 'MESSAGE', category: 'messages', title: 'Nova mensagem de Empresa X', body: 'Podemos conversar amanhã?',
  link: '/mensagens/4', is_read: false, created_at: new Date().toISOString(), actor_name: 'Empresa X', actor: company,
}
const counts = { all: 1, unread: 1, applications: 0, connections: 0, messages: 1, social: 0, recommendations: 0 }

describe('notifications', () => {
  it('groups today, shows counts and lets the user mute a category', async () => {
    const calls = mockApi({
      'GET /auth/me/': { user: { id: 1, email: 'a@x', role: 'COMPANY', email_verified: true, display_name: 'Empresa', avatar_url: null, headline: '', profile_id: 1, is_demo: false } },
      'GET /notifications/': { count: 1, next: null, previous: null, results: [notification], counts },
      'GET /notifications/preferences/': { applications: true, connections: true, messages: true, social: true, recommendations: true },
      'PATCH /notifications/preferences/': { applications: true, connections: true, messages: false, social: true, recommendations: true },
    })
    renderApp(<NotificationsPage />, { route: '/notificacoes', path: '/notificacoes' })
    expect(await screen.findByText('Nova mensagem de Empresa X')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Hoje' })).toBeInTheDocument()
    expect(screen.getByText('1 nova notificação')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Não lidas (1)' })).toBeInTheDocument()

    const toggle = await screen.findByRole('switch', { name: 'Novas mensagens' })
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(toggle)
    expect(await screen.findByRole('switch', { name: 'Novas mensagens', checked: false })).toBeInTheDocument()
    expect(calls.some((c) => c.method === 'PATCH' && c.path === '/notifications/preferences/')).toBe(true)
  })
})
