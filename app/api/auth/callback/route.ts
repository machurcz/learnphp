import { clearFlowCookies, profileCookie, tokenCookies } from '@/lib/access'
import { COOKIES, readCookie } from '@/lib/cookies'
import { safeEqual } from '@/lib/compare'
import { exchangeCode, fetchProfile, googleConfigured } from '@/lib/google'
import { isAuthCode, safeRedirectUri } from '@/lib/validate'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

function go(path: string, cookies: string[] = []): Response {
  const headers = new Headers({ Location: path, 'Cache-Control': 'no-store' })
  for (const cookie of [...cookies, ...clearFlowCookies()]) headers.append('Set-Cookie', cookie)
  return new Response(null, { status: 302, headers })
}

export async function GET(req: Request) {
  const url = new URL(req.url)
  if (url.searchParams.get('error')) return go('/?auth=denied')
  if (!googleConfigured()) return go('/?auth=config')

  const code = url.searchParams.get('code') || ''
  const state = url.searchParams.get('state') || ''
  const header = req.headers.get('cookie')
  const savedState = readCookie(header, COOKIES.state)
  const verifier = readCookie(header, COOKIES.verifier)
  const redirectUri = safeRedirectUri(readCookie(header, COOKIES.redirect))
  if (!isAuthCode(code) || !savedState || !verifier || !redirectUri || !safeEqual(state, savedState)) {
    return go('/?auth=state')
  }

  const tokens = await exchangeCode(code, redirectUri, verifier)
  if (!tokens) return go('/?auth=exchange')
  const profile = await fetchProfile(tokens.accessToken)
  const cookies = [
    ...tokenCookies(tokens.accessToken, tokens.expiresIn, tokens.refreshToken),
    profileCookie(profile.name, profile.email),
  ]
  return go('/', cookies)
}
