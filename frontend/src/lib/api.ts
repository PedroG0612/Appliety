// Thin fetch wrapper for the Django REST API.
// Session cookie auth + CSRF header; errors normalised into ApiError.

// Without VITE_API_URL: the local Django in development, same-origin /api in production builds.
const BASE = (import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:8000/api' : '/api')).replace(/\/$/, '')

export class ApiError extends Error {
  status: number
  code?: string
  fieldErrors: Record<string, string[]>

  constructor(status: number, message: string, fieldErrors: Record<string, string[]> = {}, code?: string) {
    super(message)
    this.status = status
    this.code = code
    this.fieldErrors = fieldErrors
  }
}

function readCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`))
  return match ? decodeURIComponent(match[1]) : null
}

let csrfPromise: Promise<void> | null = null
async function ensureCsrf(): Promise<void> {
  if (readCookie('csrftoken')) return
  csrfPromise ??= fetch(`${BASE}/auth/csrf/`, { credentials: 'include' }).then(() => undefined)
  await csrfPromise
  csrfPromise = null
}

type Query = Record<string, string | number | boolean | undefined | null | (string | number)[]>

export function buildUrl(path: string, query?: Query): string {
  const url = new URL(path.startsWith('http') ? path : `${BASE}${path}`, window.location.origin)
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === '') continue
      if (Array.isArray(value)) value.forEach((v) => url.searchParams.append(key, String(v)))
      else url.searchParams.set(key, String(value))
    }
  }
  return url.toString()
}

function normaliseErrors(errors: unknown): Record<string, string[]> {
  if (!errors || typeof errors !== 'object') return {}
  const out: Record<string, string[]> = {}
  for (const [k, v] of Object.entries(errors as Record<string, unknown>)) {
    out[k] = Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))) : [String(v)]
  }
  return out
}

async function request<T>(method: string, path: string, body?: unknown, query?: Query): Promise<T> {
  const unsafe = method !== 'GET'
  if (unsafe) await ensureCsrf()
  const headers: Record<string, string> = { Accept: 'application/json' }
  let payload: BodyInit | undefined
  if (body instanceof FormData) payload = body
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }
  if (unsafe) headers['X-CSRFToken'] = readCookie('csrftoken') ?? ''

  let response: Response
  try {
    response = await fetch(buildUrl(path, query), { method, headers, body: payload, credentials: 'include' })
  } catch {
    throw new ApiError(0, 'Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.')
  }
  if (response.status === 204) return undefined as T
  const isJson = response.headers.get('content-type')?.includes('application/json')
  const data = isJson ? await response.json().catch(() => null) : null
  if (!response.ok) {
    const message =
      (data && typeof data.detail === 'string' && data.detail) ||
      (response.status === 403 ? 'Você não tem permissão para esta ação.' : 'Algo deu errado. Tente novamente.')
    throw new ApiError(response.status, message, normaliseErrors(data?.errors), data?.code)
  }
  return data as T
}

export const api = {
  get: <T>(path: string, query?: Query) => request<T>('GET', path, undefined, query),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body ?? {}),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body ?? {}),
  delete: <T = void>(path: string) => request<T>('DELETE', path),
  url: buildUrl,
}

/** Download a file returned by the API (e.g. admin PDF/Excel exports). */
export async function downloadFile(path: string, filename: string): Promise<void> {
  const response = await fetch(buildUrl(path), { credentials: 'include' })
  if (!response.ok) throw new ApiError(response.status, 'Não foi possível gerar o arquivo.')
  const blob = await response.blob()
  const href = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = href
  a.download = filename
  a.click()
  URL.revokeObjectURL(href)
}
