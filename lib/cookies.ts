export const COOKIES = {
  access: 'prehraj_at',
  refresh: 'prehraj_rt',
  exp: 'prehraj_exp',
  who: 'prehraj_who',
  state: 'prehraj_state',
  verifier: 'prehraj_cv',
  redirect: 'prehraj_ru',
} as const

export const ALL_COOKIES = Object.values(COOKIES)

export function readCookie(header: string | null, name: string): string | null {
  if (!header) return null
  for (const part of header.split(';')) {
    const eq = part.indexOf('=')
    if (eq === -1) continue
    if (part.slice(0, eq).trim() !== name) continue
    try {
      return decodeURIComponent(part.slice(eq + 1).trim())
    } catch {
      return null
    }
  }
  return null
}

export function serializeCookie(name: string, value: string, maxAge: number): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor(maxAge))}`,
  ]
  if (process.env.NODE_ENV === 'production') parts.push('Secure')
  return parts.join('; ')
}

export function clearCookie(name: string): string {
  return serializeCookie(name, '', 0)
}
