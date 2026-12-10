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

const useApi = <T = unknown,>(
  queryKey: string | readonly unknown[],
  endPoint: string,
  method: string,
  jsonBody?: Record<string, unknown>,
  // `enabled: false` holds the request until a precondition is met (e.g. the
  // user has access).
  options: { enabled?: boolean } = {},
) => {
  const { data, isLoading, refetch } = useQuery<T>({
    queryKey: typeof queryKey === 'string' ? [queryKey] : queryKey,
    enabled: options.enabled ?? true,
    queryFn: async () => {
      const settings = generateSettings(method, jsonBody)
      const res = await fetch(endPoint, settings)
      return res.json() as Promise<T>
    },
  })

  return { data, isLoading, refetch }
}

export default useApi