import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import './globals.css'

export const metadata: Metadata = {
  title: 'Přehraj',
  description: 'Přehrávač videí a MP3 z Google Drive pro iPhone.',
  applicationName: 'Přehraj',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Přehraj',
  },
  formatDetection: { telephone: false },
  icons: {
    icon: '/icon-192.png',
    apple: '/icon-180.png',
  },
}

export const viewport: Viewport = {
  themeColor: '#100e0c',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="cs">
      <body>
        {children}
        <noscript>
          <p className="noscript">Přehrávání na iPhonu potřebuje zapnutý JavaScript.</p>
        </noscript>
      </body>
    </html>
  )
}
