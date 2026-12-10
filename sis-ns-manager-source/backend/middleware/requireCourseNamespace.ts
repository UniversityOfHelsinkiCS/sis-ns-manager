import type { NextFunction, Request, Response } from 'express'
import type { User } from '../../common/types.ts'
import { getNamespaceCourse } from '../utils/okdClient.ts'
import { isDemoUser, isValidNamespaceName } from '../utils/validations.ts'

// Ensure the namespace :nsName is part of the course code :id
const requireCourseNamespace = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  const user = req.user as User
  const courseCode = req.params.id
  const name = req.params.nsName

  if (!isValidNamespaceName(name)) {
    res.status(400).json({ message: 'Invalid namespace name' })
    return
  }

  // The demo user has no real cluster to query; treat its demo namespaces as
  // owned so the management flow can be exercised in development.
  if (isDemoUser(user)) {
    next()
    return
  }

  if ((await getNamespaceCourse(name)) !== courseCode) {
    res.status(403).json({ message: 'Namespace not part of the course' })
    return
  }

  next()
}

export default requireCourseNamespace
