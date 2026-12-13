import { COOKIES, clearCookie, readCookie, serializeCookie } from './cookies'
import { refreshAccessToken } from './google'

export type SessionResult = { ok: true; token: string; cookies: string[] } | { ok: false; clear: boolean }

export function tokenCookies(access: string, expiresIn: number, refresh?: string | null): string[] {
  const cookies = [
    serializeCookie(COOKIES.access, access, expiresIn),
    serializeCookie(COOKIES.exp, String(Math.floor(Date.now() / 1000) + expiresIn), expiresIn),
  ]
  if (refresh) cookies.push(serializeCookie(COOKIES.refresh, refresh, 60 * 60 * 24 * 30))
  return cookies
}

export function profileCookie(name: string, email: string): string {
  return serializeCookie(COOKIES.who, JSON.stringify({ name, email }), 60 * 60 * 24 * 30)
}

export function clearSessionCookies(): string[] {
  return [COOKIES.access, COOKIES.refresh, COOKIES.exp, COOKIES.who].map(clearCookie)
}

export function clearFlowCookies(): string[] {
  return [COOKIES.state, COOKIES.verifier, COOKIES.redirect].map(clearCookie)
}

export async function driveSession(req: Request): Promise<SessionResult> {
  const header = req.headers.get('cookie')
  const access = readCookie(header, COOKIES.access)
  const exp = Number(readCookie(header, COOKIES.exp) || 0)
  const refresh = readCookie(header, COOKIES.refresh)
  if (access && exp > Math.floor(Date.now() / 1000) + 60) return { ok: true, token: access, cookies: [] }
  if (!refresh) return { ok: false, clear: Boolean(access) }
  const next = await refreshAccessToken(refresh)
  if (!next) return { ok: false, clear: true }
  return { ok: true, token: next.accessToken, cookies: tokenCookies(next.accessToken, next.expiresIn) }
}

export function applyCookies(response: Response, cookies: string[]): Response {
  if (cookies.length === 0) return response
  const headers = new Headers(response.headers)
  for (const cookie of cookies) headers.append('Set-Cookie', cookie)
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

export function json(body: unknown, status: number, cookies: string[] = []): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  for (const cookie of cookies) headers.append('Set-Cookie', cookie)
  return new Response(JSON.stringify(body), { status, headers })
}
