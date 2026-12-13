import { clearSessionCookies, driveSession, json } from '@/lib/access'
import { COOKIES, readCookie } from '@/lib/cookies'
import { googleConfigured } from '@/lib/google'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

function who(header: string | null): { name: string | null; email: string | null } {
  const raw = readCookie(header, COOKIES.who)
  if (!raw) return { name: null, email: null }
  try {
    const data = JSON.parse(raw) as { name?: unknown; email?: unknown }
    const name = typeof data.name === 'string' ? data.name.slice(0, 80) : ''
    const email = typeof data.email === 'string' && data.email.includes('@') ? data.email.slice(0, 120) : ''
    return { name: name || null, email: email || null }
  } catch {
    return { name: null, email: null }
  }
}

export async function GET(req: Request) {
  const configured = googleConfigured()
  if (!configured) return json({ configured: false, connected: false, name: null, email: null }, 200)
  const session = await driveSession(req)
  if (!session.ok) {
    return json(
      { configured: true, connected: false, name: null, email: null },
      200,
      session.clear ? clearSessionCookies() : [],
    )
  }
  const profile = who(req.headers.get('cookie'))
  return json({ configured: true, connected: true, name: profile.name, email: profile.email }, 200, session.cookies)
}
