import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="shell">
      <p className="kicker">Přehraj</p>
      <h1>Tahle stránka tu není</h1>
      <Link className="primary" href="/">
        Zpět do knihovny
      </Link>
    </main>
  )
}
