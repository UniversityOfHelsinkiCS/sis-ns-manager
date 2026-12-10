import useApi, { ApiError } from './useApi'

type CurrentUser = {
  username: string
  isAllowed: boolean
}

const useRequiredUser = () => {
  const { data, isLoading, error, refetch } = useApi<CurrentUser>('user', '/api/user', 'GET')

  const isUnauthorized = error instanceof ApiError && error.status === 401

  return {
    user: isUnauthorized ? null : data ?? null,
    isLoading,
    isUnauthorized,
    error: isUnauthorized ? null : error,
    refetch,
  }
}

export default useRequiredUser