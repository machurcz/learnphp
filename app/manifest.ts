import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Přehraj',
    short_name: 'Přehraj',
    description: 'Videa a MP3 z Google Drive.',
    start_url: '/',
    display: 'standalone',
    background_color: '#100e0c',
    theme_color: '#100e0c',
    lang: 'cs',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-180.png', sizes: '180x180', type: 'image/png' },
    ],
  }
}
