import { clearSessionCookies, driveSession, json } from '@/lib/access'
import { COOKIES, readCookie } from '@/lib/cookies'
import { fetchDriveList, refreshAccessToken } from '@/lib/google'
import { tokenCookies } from '@/lib/access'
import { driveErrorMessage, readReason } from '@/lib/reasons'
import { buildListQuery, classify, isFileId, isPageToken, type MediaKind } from '@/lib/validate'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type Item = {
  id: string
  name: string
  kind: MediaKind
  playable: boolean
  mimeType: string
  durationMs: number | null
  size: number | null
  modified: string | null
}

function asItem(value: unknown): Item | null {
  if (!value || typeof value !== 'object') return null
  const file = value as {
    id?: unknown
    name?: unknown
    mimeType?: unknown
    size?: unknown
    modifiedTime?: unknown
    videoMediaMetadata?: { durationMillis?: unknown }
  }
  if (typeof file.id !== 'string' || !isFileId(file.id)) return null
  if (typeof file.name !== 'string' || !file.name.trim()) return null
  if (typeof file.mimeType !== 'string') return null
  const { kind, playable } = classify(file.mimeType)
  if (kind === 'other') return null
  const durationRaw = file.videoMediaMetadata?.durationMillis
  const durationMs = typeof durationRaw === 'string' && /^\d+$/.test(durationRaw) ? Number(durationRaw) : null
  const size = typeof file.size === 'string' && /^\d+$/.test(file.size) ? Number(file.size) : null
  const modified = typeof file.modifiedTime === 'string' ? file.modifiedTime : null
  return {
    id: file.id,
    name: file.name.replace(/[\u0000-\u001f]/g, '').slice(0, 180),
    kind,
    playable,
    mimeType: file.mimeType,
    durationMs,
    size,
    modified,
  }
}

async function load(token: string, query: string, page: string | null): Promise<Response> {
  return fetchDriveList(token, query, page)
}

export async function GET(req: Request) {
  const url = new URL(req.url)
  const search = url.searchParams.get('q') ?? ''
  const parent = url.searchParams.get('parent') ?? 'root'
  const page = url.searchParams.get('page')
  if (page && !isPageToken(page)) return json({ error: 'Neplatná stránka.' }, 400)
  const query = buildListQuery(parent, search)
  if (!query) return json({ error: 'Neplatná složka.' }, 400)

  const session = await driveSession(req)
  if (!session.ok) {
    return json({ error: 'Nejsi připojený k Disku.' }, 401, session.clear ? clearSessionCookies() : [])
  }

  let cookies = session.cookies
  let upstream = await load(session.token, query, page)
  if (upstream.status === 401) {
    await upstream.body?.cancel().catch(() => undefined)
    const refresh = readCookie(req.headers.get('cookie'), COOKIES.refresh)
    const next = refresh ? await refreshAccessToken(refresh) : null
    if (!next) return json({ error: 'Přihlášení vypršelo. Připoj Drive znovu.' }, 401, clearSessionCookies())
    cookies = tokenCookies(next.accessToken, next.expiresIn)
    upstream = await load(next.accessToken, query, page)
  }

  if (!upstream.ok) {
    const reason = await readReason(upstream)
    console.error('drive list', upstream.status, reason)
    return json({ error: driveErrorMessage(reason) }, upstream.status === 401 ? 401 : 502, cookies)
  }

  let payload: { nextPageToken?: unknown; files?: unknown }
  try {
    payload = (await upstream.json()) as { nextPageToken?: unknown; files?: unknown }
  } catch {
    return json({ error: 'Disk se nepodařilo načíst.' }, 502, cookies)
  }

  const rank: Record<MediaKind, number> = { folder: 0, video: 1, audio: 2, other: 3 }
  const items = (Array.isArray(payload.files) ? payload.files : [])
    .map(asItem)
    .filter((item): item is Item => item !== null)
    .sort((a, b) => rank[a.kind] - rank[b.kind] || a.name.localeCompare(b.name, 'cs'))
  const nextPageToken = typeof payload.nextPageToken === 'string' && isPageToken(payload.nextPageToken) ? payload.nextPageToken : null
  return json({ items, nextPageToken }, 200, cookies)
}
