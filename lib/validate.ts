export type MediaKind = 'folder' | 'video' | 'audio' | 'other'

const PLAYABLE_VIDEO = new Set(['video/mp4', 'video/quicktime', 'video/mpeg', 'video/x-m4v'])
const PLAYABLE_AUDIO = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/mp4a-latm',
])

const MEDIA_FILTER =
  "(mimeType = 'application/vnd.google-apps.folder' or mimeType contains 'video/' or mimeType contains 'audio/')"

export function isFileId(value: string): boolean {
  return /^[a-zA-Z0-9_-]{10,80}$/.test(value)
}

export function isPageToken(value: string): boolean {
  return value.length > 0 && value.length <= 512 && /^[A-Za-z0-9_\-=+/]+$/.test(value)
}

export function isAuthCode(value: string): boolean {
  return value.length >= 8 && value.length <= 2048 && !/[\u0000-\u0020&]/.test(value)
}

export function safeAppOrigin(value: string | null): string | null {
  if (!value || value.length > 200) return null
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.origin !== value || url.username || url.password) return null
  if (url.protocol === 'https:') return url.origin
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
  if (url.protocol === 'http:' && local) return url.origin
  return null
}

export function safeRedirectUri(value: string | null): string | null {
  if (!value) return null
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return null
  }
  if (url.pathname !== '/api/auth/callback' || url.search || url.hash) return null
  const origin = safeAppOrigin(url.origin)
  if (!origin) return null
  return `${origin}/api/auth/callback`
}

export function cleanSearch(value: string): string {
  return value.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 80)
}

export function escapeDriveString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
}

export function buildListQuery(parent: string, search: string): string | null {
  const clean = cleanSearch(search)
  if (clean) {
    return `trashed = false and name contains '${escapeDriveString(clean)}' and ${MEDIA_FILTER}`
  }
  if (parent !== 'root' && !isFileId(parent)) return null
  const folder = parent === 'root' ? 'root' : parent
  return `'${folder}' in parents and trashed = false and ${MEDIA_FILTER}`
}

export function classify(mime: string): { kind: MediaKind; playable: boolean } {
  if (mime === 'application/vnd.google-apps.folder') return { kind: 'folder', playable: false }
  if (mime.startsWith('video/')) return { kind: 'video', playable: PLAYABLE_VIDEO.has(mime) }
  if (mime.startsWith('audio/')) return { kind: 'audio', playable: PLAYABLE_AUDIO.has(mime) }
  return { kind: 'other', playable: false }
}

export function isAllowedMediaHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '')
  if (host === 'googleapis.com' || host.endsWith('.googleapis.com')) return true
  if (host === 'googleusercontent.com' || host.endsWith('.googleusercontent.com')) return true
  return false
}

export function safeRange(value: string | null): string | null {
  if (!value || value.length > 80) return null
  if (!/^bytes=(\d+-\d*|\d*-\d+)$/.test(value)) return null
  return value
}

export function parseDriveFileId(input: string): string | null {
  const trimmed = input.trim()
  if (isFileId(trimmed)) return trimmed
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null
  if (url.hostname !== 'drive.google.com' && url.hostname !== 'docs.google.com') return null
  const fromPath = url.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,80})/)
  if (fromPath && isFileId(fromPath[1])) return fromPath[1]
  const id = url.searchParams.get('id')
  if (id && isFileId(id)) return id
  return null
}

export function guessLinkKind(input: string): 'video' | 'audio' {
  if (/\.(mp3|m4a|aac|wav)(?:$|[?#])/i.test(input)) return 'audio'
  if (/\.(mp4|mov|m4v)(?:$|[?#])/i.test(input)) return 'video'
  return 'video'
}

export function csrfBlock(req: Request): Response | null {
  const site = req.headers.get('sec-fetch-site')
  if (site === 'same-origin' || site === 'none') return null
  if (site) return new Response('Zakázáno', { status: 403 })
  const origin = req.headers.get('origin')
  if (!origin || origin === 'null') return new Response('Zakázáno', { status: 403 })
  return null
}
