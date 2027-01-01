import { ApiError } from './contracts'
export * from './contracts'
export const isDemo = false

export async function api<T>(path: string, csrf?: string, data?: object, key?: string): Promise<T> {
  const headers = new Headers()
  if (csrf) headers.set('X-CSRF-TOKEN', csrf)
  if (key) headers.set('Idempotency-Key', key)
  if (data && !(data instanceof URLSearchParams)) headers.set('Content-Type', 'application/json')
  try {
    const response = await fetch('/api/' + path, {
      method: csrf ? 'POST' : 'GET',
      headers,
      cache: 'no-store',
      body: data instanceof URLSearchParams ? data : JSON.stringify(data),
    })
    if (!response.ok) {
      if ((response.status === 401 || response.status === 403) && path !== 'login')
        window.dispatchEvent(new Event('expired'))
      throw new ApiError((await response.json()).code, response.status)
    }
    return response.status === 204 ? (undefined as T) : ((await response.json()) as T)
  } catch (e) {
    if (e instanceof ApiError) throw e
    throw new ApiError('UNAVAILABLE', 0)
  }
}
