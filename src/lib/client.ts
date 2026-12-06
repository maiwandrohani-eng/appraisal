import { dateLocale, tr, trMessage } from '@/lib/i18n'

// Same-origin API requests use the HttpOnly session cookie. Clear any legacy
// bearer token left by an earlier version after deployment.
export function clearLegacyToken() {
  if (typeof window !== 'undefined') window.localStorage.removeItem('inara.token')
}

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    cache: 'no-store',
  })
  const text = await res.text()
  let data: unknown = {}
  try {
    data = text ? JSON.parse(text) : {}
  } catch {
    // Not JSON (e.g. a platform error page or a timeout): report it plainly.
    data = { error: res.ok ? tr('The server sent an unexpected response.') : tr('The server is not responding properly (error {status}). Please try again.', { status: res.status }) }
    if (res.ok) throw new ApiError((data as { error: string }).error, res.status)
  }
  if (!res.ok) {
    // An expired or revoked session: tell the page to return to sign-in.
    // (A wrong password on the sign-in form is also a 401 — not a session issue.)
    if (res.status === 401 && !path.startsWith('/api/auth/') && typeof window !== 'undefined')
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT))
    const raw = (data as { error?: string }).error
    const message = raw ? trMessage(raw) : tr('Request failed ({status})', { status: res.status })
    throw new ApiError(message, res.status)
  }
  return data as T
}

export const SESSION_EXPIRED_EVENT = 'inara:session-expired'

// Downloads a file (e.g. the employee-directory CSV export) with the auth
// token attached, then triggers a browser save.
export async function apiDownload(path: string, fallbackName: string) {
  const res = await fetch(path, {
    cache: 'no-store',
  })
  if (!res.ok) {
    let message = tr('Download failed ({status})', { status: res.status })
    try {
      const data = await res.json()
      if (data?.error) message = trMessage(data.error)
    } catch {
      /* not JSON */
    }
    throw new ApiError(message, res.status)
  }
  const blob = await res.blob()
  const header = res.headers.get('content-disposition') ?? ''
  const match = header.match(/filename="?([^"]+)"?/)
  const name = match?.[1] ?? fallbackName
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export function formatDate(value?: string | Date | null): string {
  if (!value) return '—'
  return new Date(value).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' })
}
