const TOKEN_STORAGE_KEY = 'devvista_token'

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000'
).replace(/\/+$/, '')

export const getStoredToken = (): string | null => {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY)
  } catch {
    return null
  }
}

export const setStoredToken = (token: string): void => {
  localStorage.setItem(TOKEN_STORAGE_KEY, token)
}

export const clearStoredToken = (): void => {
  localStorage.removeItem(TOKEN_STORAGE_KEY)
}

export const resolveAssetUrl = (path?: string | null): string | null => {
  if (!path) return null
  if (/^https?:\/\//i.test(path)) return path
  const normalized = path.startsWith('/') ? path : `/${path}`
  return `${API_BASE_URL}${normalized}`
}

/**
 * Safely build a GitHub profile URL from githubUsername.
 * Works around the backend public route omitting "/${...}" in githubUrl.
 */
export const buildGithubProfileUrl = (
  githubUsername?: string | null
): string | null => {
  const cleaned = githubUsername?.trim()
  if (!cleaned) return null
  return `https://github.com/${encodeURIComponent(cleaned)}`
}

export class ApiError extends Error {
  status: number
  data: Record<string, unknown> | null

  constructor(
    message: string,
    status: number,
    data: Record<string, unknown> | null = null
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.data = data
  }
}

type UnauthorizedHandler = () => void
let onUnauthorized: UnauthorizedHandler | null = null

export const setUnauthorizedHandler = (
  handler: UnauthorizedHandler | null
): void => {
  onUnauthorized = handler
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown
  auth?: boolean
}

const parseJsonSafe = async (
  response: Response
): Promise<Record<string, unknown> | null> => {
  const text = await response.text()
  if (!text) return null
  try {
    return JSON.parse(text) as Record<string, unknown>
  } catch {
    return null
  }
}

export const apiFetch = async <T>(
  endpoint: string,
  options: RequestOptions = {}
): Promise<T> => {
  const { body, auth = true, headers: customHeaders, ...rest } = options
  const headers = new Headers(customHeaders)

  if (body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  if (auth) {
    const token = getStoredToken()
    if (token) {
      headers.set('Authorization', `Bearer ${token}`)
    }
  }

  const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`

  const response = await fetch(url, {
    ...rest,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

  const data = await parseJsonSafe(response)

  if (!response.ok) {
    const message =
      typeof data?.message === 'string'
        ? data.message
        : `Request failed with status ${response.status}`

    const isThirdPartyReconnect = data?.reconnectRequired === true
    if (
      response.status === 401 &&
      auth &&
      onUnauthorized &&
      !isThirdPartyReconnect
    ) {
      onUnauthorized()
    }

    throw new ApiError(message, response.status, data)
  }

  return data as T
}

export const apiUpload = async <T>(
  endpoint: string,
  formData: FormData
): Promise<T> => {
  const headers = new Headers()
  const token = getStoredToken()
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`

  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: formData,
  })

  const data = await parseJsonSafe(response)

  if (!response.ok) {
    const message =
      typeof data?.message === 'string'
        ? data.message
        : `Upload failed with status ${response.status}`

    const isThirdPartyReconnect = data?.reconnectRequired === true
    if (response.status === 401 && onUnauthorized && !isThirdPartyReconnect) {
      onUnauthorized()
    }

    throw new ApiError(message, response.status, data)
  }

  return data as T
}
