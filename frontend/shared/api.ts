// API client shared by the three apps. Each app talks to its own service with
// relative URLs and to the others through the public URLs from /api/meta. The
// session cookie is set on the parent domain, so `credentials: 'include'` is all
// cross-service calls need.

export type Service = 'core' | 'food' | 'coach'

export interface Meta {
  service: Service
  urls: Record<Service, string>
  login_url: string
}

let meta: Meta | null = null

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function loadMeta(): Promise<Meta> {
  if (meta) return meta
  const res = await fetch('/api/meta', { credentials: 'include' })
  if (!res.ok) throw new ApiError(res.status, 'Could not reach the server')
  meta = (await res.json()) as Meta
  return meta
}

export function getMeta(): Meta {
  if (!meta) throw new Error('loadMeta() has not finished')
  return meta
}

/** Absolute or relative URL for a path on a service. */
export function serviceUrl(service: Service, path: string): string {
  const m = getMeta()
  if (service === m.service) return path
  return m.urls[service].replace(/\/$/, '') + path
}

/** Full-page URL in another app, e.g. appUrl('food', '/month'). */
export function appUrl(service: Service, path = '/'): string {
  const m = getMeta()
  if (service === m.service) return path
  return m.urls[service].replace(/\/$/, '') + path
}

export function loginRedirect(): never {
  const m = meta
  const login = m?.login_url ?? '/auth/login'
  window.location.href = `${login}?return_to=${encodeURIComponent(window.location.href)}`
  throw new ApiError(401, 'Signing in')
}

export function logoutUrl(): string {
  return appUrl('core', '/auth/logout')
}

type Body = BodyInit | Record<string, unknown> | unknown[] | null | undefined

async function request<T>(service: Service, method: string, path: string, body?: Body): Promise<T> {
  const init: RequestInit = { method, credentials: 'include', headers: {} }
  if (body instanceof FormData || body instanceof Blob || typeof body === 'string') {
    init.body = body
  } else if (body !== undefined && body !== null) {
    init.body = JSON.stringify(body)
    ;(init.headers as Record<string, string>)['Content-Type'] = 'application/json'
  }
  const res = await fetch(serviceUrl(service, path), init)
  if (res.status === 401) loginRedirect()
  if (!res.ok) {
    let message = res.statusText || 'Request failed'
    try {
      const data = await res.json()
      if (data?.error) message = data.error
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, message)
  }
  if (res.status === 204) return undefined as T
  const text = await res.text()
  return (text ? JSON.parse(text) : undefined) as T
}

/** Calls bound to one service: api.food.get('/api/nutrition'). */
function client(service: Service) {
  return {
    get: <T>(path: string) => request<T>(service, 'GET', path),
    post: <T>(path: string, body?: Body) => request<T>(service, 'POST', path, body),
    put: <T>(path: string, body?: Body) => request<T>(service, 'PUT', path, body),
    del: <T>(path: string) => request<T>(service, 'DELETE', path),
  }
}

export const api = {
  core: client('core'),
  food: client('food'),
  coach: client('coach'),
}
