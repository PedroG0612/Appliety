import { api, ApiError } from '@/lib/api'
import { jsonError, mockApi } from './utils'

describe('api client', () => {
  beforeEach(() => {
    document.cookie = 'csrftoken=abc123'
  })

  it('sends the CSRF header and cookies on unsafe requests', async () => {
    const calls = mockApi({ 'POST /posts/': { id: 1 } })
    await api.post('/posts/', { content: 'oi' })
    const headers = calls[0].init?.headers as Record<string, string>
    expect(headers['X-CSRFToken']).toBe('abc123')
    expect(calls[0].init?.credentials).toBe('include')
  })

  it('normalises API errors with field messages', async () => {
    mockApi({ 'POST /auth/login/': () => jsonError(400, { detail: 'E-mail ou senha incorretos.', errors: { email: ['inválido'] } }) })
    await expect(api.post('/auth/login/', {})).rejects.toMatchObject({
      status: 400, message: 'E-mail ou senha incorretos.', fieldErrors: { email: ['inválido'] },
    })
  })

  it('reports network failures as status 0', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    const err = await api.get('/jobs/').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(0)
  })
})
