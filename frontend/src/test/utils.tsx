import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '@/auth/AuthContext'
import { ToastProvider } from '@/components/ui/toast'

type Handler = unknown | ((init?: RequestInit) => unknown)

/** Mocks window.fetch with a route table: { 'GET /auth/me/': body | (init) => body | Response }. */
export function mockApi(routes: Record<string, Handler>) {
  const calls: { method: string; path: string; init?: RequestInit }[] = []
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input))
    const method = init?.method ?? 'GET'
    const path = url.pathname.replace(/^\/api/, '')
    calls.push({ method, path, init })
    const handler = routes[`${method} ${path}`]
    if (handler === undefined) {
      return new Response(JSON.stringify({ detail: 'not mocked' }), { status: 404, headers: { 'content-type': 'application/json' } })
    }
    const body = typeof handler === 'function' ? (handler as (i?: RequestInit) => unknown)(init) : handler
    if (body instanceof Response) return body
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
  }) as unknown as typeof fetch
  return calls
}

export function jsonError(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

export function renderApp(ui: ReactElement, { route = '/', path = '*' } = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[route]}>
        <AuthProvider>
          <ToastProvider>
            <Routes>
              <Route path={path} element={ui} />
              <Route path="/entrar" element={<p>pagina de login</p>} />
              <Route path="/feed" element={<p>pagina do feed</p>} />
            </Routes>
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}
