import { useQuery } from '@tanstack/react-query'

export const generateSettings = (
  method: string,
  jsonBody?: Record<string, unknown>,
): RequestInit => {
  const headers = new Headers()
  const settings: RequestInit = { method, headers }
  settings.method = method
  if (jsonBody) {
    headers.set('Content-Type', 'application/json')
    settings.headers = headers
    settings.body = JSON.stringify(jsonBody)
  }

  const loginAsUser = localStorage.getItem('loginAsUser')
  const loginAsUserId = loginAsUser ? JSON.parse(loginAsUser).id : ''
  if (loginAsUserId) {
    headers.set('x-login-as', loginAsUserId)
  }

  return settings
}

export class ApiError extends Error {
  public readonly status: number
  constructor(
    message: string,
    status: number,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

const useApi = <T = unknown,>(
  queryKey: string | readonly unknown[],
  endPoint: string,
  method: string,
  jsonBody?: Record<string, unknown>,
  // `enabled: false` holds the request until a precondition is met (e.g. the
  // user has access).
  options: {
    enabled?: boolean
    refetchInterval?: number | false
    validate?: (value: unknown) => boolean
  } = {},
) => {
  return useQuery<T>({
    queryKey: typeof queryKey === 'string' ? [queryKey] : queryKey,
    enabled: options.enabled ?? true,
    refetchInterval: options.refetchInterval,
    queryFn: async ({ signal }) => {
      const res = await fetch(endPoint, {
        ...generateSettings(method, jsonBody),
        signal,
      })

      if (!res.ok) {
        let message = `Request failed with status ${res.status}`
        if (res.headers.get('content-type')?.includes('application/json')) {
          try {
            const body: unknown = await res.json()
            if (typeof body === 'object' &&
                body !== null &&
                'message' in body &&
                typeof body.message === 'string'
            ) {
              message = body.message
            }
          } catch (error) {
            if (signal.aborted) throw error
            // Retain the HTTP status when the error body is invalid JSON
          }
        }
        throw new ApiError(message, res.status)
      }

      const data: unknown = await res.json()
      if (options.validate && !options.validate(data)) {
        throw new Error(`Unexpected response from ${endPoint}`)
      }
      return data as T
    },
    retry: (count, error) =>
      !(error instanceof ApiError && error.status >= 400 && error.status < 500) &&
        count < 2
  })
}

export default useApi