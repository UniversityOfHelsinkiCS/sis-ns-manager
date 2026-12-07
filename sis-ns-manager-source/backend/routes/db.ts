import express from 'express'
import type { User } from '../../common/types.ts'
import requireCourseOwner from '../middleware/requireCourseOwner.ts'
import { isValidUsername } from '../utils/validations.ts'
import { demoOnly } from '../utils/config.ts'
import {
  createSelfServiceCourse,
  deleteSelfServiceCourse,
  getSelfServiceCourseByCourseCode,
  getTrackedSelfProvisionedNamespaces,
  getSelfServiceCourseManualUsers,
  createSelfServiceCourseResponsibilities,
  deleteSelfServiceCourseManualUsers,
  disableSelfServiceCourse,
  pauseSelfServiceCourse,
  resumeSelfServiceCourse,
  updateSelfServiceCourseResponsibilities,
} from '../utils/dbService.ts'

const dbRouter = express.Router()

// POST /api/db/self-service-courses/:id/allow — makes the course self-provisionable
dbRouter.post('/self-service-courses/:id/allow', requireCourseOwner, async (
  req: express.Request, res: express.Response
) => {
  try {
    const user = req.user as User
    const { id: courseId } = req.params
    const {
      nsPrefix,
      usernames,
      courseName,
      startDate,
      endDate
    } = req.body
    if (typeof courseId !== 'string') {
      console.error('Expected course ID as a string')
      res.status(400).send({ message: 'Course ID was expected as a string' })
      return
    }
    const courseEndDate = new Date(endDate as string)
    courseEndDate.setDate(courseEndDate.getDate() + 60)
    let selfServiceCourseId: number
    try {
      selfServiceCourseId = await createSelfServiceCourse(
        courseId, courseName, startDate, courseEndDate.toISOString(), true, user.username, demoOnly, nsPrefix
      )
    } catch (err) {
      console.error(err)
      res.status(500).send({ message: (err as Error).message })
      return
    }
    try {
      await createSelfServiceCourseResponsibilities(selfServiceCourseId, [...usernames, user.username], demoOnly)
      res.status(201).send({ nsPrefix, endDate })
    } catch (err) {
      await deleteSelfServiceCourse(selfServiceCourseId)
      console.error(err)
      res.status(500).send({ message: (err as Error).message })
      return
    }
  } catch (err) {
    console.error(err)
    res.status(500).send({ message: (err as Error).message })
  }
})

// POST /api/db/self-service-courses/:id/disallow — disallows self-provisioning for the course
dbRouter.post('/self-service-courses/:id/disallow', requireCourseOwner, async (
  req: express.Request, res: express.Response
) => {
  try {
    const { id: courseId } = req.params
    if (typeof courseId !== 'string') {
      console.error('Expected course ID as a string')
      res.status(400).send({ message: 'Course ID was expected as a string' })
      return
    }
    const selfServiceCourse = await getSelfServiceCourseByCourseCode(courseId)
    if (!selfServiceCourse) {
      res.status(404).send({ message: 'Self-service course not found' })
      return
    }
    await disableSelfServiceCourse(selfServiceCourse.id)
    res.status(200).send({ message: 'Self-provisioning disallowed' })
  } catch (err) {
    console.error(err)
    res.status(500).send({ message: (err as Error).message })
  }
})

// POST /api/db/self-service-courses/:id/pause — pauses self-provisioning for the course
dbRouter.post('/self-service-courses/:id/pause', requireCourseOwner, async (
  req: express.Request, res: express.Response
) => {
  try {
    const { id: courseId } = req.params
    if (typeof courseId !== 'string') {
      console.error('Expected course ID as a string')
      res.status(400).send({ message: 'Course ID was expected as a string' })
      return
    }
    const selfServiceCourse = await getSelfServiceCourseByCourseCode(courseId)
    if (!selfServiceCourse) {
      res.status(404).send({ message: 'Self-service course not found' })
      return
    }
    await pauseSelfServiceCourse(selfServiceCourse.id)
    res.status(200).send({ message: 'Self-provisioning paused' })
  } catch (err) {
    console.error(err)
    res.status(500).send({ message: (err as Error).message })
  }
})

// POST /api/db/self-service-courses/:id/resume — resumes self-provisioning for the course
dbRouter.post('/self-service-courses/:id/resume', requireCourseOwner, async (
  req: express.Request, res: express.Response
) => {
  try {
    const { id: courseId } = req.params
    if (typeof courseId !== 'string') {
      console.error('Expected course ID as a string')
      res.status(400).send({ message: 'Course ID was expected as a string' })
      return
    }
    const selfServiceCourse = await getSelfServiceCourseByCourseCode(courseId)
    if (!selfServiceCourse) {
      res.status(404).send({ message: 'Self-service course not found' })
      return
    }
    await resumeSelfServiceCourse(selfServiceCourse.id)
    res.status(200).send({ message: 'Self-provisioning resumed' })
  } catch (err) {
    console.error(err)
    res.status(500).send({ message: (err as Error).message })
  }
})

// GET /api/db/self-service-courses/:id — get details of the self-service courses for the given course
dbRouter.get('/self-service-courses/:id', requireCourseOwner, async (
  req: express.Request, res: express.Response
) => {
  try {
    const { id: courseCode } = req.params
    if (typeof courseCode !== 'string') {
      console.error('Expected course code as a string')
      res.status(400).send({ message: 'Course code was expected as a string' })
      return
    }
    const selfServiceCourse = await getSelfServiceCourseByCourseCode(courseCode)
    if (!selfServiceCourse) {
      res.json({ selfServiceCourse: null })
      return
    }
    res.json({
      selfServiceCourse: {
        courseCode: selfServiceCourse.course_unit_realisation_code,
        nsPrefix: selfServiceCourse.ns_prefix,
        selfServiceEnabled: selfServiceCourse.self_service_enabled,
        allowingTeacherUsername: selfServiceCourse.allowing_teacher_username,
        demoOnly: selfServiceCourse.demo_only,
        startDate: selfServiceCourse.start_date,
        endDate: selfServiceCourse.end_date
      }
    })
  } catch (err) {
    console.error(err)
    res.status(500).send({ message: (err as Error).message })
  }
})

// GET /api/db/self-service-courses/:id/self-provisioned-namespaces — get all self-provisioned namespaces for the given course
dbRouter.get('/self-service-courses/:id/self-provisioned-namespaces', requireCourseOwner, async (
  req: express.Request, res: express.Response
) => {
  try {
    const { id: courseId } = req.params
    if (typeof courseId !== 'string') {
      console.error('Expected course ID as a string')
      res.status(400).send({ message: 'Course ID was expected as a string' })
      return
    }
    const { namespaces } = await getTrackedSelfProvisionedNamespaces(courseId, demoOnly)
    res.json(namespaces.map(ns => ({
      id: ns.id,
      selfServiceCourseId: ns.self_service_course_id,
      provisionerUserId: ns.provisioner_user_id,
      provisionerUsername: ns.provisioner_username,
      namespaceName: ns.namespace_name,
      databaseRequested: ns.database_requested,
      demoOnly: ns.demo_only,
      courseName: ns.selfServiceCourse?.source_course_name ?? '',
      courseCode: ns.selfServiceCourse?.course_unit_realisation_code ?? '',
      createdAt: ns.created_at,
      updatedAt: ns.updated_at
    })))
  } catch (err) {
    console.error(err)
    res.status(500).send({ message: (err as Error).message })
  }
})

// GET /api/db/self-service-courses/:id/manual-users — get all manual admin users for the given course
dbRouter.get('/self-service-courses/:id/manual-users', requireCourseOwner, async (
  req: express.Request, res: express.Response
) => {
  try {
    const { id: courseId } = req.params
    if (typeof courseId !== 'string') {
      console.error('Expected course ID as a string')
      res.status(400).send({ message: 'Course ID was expected as a string' })
      return
    }
    const manualUsers = await getSelfServiceCourseManualUsers(courseId, demoOnly)
    res.json(manualUsers.usernames)
  } catch (err) {
    console.error(err)
    res.status(500).send({ message: (err as Error).message })
  }
})

// PUT /api/db/self-service-courses/:id/manual-users — update manual admin users for the given course
// Combines POST and DELETE to update the manual admin users for the given course
dbRouter.put('/self-service-courses/:id/manual-users', requireCourseOwner, async (
  req: express.Request, res: express.Response
) => {
  try {
    const courseCode = req.params.id
    if (typeof courseCode !== 'string') {
      console.error('Expected course code as a string')
      res.status(400).send({ message: 'Course code was expected as a string' })
      return
    }
    const { added: addedUsernames, removed: removedUsernames } = req.body as {
      added?: string[]
      removed?: string[]
    }
    const added = Array.isArray(addedUsernames) ? addedUsernames : []
    const removed = Array.isArray(removedUsernames) ? removedUsernames : []
    const invalidAdded = added.filter((u) => !isValidUsername(u))
    const invalidRemoved = removed.filter((u) => !isValidUsername(u))
    if (invalidAdded.length > 0) {
      res.status(400).send({ message: `Invalid username(s): ${invalidAdded.join(', ')}` })
      return
    }
    if (invalidRemoved.length > 0) {
      res.status(400).send({ message: `Invalid username(s): ${invalidRemoved.join(', ')}` })
      return
    }

    const selfServiceCourse = await getSelfServiceCourseByCourseCode(courseCode)
    if (!selfServiceCourse) {
      res.status(404).send({ message: 'Self-service course not found' })
      return
    }

    await updateSelfServiceCourseResponsibilities(selfServiceCourse.id, added, removed, selfServiceCourse.demo_only)
    res.status(200).send({ courseCode })
  } catch (err) {
    console.error(err)
    res.status(500).send({ message: (err as Error).message })
  }
})

// POST /api/db/self-service-courses/:id/manual-users — add manual admin users for the given course
dbRouter.post('/self-service-courses/:id/manual-users', requireCourseOwner, async (
  req: express.Request, res: express.Response
) => {
  try {
    const courseCode = req.params.id
    if (typeof courseCode !== 'string') {
      console.error('Expected course code as a string')
      res.status(400).send({ message: 'Course code was expected as a string' })
      return
    }
    const { usernames: manualUsernames } = req.body as {
      usernames?: string[]
    }
    const extraUsernames = Array.isArray(manualUsernames) ? manualUsernames : []
    const invalid = extraUsernames.filter((u) => !isValidUsername(u))
    if (invalid.length > 0) {
      res.status(400).send({ message: `Invalid username(s): ${invalid.join(', ')}` })
      return
    }

    const selfServiceCourse = await getSelfServiceCourseByCourseCode(courseCode)
    if (!selfServiceCourse) {
      res.status(404).send({ message: 'Self-service course not found' })
      return
    }

    await createSelfServiceCourseResponsibilities(selfServiceCourse.id, extraUsernames, selfServiceCourse.demo_only)
    res.status(201).send({ courseCode })
  } catch (err) {
    console.error(err)
    res.status(500).send({ message: (err as Error).message })
  }
})

// DELETE /api/db/self-service-courses/:id/manual-users — remove manual admin users for the given course
dbRouter.delete('/self-service-courses/:id/manual-users', requireCourseOwner, async (
  req: express.Request, res: express.Response
) => {
  try {
    const courseCode = req.params.id
    if (typeof courseCode !== 'string') {
      console.error('Expected course code as a string')
      res.status(400).send({ message: 'Course code was expected as a string' })
      return
    }
    const { usernames: manualUsernames } = req.body as {
      usernames?: string[]
    }
    const extraUsernames = Array.isArray(manualUsernames) ? manualUsernames : []
    const invalid = extraUsernames.filter((u) => !isValidUsername(u))
    if (invalid.length > 0) {
      res.status(400).send({ message: `Invalid username(s): ${invalid.join(', ')}` })
      return
    }

    const selfServiceCourse = await getSelfServiceCourseByCourseCode(courseCode)
    if (!selfServiceCourse) {
      res.status(404).send({ message: 'Self-service course not found' })
      return
    }

    await deleteSelfServiceCourseManualUsers(selfServiceCourse.id, extraUsernames)
    res.status(200).send({ courseCode })
  } catch (err) {
    console.error(err)
    res.status(500).send({ message: (err as Error).message })
  }
})

export default dbRouter
