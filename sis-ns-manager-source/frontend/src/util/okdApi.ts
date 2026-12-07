import axios from 'axios'

export type NamespaceSummary = {
  name: string
  created: string
  endDate: string | null
  course: string | null
  provisioner: string | null
}

export const createNamespace = (name: string, courseId: string, usernames: string[] = []) =>
  axios.post(`/api/okd/namespaces/${encodeURIComponent(name)}`, { courseId, usernames })

export const addNamespaceUsers = (name: string, studentNumbers: string[]) =>
  axios.post(`/api/okd/namespaces/${encodeURIComponent(name)}/users`, {
    studentNumbers,
  })

// Grant usernames typed in by the teacher (no SIS lookup) admin in an existing
// namespace. Resolves to the usernames that were granted.
export const addNamespaceUsernames = async (name: string, usernames: string[]): Promise<string[]> => {
  const { data } = await axios.post<{ namespace: string; users: string[] }>(
    `/api/okd/namespaces/${encodeURIComponent(name)}/users`,
    { usernames },
  )
  return data.users
}

export const getNamespaceUsers = async (name: string): Promise<string[]> => {
  const { data } = await axios.get<{ namespace: string; users: string[] }>(
    `/api/okd/namespaces/${encodeURIComponent(name)}/users`,
  )
  return data.users
}

export const deleteNamespace = (name: string) =>
  axios.delete(`/api/okd/namespaces/${encodeURIComponent(name)}`)

export const updateSelfProvisionedNamespaceUsernames = async (courseId: string, added: string[], removed: string[]): Promise<string[]> => {
  const { data } = await axios.put<{ namespace: string; users: string[] }>(
    `/api/okd/namespaces/self-provisioned/${encodeURIComponent(courseId)}/users`,
    { added, removed },
  )
  return data.users
}

export const addSelfProvisionedNamespaceUsernames = async (courseId: string, usernames: string[]): Promise<string[]> => {
  const { data } = await axios.post<{ namespace: string; users: string[] }>(
    `/api/okd/namespaces/self-provisioned/${encodeURIComponent(courseId)}/users`,
    { usernames },
  )
  return data.users
}

export const deleteSelfProvisionedNamespaceUsernames = async (courseId: string, usernames: string[]): Promise<string[]> => {
  const { data } = await axios.delete<{ namespace: string; users: string[] }>(
    `/api/okd/namespaces/self-provisioned/${encodeURIComponent(courseId)}/users`,
    { data: { usernames } },
  )
  return data.users
}

export const deleteSelfProvisionedNamespace = (courseId: string, nsName: string) =>
  axios.delete(`/api/okd/namespaces/self-provisioned/${encodeURIComponent(courseId)}/delete/${encodeURIComponent(nsName)}`)

// Extracts a user-facing message from an axios error (the backend sends
// { message }), falling back to a generic string.
export const errorMessage = (err: unknown, fallback: string): string => {
  if (axios.isAxiosError(err)) {
    return (err.response?.data as { message?: string })?.message ?? err.message
  }
  return fallback
}
