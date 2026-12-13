const REASONS: Record<string, string> = {
  accessNotConfigured: 'V Google Cloud není zapnuté Drive API.',
  insufficientFilePermissions: 'K tomuhle souboru nemáš přístup.',
  insufficientPermissions: 'Chybí oprávnění ke čtení Disku. Připoj ho znovu.',
  authError: 'Přihlášení vypršelo. Připoj Drive znovu.',
  rateLimitExceeded: 'Disk teď odpovídá moc pomalu. Zkus to za chvíli.',
  userRateLimitExceeded: 'Disk teď odpovídá moc pomalu. Zkus to za chvíli.',
  dailyLimitExceeded: 'Došel denní limit Google Drive API.',
}

export function driveErrorMessage(reason: string | null): string {
  if (reason && REASONS[reason]) return REASONS[reason]
  return 'Disk se nepodařilo načíst.'
}

export async function readReason(res: Response): Promise<string | null> {
  try {
    const data = (await res.json()) as { error?: { errors?: { reason?: unknown }[]; status?: unknown } }
    const reason = data?.error?.errors?.[0]?.reason ?? data?.error?.status
    if (typeof reason !== 'string' || !/^[A-Za-z]+$/.test(reason)) return null
    return reason
  } catch {
    return null
  }
}
