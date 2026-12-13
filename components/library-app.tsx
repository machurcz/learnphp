'use client'

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { driveDownloadUrl, guessLinkKind, parseDriveFileId } from '@/lib/drive-link'
import { formatBytes, formatLabel, formatTime, formatWhen } from '@/lib/format'
import { samples } from '@/lib/samples'
import type { Track } from '@/lib/types'
import { IconFolder, IconPlay, IconSearch } from './icons'
import { Player, type PlayerHandle } from './player'

type Kind = 'folder' | 'video' | 'audio'
type Filter = 'all' | 'video' | 'audio'
type Session = { configured: boolean; connected: boolean; name: string | null; email: string | null }

type Row = {
  id: string
  name: string
  kind: Kind
  playable: boolean
  durationMs: number | null
  source: 'sample' | 'drive'
  src: string | null
  poster: string | null
  detail: string
}

type DriveItem = {
  id: string
  name: string
  kind: Kind
  playable: boolean
  mimeType: string
  durationMs: number | null
  size: number | null
  modified: string | null
}

const AUTH: Record<string, string> = {
  denied: 'Připojení jsi zrušil.',
  state: 'Přihlášení nesedí. Zkus to znovu.',
  exchange: 'Google nevydal přístup. Zkontroluj OAuth klienta a přesměrovací adresu.',
  config: 'Chybí nastavení Google Drive.',
}

const sampleRows: Row[] = samples.map((track) => ({
  id: track.id,
  name: track.name,
  kind: track.kind,
  playable: true,
  durationMs: track.durationMs,
  source: 'sample',
  src: track.src,
  poster: track.poster,
  detail: track.detail,
}))

function driveRow(item: DriveItem): Row | null {
  if (item.kind !== 'folder' && item.kind !== 'video' && item.kind !== 'audio') return null
  const playable = item.playable && item.kind !== 'folder'
  const bits = [
    item.kind === 'folder' ? 'Složka' : formatLabel(item.mimeType, item.name),
    item.durationMs ? formatTime(item.durationMs / 1000) : '',
    formatBytes(item.size),
    formatWhen(item.modified),
  ].filter(Boolean)
  return {
    id: item.id,
    name: item.name,
    kind: item.kind,
    playable,
    durationMs: item.durationMs,
    source: 'drive',
    src: playable ? `/api/drive/media/${item.id}` : null,
    poster: item.kind === 'folder' ? null : `/api/drive/thumb/${item.id}`,
    detail: bits.join(' · '),
  }
}

function toTrack(row: Row): Track | null {
  if (!row.playable || !row.src || row.kind === 'folder') return null
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    src: row.src,
    poster: row.poster,
    durationMs: row.durationMs,
    source: row.source,
    detail: row.detail,
  }
}

function firstName(name: string | null) {
  return name?.trim().split(/\s+/)[0] || 'Účet'
}

export default function LibraryApp() {
  const playerRef = useRef<PlayerHandle>(null)
  const [session, setSession] = useState<Session>({ configured: false, connected: false, name: null, email: null })
  const [stack, setStack] = useState<{ id: string; name: string }[]>([{ id: 'root', name: 'Můj Disk' }])
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [driveRows, setDriveRows] = useState<Row[]>([])
  const [nextPage, setNextPage] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [status, setStatus] = useState('')
  const [banner, setBanner] = useState('')
  const [menu, setMenu] = useState(false)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [origin, setOrigin] = useState('')
  const [copied, setCopied] = useState(false)
  const [hint, setHint] = useState(false)
  const [draft, setDraft] = useState('')
  const [linkKind, setLinkKind] = useState<'video' | 'audio'>('video')
  const [linkError, setLinkError] = useState('')

  const folder = stack[stack.length - 1] ?? { id: 'root', name: 'Můj Disk' }

  useEffect(() => {
    const reason = new URLSearchParams(window.location.search).get('auth')
    if (reason && AUTH[reason]) {
      setBanner(AUTH[reason])
      window.history.replaceState({}, '', '/')
    }
    setOrigin(window.location.origin)
    const nav = navigator as Navigator & { standalone?: boolean }
    const alone = window.matchMedia('(display-mode: standalone)').matches || Boolean(nav.standalone)
    if (!alone) setHint(true)
    let cancel = false
    void fetch('/api/auth/session', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data: Session) => {
        if (!cancel) setSession(data)
      })
      .catch(() => undefined)
    return () => {
      cancel = true
    }
  }, [])

  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(false)
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [menu])

  useEffect(() => {
    if (!session.connected) return
    let cancel = false
    const timer = setTimeout(() => {
      void (async () => {
        setLoading(true)
        setStatus('')
        const params = new URLSearchParams()
        if (query.trim()) params.set('q', query.trim())
        else params.set('parent', folder.id)
        const res = await fetch(`/api/drive/list?${params}`, { cache: 'no-store' })
        const data = (await res.json()) as { items?: unknown; nextPageToken?: unknown; error?: unknown }
        if (cancel) return
        if (res.status === 401) {
          setSession((current) => ({ ...current, connected: false, name: null, email: null }))
          setBanner('Přihlášení vypršelo. Připoj Drive znovu.')
          setLoading(false)
          return
        }
        if (!res.ok) {
          setDriveRows([])
          setNextPage(null)
          setStatus(typeof data.error === 'string' ? data.error : 'Disk se nepodařilo načíst.')
          setLoading(false)
          return
        }
        const items = Array.isArray(data.items) ? data.items.map((item) => driveRow(item as DriveItem)).filter((item): item is Row => item !== null) : []
        setDriveRows(items)
        setNextPage(typeof data.nextPageToken === 'string' ? data.nextPageToken : null)
        setLoading(false)
      })().catch(() => {
        if (!cancel) {
          setLoading(false)
          setStatus('Disk se nepodařilo načíst.')
        }
      })
    }, query.trim() ? 300 : 0)
    return () => {
      cancel = true
      clearTimeout(timer)
    }
  }, [session.connected, folder.id, query])

  async function loadMore() {
    if (!nextPage || !session.connected) return
    const params = new URLSearchParams({ page: nextPage })
    if (query.trim()) params.set('q', query.trim())
    else params.set('parent', folder.id)
    const res = await fetch(`/api/drive/list?${params}`, { cache: 'no-store' })
    const data = (await res.json()) as { items?: unknown; nextPageToken?: unknown }
    if (!res.ok) return
    const items = Array.isArray(data.items) ? data.items.map((item) => driveRow(item as DriveItem)).filter((item): item is Row => item !== null) : []
    setDriveRows((current) => [...current, ...items])
    setNextPage(typeof data.nextPageToken === 'string' ? data.nextPageToken : null)
  }

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' })
    setSession((current) => ({ ...current, connected: false, name: null, email: null }))
    setStack([{ id: 'root', name: 'Můj Disk' }])
    setQuery('')
    setDriveRows([])
    setMenu(false)
  }

  function connect() {
    window.location.href = `/api/auth/start?origin=${encodeURIComponent(window.location.origin)}`
  }

  const sourceRows = session.connected ? driveRows : sampleRows
  const folders = sourceRows.filter((row) => row.kind === 'folder')
  const media = sourceRows.filter((row) => {
    if (row.kind === 'folder') return false
    if (filter === 'video' && row.kind !== 'video') return false
    if (filter === 'audio' && row.kind !== 'audio') return false
    if (!session.connected && query.trim() && !row.name.toLocaleLowerCase('cs').includes(query.trim().toLocaleLowerCase('cs'))) return false
    return true
  })
  const videos = media.filter((row) => row.kind === 'video' && row.playable)
  const audio = media.filter((row) => row.kind === 'audio' && row.playable)
  const blocked = media.filter((row) => !row.playable)
  const queue = useMemo(() => [...videos, ...audio].map(toTrack).filter((track): track is Track => track !== null), [videos, audio])

  function playRow(row: Row) {
    const track = toTrack(row)
    if (!track) return
    playerRef.current?.play(track, queue)
  }

  function playLink(event: FormEvent) {
    event.preventDefault()
    const id = parseDriveFileId(draft)
    if (!id) {
      setLinkError('Tohle není odkaz na soubor v Google Drive.')
      return
    }
    setLinkError('')
    const track: Track = {
      id: `link:${id}:${linkKind}`,
      name: 'Soubor z odkazu',
      kind: linkKind,
      src: driveDownloadUrl(id),
      poster: null,
      durationMs: null,
      source: 'link',
      detail: linkKind === 'audio' ? 'Odkaz · zvuk' : 'Odkaz · video',
    }
    setBanner('')
    playerRef.current?.play(track, [track])
  }

  const redirectUri = origin ? `${origin}/api/auth/callback` : ''

  return (
    <main className="shell">
      <header className="header">
        <div>
          <p className="kicker">{playing ? 'Přehrává se' : 'Video a zvuk'}</p>
          <h1>{session.connected ? folder.name : 'Přehraj'}</h1>
          {!session.connected && <p className="sub">Videa a MP3 z Google Drive, na iPhonu.</p>}
        </div>
        {session.connected && (
          <div className="account" onPointerDown={(event) => event.stopPropagation()}>
            <button className="pill" type="button" aria-expanded={menu} onClick={() => setMenu((open) => !open)}>
              {firstName(session.name)}
            </button>
            {menu && (
              <div className="menu">
                {session.email && <p>{session.email}</p>}
                <button className="ghost" type="button" onClick={() => void logout()}>
                  Odpojit
                </button>
              </div>
            )}
          </div>
        )}
      </header>

      {!session.connected && (
        <section className="banner">
          <h2>Vlastní Disk</h2>
          <p className="quiet">Připoj Google Drive a přehraj svoje MP4, MOV a MP3. Než to nastavíš, dole jsou ukázky.</p>
          {session.configured ? (
            <button className="primary" type="button" onClick={connect}>
              Připojit Drive
            </button>
          ) : (
            <details className="setup">
              <summary>Jak připojit Drive</summary>
              <ol>
                <li>V Google Cloud zapni Drive API a vytvoř OAuth klienta typu webová aplikace.</li>
                <li>Do autorizovaných přesměrování vlož adresu níže.</li>
                <li>
                  Do tajemství aplikace ulož <strong>GOOGLE_CLIENT_ID</strong> a <strong>GOOGLE_CLIENT_SECRET</strong>.
                </li>
                <li>Aplikaci nech v testování a přidej svůj Gmail jako testovacího uživatele.</li>
              </ol>
              {redirectUri && (
                <div className="uri">
                  <code>{redirectUri}</code>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(redirectUri).then(
                        () => setCopied(true),
                        () => setCopied(false),
                      )
                    }}
                  >
                    {copied ? 'Zkopírováno' : 'Kopírovat'}
                  </button>
                </div>
              )}
            </details>
          )}
        </section>
      )}

      {banner && (
        <p className="status" role="status">
          {banner}
        </p>
      )}

      <label className="search">
        <IconSearch />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Hledat videa a MP3"
          aria-label="Hledat videa a MP3"
          enterKeyHint="search"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
        />
      </label>

      <div className="seg" role="group" aria-label="Filtr">
        {(
          [
            ['all', 'Vše'],
            ['video', 'Videa'],
            ['audio', 'Zvuk'],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>
            {label}
          </button>
        ))}
      </div>

      {session.connected && stack.length > 1 && !query.trim() && (
        <button className="back" type="button" onClick={() => setStack((current) => current.slice(0, -1))}>
          Zpět
        </button>
      )}
      {session.connected && query.trim() && <p className="quiet">Hledám v celém Disku.</p>}

      {folders.length > 0 && (
        <div className="folder-row">
          {folders.map((row) => (
            <button
              key={row.id}
              className="folder"
              type="button"
              onClick={() => {
                setQuery('')
                setStack((current) => [...current, { id: row.id, name: row.name }])
              }}
            >
              <IconFolder />
              {row.name}
            </button>
          ))}
        </div>
      )}

      {loading && driveRows.length === 0 && session.connected && (
        <div className="cards" aria-hidden="true">
          <div className="skel" />
          <div className="skel" />
        </div>
      )}
      {status && (
        <p className="status" role="status">
          {status}
        </p>
      )}

      {!session.connected && <h2 className="section-label">Ukázky</h2>}
      {!session.connected && (
        <p className="quiet">Květiny a řev jsou veřejné ukázky CC0, ať si přehrávač zkusíš hned.</p>
      )}

      {videos.length > 0 && (
        <section>
          <h2 className="section-label">Videa</h2>
          <div className="cards">
            {videos.map((row) => (
              <button
                key={row.id}
                className={`card${activeId === row.id ? ' active' : ''}`}
                type="button"
                onClick={() => playRow(row)}
                aria-current={activeId === row.id ? 'true' : undefined}
              >
                <span className="card-media">
                  {row.poster && <img src={row.poster} alt="" onError={(event) => (event.currentTarget.style.display = 'none')} />}
                  <span className="play-badge">
                    <IconPlay size={16} />
                  </span>
                  {row.durationMs ? <span className="badge">{formatTime(row.durationMs / 1000)}</span> : null}
                </span>
                <span className="card-copy">
                  <strong>{row.name}</strong>
                  <span>{row.detail}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {audio.length > 0 && (
        <section>
          <h2 className="section-label">Zvuk</h2>
          <div className="rows">
            {audio.map((row) => (
              <button
                key={row.id}
                className={`row${activeId === row.id ? ' active' : ''}`}
                type="button"
                onClick={() => playRow(row)}
                aria-current={activeId === row.id ? 'true' : undefined}
              >
                <span className={`disc small${activeId === row.id && playing ? ' on' : ''}`} aria-hidden="true">
                  <strong>{Array.from(row.name)[0]}</strong>
                </span>
                <span>
                  <strong>{row.name}</strong>
                  <span>{row.detail}</span>
                </span>
                {activeId === row.id && playing && (
                  <span className="eq" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                )}
              </button>
            ))}
          </div>
        </section>
      )}

      {blocked.length > 0 && (
        <section>
          <h2 className="section-label">Na iPhonu nepůjdou</h2>
          <p className="quiet">Safari nepřehrává WebM, MKV ani FLAC. Nech je jako MP4 nebo MP3.</p>
          <div className="rows">
            {blocked.map((row) => (
              <div key={row.id} className="row blocked">
                <span>
                  <strong>{row.name}</strong>
                  <span>{row.detail}</span>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {!loading && videos.length === 0 && audio.length === 0 && folders.length === 0 && (
        <p className="empty">{query.trim() ? 'Nic se nejmenuje takhle.' : 'Tady nejsou videa ani MP3.'}</p>
      )}

      {nextPage && (
        <button className="ghost more" type="button" onClick={() => void loadMore()}>
          Načíst další
        </button>
      )}

      <details className="link-box">
        <summary>Přehrát odkaz na soubor</summary>
        <p>Soubor musí být sdílený pro každého s odkazem. Celou knihovnu načte připojený Disk.</p>
        <form className="link-form" onSubmit={playLink}>
          <input
            value={draft}
            onChange={(event) => {
              const value = event.target.value
              setDraft(value)
              setLinkKind(guessLinkKind(value))
            }}
            placeholder="https://drive.google.com/file/d/…"
            aria-label="Odkaz na soubor v Google Drive"
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
          <div className="kind seg" role="group" aria-label="Typ odkazu">
            <button type="button" aria-pressed={linkKind === 'video'} onClick={() => setLinkKind('video')}>
              Video
            </button>
            <button type="button" aria-pressed={linkKind === 'audio'} onClick={() => setLinkKind('audio')}>
              MP3
            </button>
          </div>
          {linkError && (
            <p className="error" role="alert">
              {linkError}
            </p>
          )}
          <button className="primary" type="submit">
            Přehrát odkaz
          </button>
        </form>
      </details>

      {hint && <p className="hint">Na iPhonu: Sdílet → Přidat na plochu. Přihlášení k Disku dokonči v Safari.</p>}

      <Player ref={playerRef} onTrackChange={setActiveId} onPlayback={setPlaying} />
    </main>
  )
}
