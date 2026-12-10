import axios from 'axios'

export const allowSelfProvisioning = async (
  courseId: string,
  courseName: string,
  startDate: string,
  endDate: string,
  nsPrefix: string,
  usernames: string[] = []
) => {
  const { data } = await axios.post(`/api/db/self-service-courses/${encodeURIComponent(courseId)}/allow`, {
    nsPrefix,
    usernames,
    courseName,
    startDate,
    endDate
  })
  return data
}

export const updateSelfServiceCourseManualUsers = async (
  courseId: string,
  added: string[] = [],
  removed: string[] = []
) => {
  const { data } = await axios.put(`/api/db/self-service-courses/${encodeURIComponent(courseId)}/manual-users`, {
    added,
    removed
  })
  return data
}

export const addSelfServiceCourseManualUsers = async (
  courseId: string,
  usernames: string[] = []
) => {
  const { data } = await axios.post(`/api/db/self-service-courses/${encodeURIComponent(courseId)}/manual-users`, {
    usernames
  })
  return data
}

export const deleteSelfServiceCourseManualUsers = async (
  courseId: string,
  usernames: string[] = []
) => {
  const { data } = await axios.delete(`/api/db/self-service-courses/${encodeURIComponent(courseId)}/manual-users`, {
    data: { usernames }
  })
  return data
}

export const errorMessage = (err: unknown, fallback: string) => {
  if (axios.isAxiosError(err)) {
    return (err.response?.data as { message?: string })?.message ?? err.message
  }
  return fallback
}

export const pauseSelfProvisioning = async (
  courseId: string
) => {
  const { data } = await axios.post(`/api/db/self-service-courses/${encodeURIComponent(courseId)}/pause`)
  return data
}

export const resumeSelfProvisioning = async (
  courseId: string
) => {
  const { data } = await axios.post(`/api/db/self-service-courses/${encodeURIComponent(courseId)}/resume`)
  return data
}

export const disallowSelfProvisioning = async (
  courseId: string
) => {
  const { data } = await axios.post(`/api/db/self-service-courses/${encodeURIComponent(courseId)}/disallow`)
  return data
}
