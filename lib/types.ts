export type TrackSource = 'sample' | 'drive' | 'link'

export type Track = {
  id: string
  name: string
  kind: 'video' | 'audio'
  src: string
  poster: string | null
  durationMs: number | null
  source: TrackSource
  detail: string
}
