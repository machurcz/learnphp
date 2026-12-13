import { clearSessionCookies, driveSession, json, tokenCookies } from '@/lib/access'
import { COOKIES, readCookie } from '@/lib/cookies'
import { fetchDriveThumb, readLimited, refreshAccessToken } from '@/lib/google'
import { isFileId } from '@/lib/validate'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const MAX_THUMB = 2_000_000

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params
  if (!isFileId(id)) return json({ error: 'Neplatný soubor.' }, 400)
  const session = await driveSession(req)
  if (!session.ok) return json({ error: 'Nejsi připojený k Disku.' }, 401, session.clear ? clearSessionCookies() : [])

  let cookies = session.cookies
  let upstream = await fetchDriveThumb(id, session.token)
  if (upstream.status === 401) {
    await upstream.body?.cancel().catch(() => undefined)
    const refresh = readCookie(req.headers.get('cookie'), COOKIES.refresh)
    const next = refresh ? await refreshAccessToken(refresh) : null
    if (!next) return json({ error: 'Přihlášení vypršelo.' }, 401, clearSessionCookies())
    cookies = tokenCookies(next.accessToken, next.expiresIn)
    upstream = await fetchDriveThumb(id, next.accessToken)
  }
  if (!upstream.ok) return json({ error: 'Náhled není.' }, upstream.status === 404 ? 404 : 502, cookies)

  const type = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
  if (!type.startsWith('image/')) {
    await upstream.body?.cancel().catch(() => undefined)
    return json({ error: 'Náhled není.' }, 404, cookies)
  }
  const bytes = await readLimited(upstream.body, MAX_THUMB)
  if (!bytes) return json({ error: 'Náhled je moc velký.' }, 502, cookies)
  const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  const headers = new Headers({
    'Content-Type': type,
    'Cache-Control': 'private, max-age=300',
    'Content-Length': String(body.byteLength),
  })
  for (const cookie of cookies) headers.append('Set-Cookie', cookie)
  return new Response(body as ArrayBuffer, { status: 200, headers })
}
