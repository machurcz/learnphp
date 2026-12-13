'use client'

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { formatTime } from '@/lib/format'
import type { Track } from '@/lib/types'
import { IconChevron, IconPause, IconPlay } from './icons'

export type PlayerHandle = {
  play: (track: Track, queue: Track[]) => void
}

type Props = {
  onTrackChange: (id: string | null) => void
  onPlayback: (playing: boolean) => void
}

function letterOf(name: string) {
  return Array.from(name)[0] || '•'
}

function Disc({ name, spinning, small }: { name: string; spinning: boolean; small?: boolean }) {
  return (
    <div className={`disc${small ? ' small' : ''}${spinning ? ' on' : ''}`} aria-hidden="true">
      <strong>{letterOf(name)}</strong>
    </div>
  )
}

export const Player = forwardRef<PlayerHandle, Props>(function Player({ onTrackChange, onPlayback }, ref) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const audioRef = useRef<HTMLAudioElement>(null)
  const queueRef = useRef<Track[]>([])
  const trackRef = useRef<Track | null>(null)
  const beginRef = useRef<(track: Track) => void>(() => undefined)
  const toggleRef = useRef<() => void>(() => undefined)
  const skipRef = useRef<(delta: number) => void>(() => undefined)
  const goRef = useRef<(step: 1 | -1, fromEnded?: boolean) => void>(() => undefined)
  const onTrackRef = useRef(onTrackChange)
  const onPlaybackRef = useRef(onPlayback)
  const errorForRef = useRef('Soubor nejde přehrát.')
  onTrackRef.current = onTrackChange
  onPlaybackRef.current = onPlayback

  const [track, setTrack] = useState<Track | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [current, setCurrent] = useState(0)
  const [duration, setDuration] = useState(0)
  const [error, setError] = useState('')
  const dragging = useRef(false)

  function activeElement() {
    const currentTrack = trackRef.current
    if (!currentTrack) return null
    return currentTrack.kind === 'video' ? videoRef.current : audioRef.current
  }

  function failureText(next: Track) {
    if (next.source === 'link') {
      return 'Odkaz se nepřehrál. Soubor musí být sdílený pro každého s odkazem a v MP4, MOV, MP3 nebo M4A.'
    }
    if (next.source === 'drive') return 'Soubor z Disku se nepřehrál. Zkus se připojit znovu.'
    return 'Ukázku se nepodařilo načíst.'
  }

  function begin(next: Track) {
    const video = videoRef.current
    const audio = audioRef.current
    if (!video || !audio) return
    trackRef.current = next
    errorForRef.current = failureText(next)
    setTrack(next)
    setError('')
    setCurrent(0)
    setDuration(next.durationMs ? next.durationMs / 1000 : 0)
    onTrackRef.current(next.id)
    const el = next.kind === 'video' ? video : audio
    const other = next.kind === 'video' ? audio : video
    other.pause()
    other.removeAttribute('src')
    other.load()
    el.src = next.src
    const pending = el.play()
    if (pending) {
      pending.catch(() => {
        setPlaying(false)
        onPlaybackRef.current(false)
        setError('Přehrání se nepovedlo. Klepni na přehrát ještě jednou.')
      })
    }
  }
  beginRef.current = begin

  function toggle() {
    const el = activeElement()
    if (!el) return
    if (el.paused) {
      void el.play().catch(() => setError('Klepni na přehrát ještě jednou.'))
    } else {
      el.pause()
    }
  }
  toggleRef.current = toggle

  function skip(delta: number) {
    const el = activeElement()
    if (!el) return
    const limit = Number.isFinite(el.duration) ? el.duration : el.currentTime + Math.abs(delta)
    el.currentTime = Math.min(Math.max(0, el.currentTime + delta), limit)
  }
  skipRef.current = skip

  function go(step: 1 | -1, fromEnded = false) {
    const queue = queueRef.current
    const index = queue.findIndex((item) => item.id === trackRef.current?.id)
    if (step < 0 && !fromEnded) {
      const el = activeElement()
      if (el && el.currentTime > 3) {
        el.currentTime = 0
        return
      }
    }
    const following = queue[index + step]
    if (following) beginRef.current(following)
    else if (fromEnded) {
      setPlaying(false)
      onPlaybackRef.current(false)
    }
  }
  goRef.current = go

  useImperativeHandle(ref, () => ({
    play(next, queue) {
      queueRef.current = queue
      setExpanded(true)
      begin(next)
    },
  }))

  useEffect(() => {
    const video = videoRef.current
    const audio = audioRef.current
    if (!video || !audio) return
    const onTime = () => {
      const el = activeElement()
      if (!el || dragging.current) return
      setCurrent(el.currentTime || 0)
      if ('mediaSession' in navigator && Number.isFinite(el.duration) && el.duration > 0) {
        try {
          navigator.mediaSession.setPositionState({
            duration: el.duration,
            playbackRate: 1,
            position: Math.min(el.currentTime, el.duration),
          })
        } catch {
          /* iOS někdy pozici zamítne, přehrávání tím nespadne */
        }
      }
    }
    const onMeta = () => {
      const el = activeElement()
      if (el && Number.isFinite(el.duration)) setDuration(el.duration)
    }
    const onPlay = () => {
      setPlaying(true)
      onPlaybackRef.current(true)
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing'
    }
    const onPause = () => {
      setPlaying(false)
      onPlaybackRef.current(false)
      if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused'
    }
    const onEnded = () => goRef.current(1, true)
    const onError = (event: Event) => {
      const el = event.currentTarget as HTMLMediaElement
      if (el !== activeElement() || !el.getAttribute('src')) return
      setPlaying(false)
      onPlaybackRef.current(false)
      setError(errorForRef.current)
    }
    for (const el of [video, audio]) {
      el.addEventListener('timeupdate', onTime)
      el.addEventListener('durationchange', onMeta)
      el.addEventListener('play', onPlay)
      el.addEventListener('pause', onPause)
      el.addEventListener('ended', onEnded)
      el.addEventListener('error', onError)
    }
    return () => {
      for (const el of [video, audio]) {
        el.removeEventListener('timeupdate', onTime)
        el.removeEventListener('durationchange', onMeta)
        el.removeEventListener('play', onPlay)
        el.removeEventListener('pause', onPause)
        el.removeEventListener('ended', onEnded)
        el.removeEventListener('error', onError)
      }
    }
  }, [])

  useEffect(() => {
    if (!track || !('mediaSession' in navigator)) return
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.name,
      artist: track.source === 'sample' ? 'Ukázka' : 'Google Drive',
    })
    const pairs: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', () => toggleRef.current()],
      ['pause', () => toggleRef.current()],
      ['nexttrack', () => goRef.current(1)],
      ['previoustrack', () => goRef.current(-1)],
      ['seekbackward', () => skipRef.current(-15)],
      ['seekforward', () => skipRef.current(15)],
    ]
    for (const [action, handler] of pairs) {
      try {
        navigator.mediaSession.setActionHandler(action, handler)
      } catch {
        /* starší iOS některá gesta nemá */
      }
    }
    return () => {
      for (const [action] of pairs) {
        try {
          navigator.mediaSession.setActionHandler(action, null)
        } catch {
          /* stejně jako výš */
        }
      }
    }
  }, [track])

  useEffect(() => {
    document.title = track ? `${track.name} · Přehraj` : 'Přehraj'
  }, [track])

  useEffect(() => {
    document.body.classList.toggle('has-player', Boolean(track) && !expanded)
    document.body.classList.toggle('player-open', expanded)
    return () => {
      document.body.classList.remove('has-player', 'player-open')
    }
  }, [track, expanded])

  useEffect(() => {
    if (!expanded) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpanded(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [expanded])

  const shownDuration = duration || (track?.durationMs ? track.durationMs / 1000 : 0)
  const pct = shownDuration > 0 ? Math.min(100, (current / shownDuration) * 100) : 0

  function scrubTo(clientX: number, target: HTMLElement) {
    const el = activeElement()
    const limit = el && Number.isFinite(el.duration) ? el.duration : shownDuration
    if (!el || !limit) return
    const rect = target.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    el.currentTime = ratio * limit
    setCurrent(el.currentTime)
  }

  function fullscreen() {
    const video = videoRef.current
    if (!video) return
    const webkit = video as HTMLVideoElement & { webkitEnterFullscreen?: () => void }
    if (typeof webkit.webkitEnterFullscreen === 'function') {
      webkit.webkitEnterFullscreen()
      return
    }
    void video.requestFullscreen?.()
  }

  const videoClass = !track || track.kind !== 'video' ? 'media-hidden' : expanded ? 'media-theater' : 'media-mini'

  return (
    <>
      <video ref={videoRef} className={videoClass} playsInline preload="none" />
      <audio ref={audioRef} className="audio-el" preload="none" />
      {track && !expanded && (
        <div className="dock">
          <button className="dock-main" type="button" onClick={() => setExpanded(true)}>
            <span className="dock-thumb">
              {track.kind === 'audio' && <Disc name={track.name} spinning={playing} small />}
            </span>
            <span className="dock-copy">
              <span className="dock-title">{track.name}</span>
              <span className="dock-sub">{track.detail}</span>
            </span>
          </button>
          <button className="dock-play" type="button" onClick={toggle} aria-label={playing ? 'Pozastavit' : 'Přehrát'}>
            {playing ? <IconPause /> : <IconPlay />}
          </button>
          <span className="dock-progress" style={{ width: `${pct}%` }} />
        </div>
      )}
      {track && expanded && (
        <button className="scrim" type="button" aria-label="Skrýt přehrávač" onClick={() => setExpanded(false)} />
      )}
      {track && expanded && (
        <div className={`theater ${track.kind}`} role="dialog" aria-modal="true" aria-label="Přehrávač">
          <div className="theater-top">
            <button className="icon-btn" type="button" onClick={() => setExpanded(false)} aria-label="Skrýt přehrávač">
              <IconChevron />
            </button>
          </div>
          {track.kind === 'audio' && <Disc name={track.name} spinning={playing} />}
          <div className="theater-bottom">
            <h2>{track.name}</h2>
            <p className="quiet">{track.detail}</p>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            {error && track.source === 'link' && (
              <button
                className="ghost"
                type="button"
                onClick={() => begin({ ...track, kind: track.kind === 'video' ? 'audio' : 'video' })}
              >
                Zkusit jako {track.kind === 'video' ? 'zvuk' : 'video'}
              </button>
            )}
            <div className="times">
              <span>{formatTime(current)}</span>
              <span>{formatTime(shownDuration)}</span>
            </div>
            <div
              className="scrub"
              role="slider"
              tabIndex={0}
              aria-label="Pozice"
              aria-valuemin={0}
              aria-valuemax={Math.round(shownDuration)}
              aria-valuenow={Math.round(current)}
              onPointerDown={(event) => {
                dragging.current = true
                event.currentTarget.setPointerCapture(event.pointerId)
                scrubTo(event.clientX, event.currentTarget)
              }}
              onPointerMove={(event) => {
                if (dragging.current) scrubTo(event.clientX, event.currentTarget)
              }}
              onPointerUp={(event) => {
                dragging.current = false
                scrubTo(event.clientX, event.currentTarget)
              }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowRight') skip(5)
                if (event.key === 'ArrowLeft') skip(-5)
              }}
            >
              <span className="scrub-fill" style={{ width: `${pct}%` }} />
            </div>
            <div className="transport">
              <button className="round" type="button" onClick={() => skip(-15)} aria-label="O 15 sekund zpět">
                −15
              </button>
              <button className="play-main" type="button" onClick={toggle} aria-label={playing ? 'Pozastavit' : 'Přehrát'}>
                {playing ? <IconPause size={28} /> : <IconPlay size={28} />}
              </button>
              <button className="round" type="button" onClick={() => skip(15)} aria-label="O 15 sekund vpřed">
                +15
              </button>
            </div>
            <div className="secondary-actions">
              <button type="button" onClick={() => go(-1)}>
                Předchozí
              </button>
              <button type="button" onClick={() => go(1)}>
                Další
              </button>
              {track.kind === 'video' && (
                <button type="button" onClick={fullscreen}>
                  Celá obrazovka
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
})
