import { clearSessionCookies, driveSession, json, tokenCookies } from '@/lib/access'
import { COOKIES, readCookie } from '@/lib/cookies'
import { fetchDriveMedia, refreshAccessToken } from '@/lib/google'
import { isFileId, safeRange } from '@/lib/validate'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

function mediaResponse(upstream: Response, cookies: string[]): Response {
  if (upstream.status !== 200 && upstream.status !== 206) {
    const status = upstream.status === 404 || upstream.status === 403 ? upstream.status : 502
    return json({ error: 'Soubor nejde přehrát.' }, status, cookies)
  }
  const type = (upstream.headers.get('content-type') || 'application/octet-stream').split(';')[0].trim().toLowerCase()
  if (!type || type.startsWith('text/') || type === 'application/json') {
    return json({ error: 'Soubor nejde přehrát.' }, 502, cookies)
  }
  const headers = new Headers()
  headers.set('Content-Type', type)
  headers.set('Accept-Ranges', 'bytes')
  headers.set('Content-Disposition', 'inline')
  headers.set('Cache-Control', 'private, no-store')
  const length = upstream.headers.get('content-length')
  if (length && /^\d+$/.test(length)) headers.set('Content-Length', length)
  const contentRange = upstream.headers.get('content-range')
  if (contentRange && /^bytes \d+-\d+\/(\d+|\*)$/.test(contentRange)) headers.set('Content-Range', contentRange)
  for (const cookie of cookies) headers.append('Set-Cookie', cookie)
  return new Response(upstream.body, { status: upstream.status, headers })
}

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  if (!isFileId(id)) return json({ error: 'Neplatný soubor.' }, 400)
  const session = await driveSession(req)
  if (!session.ok) return json({ error: 'Nejsi připojený k Disku.' }, 401, session.clear ? clearSessionCookies() : [])

  const range = safeRange(req.headers.get('range'))
  let cookies = session.cookies
  let upstream = await fetchDriveMedia(id, session.token, range)
  if (upstream.status === 401) {
    await upstream.body?.cancel().catch(() => undefined)
    const refresh = readCookie(req.headers.get('cookie'), COOKIES.refresh)
    const next = refresh ? await refreshAccessToken(refresh) : null
    if (!next) return json({ error: 'Přihlášení vypršelo. Připoj Drive znovu.' }, 401, clearSessionCookies())
    cookies = tokenCookies(next.accessToken, next.expiresIn)
    upstream = await fetchDriveMedia(id, next.accessToken, range)
  }
  return mediaResponse(upstream, cookies)
}
