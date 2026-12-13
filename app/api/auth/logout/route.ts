import { clearSessionCookies, json } from '@/lib/access'
import { csrfBlock } from '@/lib/validate'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function POST(req: Request) {
  const blocked = csrfBlock(req)
  if (blocked) return blocked
  return json({ ok: true }, 200, clearSessionCookies())
}
