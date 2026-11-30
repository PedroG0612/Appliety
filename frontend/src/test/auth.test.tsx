import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PublicOnly, RequireAuth } from '@/auth/guards'
import LoginPage from '@/pages/auth/LoginPage'
import { jsonError, mockApi, renderApp } from './utils'

const me = {
  id: 1, email: 'ana@x.local', role: 'CANDIDATE', email_verified: true, display_name: 'Ana',
  avatar_url: null, headline: '', profile_id: 3, is_demo: false,
}

describe('authentication', () => {
  beforeEach(() => {
    document.cookie = 'csrftoken=abc'
  })

  it('redirects anonymous users to login', async () => {
    mockApi({ 'GET /auth/me/': { user: null } })
    renderApp(<RequireAuth><p>conteudo privado</p></RequireAuth>, { route: '/candidaturas' })
    expect(await screen.findByText('pagina de login')).toBeInTheDocument()
  })

  it('blocks users with the wrong role', async () => {
    mockApi({ 'GET /auth/me/': { user: me } })
    renderApp(<RequireAuth roles={['COMPANY']}><p>painel de recrutamento</p></RequireAuth>, { route: '/recrutamento' })
    expect(await screen.findByText('pagina do feed')).toBeInTheDocument()
    expect(screen.queryByText('painel de recrutamento')).not.toBeInTheDocument()
  })

  it('logs in and goes to the feed', async () => {
    const calls = mockApi({ 'GET /auth/me/': { user: null }, 'POST /auth/login/': me })
    renderApp(<PublicOnly><LoginPage /></PublicOnly>, { route: '/login', path: '/login' })
    await userEvent.type(await screen.findByLabelText(/E-mail/), 'ana@x.local')
    await userEvent.type(screen.getByLabelText(/Senha/), 'Senha-forte-123')
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    expect(await screen.findByText('pagina do feed')).toBeInTheDocument()
    expect(calls.some((c) => c.method === 'POST' && c.path === '/auth/login/')).toBe(true)
  })

  it('shows the server error on failed login', async () => {
    mockApi({ 'GET /auth/me/': { user: null }, 'POST /auth/login/': () => jsonError(400, { detail: 'E-mail ou senha incorretos.' }) })
    renderApp(<LoginPage />, { route: '/login', path: '/login' })
    await userEvent.type(await screen.findByLabelText(/E-mail/), 'a@b.c')
    await userEvent.type(screen.getByLabelText(/Senha/), 'x')
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('E-mail ou senha incorretos.'))
  })
})
