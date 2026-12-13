import { json } from '@/lib/access'
import { COOKIES, serializeCookie } from '@/lib/cookies'
import { codeChallenge, googleConfigured, randomToken } from '@/lib/google'
import { safeAppOrigin } from '@/lib/validate'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(req: Request) {
  const url = new URL(req.url)
  const origin = safeAppOrigin(url.searchParams.get('origin'))
  if (!origin) return json({ error: 'Neplatná adresa návratu.' }, 400)
  if (!googleConfigured()) return json({ error: 'Google Drive ještě není nastavený.' }, 501)

  const redirectUri = `${origin}/api/auth/callback`
  const state = randomToken()
  const verifier = randomToken(48)
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID || '',
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'https://www.googleapis.com/auth/drive.readonly',
    state,
    code_challenge: codeChallenge(verifier),
    code_challenge_method: 'S256',
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
  })
  const headers = new Headers({
    Location: `https://accounts.google.com/o/oauth2/v2/auth?${params}`,
    'Cache-Control': 'no-store',
  })
  const short = 10 * 60
  headers.append('Set-Cookie', serializeCookie(COOKIES.state, state, short))
  headers.append('Set-Cookie', serializeCookie(COOKIES.verifier, verifier, short))
  headers.append('Set-Cookie', serializeCookie(COOKIES.redirect, redirectUri, short))
  return new Response(null, { status: 302, headers })
}
