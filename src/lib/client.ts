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
  const data = text ? JSON.parse(text) : {}
  if (!res.ok) {
    const message = (data as { error?: string }).error || `Request failed (${res.status})`
    throw new ApiError(message, res.status)
  }
  return data as T
}

// Downloads a file (e.g. the employee-directory CSV export) with the auth
// token attached, then triggers a browser save.
export async function apiDownload(path: string, fallbackName: string) {
  const res = await fetch(path, {
    cache: 'no-store',
  })
  if (!res.ok) {
    let message = `Download failed (${res.status})`
    try {
      const data = await res.json()
      if (data?.error) message = data.error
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
  return new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}
