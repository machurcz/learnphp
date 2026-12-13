import type { Track } from './types'

export const samples: Track[] = [
  {
    id: 'sample-kvetiny',
    name: 'Květiny',
    kind: 'video',
    src: '/samples/kvetiny.mp4',
    poster: '/samples/kvetiny.jpg',
    durationMs: 5060,
    source: 'sample',
    detail: 'MP4 · ukázka CC0',
  },
  {
    id: 'sample-pas',
    name: 'Teplý pás',
    kind: 'video',
    src: '/samples/pas.mp4',
    poster: '/samples/pas.jpg',
    durationMs: 8000,
    source: 'sample',
    detail: 'MP4 · zkušební obraz',
  },
  {
    id: 'sample-akord',
    name: 'Držený akord',
    kind: 'audio',
    src: '/samples/akord.mp3',
    poster: null,
    durationMs: 16000,
    source: 'sample',
    detail: 'MP3 · zkušební tón',
  },
  {
    id: 'sample-rex',
    name: 'Řev',
    kind: 'audio',
    src: '/samples/rex.mp3',
    poster: null,
    durationMs: 2120,
    source: 'sample',
    detail: 'MP3 · ukázka CC0',
  },
]
