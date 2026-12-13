import { createHash, randomBytes } from 'crypto'
import { isAllowedMediaHost } from './validate'

export function googleConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url')
}

export function codeChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url')
}

type TokenBundle = { accessToken: string; refreshToken: string | null; expiresIn: number }

function clientCredentials(): { id: string; secret: string } | null {
  const id = process.env.GOOGLE_CLIENT_ID
  const secret = process.env.GOOGLE_CLIENT_SECRET
  if (!id || !secret) return null
  return { id, secret }
}

async function postToken(body: URLSearchParams): Promise<TokenBundle | null> {
  try {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(15000),
    })
    if (!res.ok) return null
    const data = (await res.json()) as { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown }
    if (typeof data.access_token !== 'string' || data.access_token.length < 8 || data.access_token.length > 3500) {
      return null
    }
    const expiresIn = Number(data.expires_in)
    return {
      accessToken: data.access_token,
      refreshToken: typeof data.refresh_token === 'string' && data.refresh_token.length <= 2048 ? data.refresh_token : null,
      expiresIn: Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 3600,
    }
  } catch {
    return null
  }
}

export async function exchangeCode(code: string, redirectUri: string, verifier: string): Promise<TokenBundle | null> {
  const client = clientCredentials()
  if (!client) return null
  return postToken(
    new URLSearchParams({
      client_id: client.id,
      client_secret: client.secret,
      code,
      code_verifier: verifier,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  )
}

export async function refreshAccessToken(refreshToken: string): Promise<TokenBundle | null> {
  const client = clientCredentials()
  if (!client) return null
  if (refreshToken.length < 8 || refreshToken.length > 2048) return null
  return postToken(
    new URLSearchParams({
      client_id: client.id,
      client_secret: client.secret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  )
}

export async function fetchProfile(token: string): Promise<{ name: string; email: string }> {
  const empty = { name: '', email: '' }
  try {
    const res = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15000),
    })
    if (!res.ok) return empty
    const data = (await res.json()) as { user?: { displayName?: unknown; emailAddress?: unknown } }
    const name = typeof data.user?.displayName === 'string' ? data.user.displayName : ''
    const email = typeof data.user?.emailAddress === 'string' ? data.user.emailAddress : ''
    return {
      name: name.replace(/[\u0000-\u001f]/g, '').slice(0, 80),
      email: email.replace(/[\u0000-\u001f]/g, '').slice(0, 120),
    }
  } catch {
    return empty
  }
}

export async function fetchDriveList(token: string, query: string, pageToken: string | null): Promise<Response> {
  const run = (orderBy: boolean) => {
    const params = new URLSearchParams({
      q: query,
      pageSize: '60',
      fields: 'nextPageToken,files(id,name,mimeType,size,modifiedTime,videoMediaMetadata/durationMillis)',
      spaces: 'drive',
    })
    if (orderBy) params.set('orderBy', 'folder,name')
    if (pageToken) params.set('pageToken', pageToken)
    return fetch(`https://www.googleapis.com/drive/v3/files?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15000),
    })
  }
  try {
    const first = await run(true)
    if (first.status !== 400) return first
    await first.body?.cancel()
    return await run(false)
  } catch {
    return new Response(null, { status: 502 })
  }
}

async function followGoogle(url: string, token: string, range: string | null, sendAuthInitially: boolean): Promise<Response> {
  let current = url
  let sendAuth = sendAuthInitially
  for (let hop = 0; hop < 4; hop++) {
    const headers = new Headers()
    if (sendAuth) headers.set('Authorization', `Bearer ${token}`)
    if (range) headers.set('Range', range)
    let res: Response
    try {
      res = await fetch(current, { headers, redirect: 'manual' })
    } catch {
      return new Response(null, { status: 502 })
    }
    if (res.status < 300 || res.status >= 400) return res
    const loc = res.headers.get('location')
    await res.body?.cancel()
    if (!loc) return new Response(null, { status: 502 })
    let next: URL
    try {
      next = new URL(loc, current)
    } catch {
      return new Response(null, { status: 502 })
    }
    if (next.protocol !== 'https:' || !isAllowedMediaHost(next.hostname)) {
      return new Response(null, { status: 502 })
    }
    current = next.toString()
    const apiHost = next.hostname === 'googleapis.com' || next.hostname.endsWith('.googleapis.com')
    sendAuth = sendAuthInitially && apiHost
  }
  return new Response(null, { status: 502 })
}

export function fetchDriveMedia(id: string, token: string, range: string | null): Promise<Response> {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&acknowledgeAbuse=true`
  return followGoogle(url, token, range, true)
}

export async function fetchDriveThumb(id: string, token: string): Promise<Response> {
  let meta: Response
  try {
    meta = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?fields=thumbnailLink`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15000),
    })
  } catch {
    return new Response(null, { status: 502 })
  }
  if (!meta.ok) return new Response(null, { status: meta.status })
  let link = ''
  try {
    const data = (await meta.json()) as { thumbnailLink?: unknown }
    link = typeof data.thumbnailLink === 'string' ? data.thumbnailLink : ''
  } catch {
    return new Response(null, { status: 502 })
  }
  if (!link) return new Response(null, { status: 404 })
  let url: URL
  try {
    url = new URL(link)
  } catch {
    return new Response(null, { status: 404 })
  }
  if (url.protocol !== 'https:' || !isAllowedMediaHost(url.hostname)) {
    return new Response(null, { status: 404 })
  }
  const withAuth = await followGoogle(url.toString(), token, null, true)
  if (withAuth.status !== 401 && withAuth.status !== 403) return withAuth
  await withAuth.body?.cancel()
  return followGoogle(url.toString(), token, null, false)
}

export async function readLimited(stream: ReadableStream<Uint8Array> | null, max: number): Promise<Uint8Array | null> {
  if (!stream) return null
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue
      total += value.byteLength
      if (total > max) {
        await reader.cancel()
        return null
      }
      chunks.push(value)
    }
  } catch {
    return null
  }
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.byteLength
  }
  return out
}
