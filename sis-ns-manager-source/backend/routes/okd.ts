import express from 'express'
import type { User } from '../../common/types.ts'
import { getCourse, getStudentsByNumbers } from '../utils/sisService.ts'
import {
  getTrackedSelfProvisionedNamespaces,
  getSelfServiceCourseByCourseCode,
  deleteTrackedNamespaceByCourse
} from '../utils/dbService.ts'
import {
  PROVISIONER_ANNOTATION,
  END_DATE_ANNOTATION,
  COURSE_ANNOTATION,
  SELF_PROVISION_COURSE_ANNOTATION,
  SELF_PROVISION_END_DATE_ANNOTATION,
  SELF_PROVISION_PROVISIONER_ANNOTATION,
  listNamespacesByAnnotation,
  createProject,
  patchNamespaceAnnotations,
  grantNamespaceAdmin,
  getAdminGroupMembers,
  revokeNamespaceAdmin,
} from '../utils/okdClient.ts'
import { isDemoUser, isValidNamespaceName, isValidUsername } from '../utils/validations.ts'
import { demoNamespaces, getDemoNamespaceUsers } from '../utils/demoData.ts'
import requireAllowed from '../middleware/requireAllowed.ts'
import requireNamespaceOwner from '../middleware/requireNamespaceOwner.ts'
import requireCourseOwner from '../middleware/requireCourseOwner.ts'
import requireCourseNamespace from '../middleware/requireCourseNamespace.ts'

const okdRouter = express.Router()

const toDateString = (d: Date) => d.toISOString().slice(0, 10)

// GET /api/okd/namespaces — namespaces provisioned by the current user.
okdRouter.get('/namespaces', async (req, res) => {
  const user = req.user as User

  // The demo user has no real cluster; serve a fixed set so the UI (incl. the
  // Manage modal) can be exercised in development.
  if (isDemoUser(user)) {
    res.json(demoNamespaces)
    return
  }

  const namespaces = await listNamespacesByAnnotation(PROVISIONER_ANNOTATION, user.username)

  res.json(
    namespaces.map((ns) => ({
      name: ns.metadata?.name,
      created: ns.metadata?.creationTimestamp,
      endDate: ns.metadata?.annotations?.[END_DATE_ANNOTATION] ?? null,
      course: ns.metadata?.annotations?.[COURSE_ANNOTATION] ?? null,
    })),
  )
})

// GET /api/okd/namespaces/self-provisioned/:id — self-provisioned namespaces for a specific course
okdRouter.get('/namespaces/self-provisioned/:id', requireCourseOwner, async (req, res) => {
  const courseCode = req.params.id
  if (typeof courseCode !== 'string' || !courseCode) {
    res.status(400).json({ message: 'Invalid course code' })
    return
  }

  if (isDemoUser(req.user as User)) {
    const dbDemoNamespaces = await getTrackedSelfProvisionedNamespaces(courseCode, true)
    res.json(
      dbDemoNamespaces.namespaces.map((ns) => ({
        name: ns.namespace_name,
        created: ns.created_at,
        endDate: ns.selfServiceCourse?.end_date ?? null,
        course: ns.selfServiceCourse?.course_unit_realisation_code ?? null,
        provisioner: ns.provisioner_username ?? null,
      }))
    )
    return
  }

  const namespaces = await listNamespacesByAnnotation(SELF_PROVISION_COURSE_ANNOTATION, courseCode)

  res.json(
    namespaces.map((ns) => ({
      name: ns.metadata?.name,
      created: ns.metadata?.creationTimestamp,
      endDate: ns.metadata?.annotations?.[SELF_PROVISION_END_DATE_ANNOTATION] ?? null,
      course: ns.metadata?.annotations?.[SELF_PROVISION_COURSE_ANNOTATION] ?? null,
      provisioner: ns.metadata?.annotations?.[SELF_PROVISION_PROVISIONER_ANNOTATION] ?? null,
    })),
  )
})

// DELETE /api/okd/namespaces/self-provisioned/:id/delete/:nsName — delete a self-provisioned namespace
okdRouter.delete('/namespaces/self-provisioned/:id/delete/:nsName', [requireCourseOwner, requireCourseNamespace], async (req, res) => {
  const user = req.user as User
  const name = req.params.nsName
  const courseCode = req.params.id
  if (typeof name !== 'string') {
    res.status(400).json({ message: 'Invalid namespace name' })
    return
  }

  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  const endDate = toDateString(tomorrow)

  if (isDemoUser(user)) {
    // Simply delete the tracked namespace from the database when the user is a demo user
    const course = await getSelfServiceCourseByCourseCode(courseCode)
    if (!course) {
      res.status(404).json({ message: 'Course not found' })
      return
    }
    const deletedCount = await deleteTrackedNamespaceByCourse(course.id, name, true)
    if (deletedCount === 0) {
      res.status(404).json({ message: `Namespace ${name} not found for this course` })
      return
    }
    res.json({ name, endDate, deletedCount })
    return
  }

  await patchNamespaceAnnotations(name, { [SELF_PROVISION_END_DATE_ANNOTATION]: endDate })

  res.json({ name, endDate })
})

// PUT /api/okd/namespaces/self-provisioned/:id/users — update manual users for all self-provisioned namespaces of the given course.
okdRouter.put('/namespaces/self-provisioned/:id/users', requireCourseOwner, async (req, res) => {
  const user = req.user as User
  const courseId = req.params.id
  if (typeof courseId !== 'string') {
    res.status(400).json({ message: 'Invalid courseId' })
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
    res.status(400).json({ message: `Invalid username(s): ${invalidAdded.join(', ')}` })
    return
  }
  if (invalidRemoved.length > 0) {
    res.status(400).json({ message: `Invalid username(s): ${invalidRemoved.join(', ')}` })
    return
  }

  if (isDemoUser(user)) {
    res.status(201).json({ courseId })
    return
  }

  const namespaces = await listNamespacesByAnnotation(SELF_PROVISION_COURSE_ANNOTATION, courseId)
  if (namespaces.length === 0) {
    res.status(200).json({ courseId })
    return
  }
  if (added.length === 0 && removed.length === 0) {
    res.status(400).json({ message: 'No users to add or remove' })
    return
  }
  if (added.length > 0) {
    await Promise.all(namespaces.map(ns => grantNamespaceAdmin(ns.metadata?.name as string, added)))
  }
  if (removed.length > 0) {
    await Promise.all(namespaces.map(ns => revokeNamespaceAdmin(ns.metadata?.name as string, removed)))
  }
  res.status(201).json({ courseId })
})

// POST /api/okd/namespaces/self-provisioned/:id/users — add manual users to all self-provisioned namespaces of the given course.
okdRouter.post('/namespaces/self-provisioned/:id/users', requireCourseOwner, async (req, res) => {
  const user = req.user as User
  const courseId = req.params.id
  if (typeof courseId !== 'string') {
    res.status(400).json({ message: 'Invalid courseId' })
    return
  }

  if (isDemoUser(user)) {
    res.status(201).json({ courseId })
    return
  }

  const namespaces = await listNamespacesByAnnotation(SELF_PROVISION_COURSE_ANNOTATION, courseId)

  const { usernames: manualUsernames } = req.body as {
    usernames?: string[]
  }
  const extraUsernames = Array.isArray(manualUsernames) ? manualUsernames : []
  const invalid = extraUsernames.filter((u) => !isValidUsername(u))
  if (invalid.length > 0) {
    res.status(400).json({ message: `Invalid username(s): ${invalid.join(', ')}` })
    return
  }

  await Promise.all(namespaces.map(ns => grantNamespaceAdmin(ns.metadata?.name as string, extraUsernames)))
  res.status(201).json({ courseId })
})

// DELETE /api/okd/namespaces/self-provisioned/:id/users — remove manual users from all self-provisioned namespaces of the given course.
okdRouter.delete('/namespaces/self-provisioned/:id/users', requireCourseOwner, async (req, res) => {
  const user = req.user as User
  const courseId = req.params.id
  if (typeof courseId !== 'string') {
    res.status(400).json({ message: 'Invalid courseId' })
    return
  }

  const { usernames: manualUsernames } = req.body as {
    usernames?: string[]
  }
  const extraUsernames = Array.isArray(manualUsernames) ? manualUsernames : []
  const invalid = extraUsernames.filter((u) => !isValidUsername(u))
  if (invalid.length > 0) {
    res.status(400).json({ message: `Invalid username(s): ${invalid.join(', ')}` })
    return
  }

  if (isDemoUser(user)) {
    res.status(201).json({ courseId })
    return
  }

  const namespaces = await listNamespacesByAnnotation(SELF_PROVISION_COURSE_ANNOTATION, courseId)
  await Promise.all(namespaces.map(ns => revokeNamespaceAdmin(ns.metadata?.name as string, extraUsernames)))
  res.status(201).json({ courseId })
})

// POST /api/okd/namespaces/:id — self-provision the namespace :id for a course.
// The course (looked up by body.courseId) supplies the end date, which is
// stamped as an annotation for the pruner to act on. body.usernames are extra
// uids the teacher typed in directly (e.g. a TA who isn't on the course
// roster) - granted admin in the same call as the teacher, as-is, deliberately
// skipping a SIS lookup: the teacher's own assertion is the source of truth
// here, only format-checked before it reaches the cluster.
okdRouter.post('/namespaces/:id', requireAllowed, async (req, res) => {
  const user = req.user as User
  const name = req.params.id
  if (!isValidNamespaceName(name)) {
    res.status(400).json({
      message: 'Invalid namespace name: use 1–63 lowercase letters, digits and hyphens',
    })
    return
  }

  const { courseId, usernames: manualUsernames } = req.body as {
    courseId?: string
    usernames?: string[]
  }
  if (!courseId) {
    res.status(400).json({ message: 'courseId is required' })
    return
  }

  const extraUsernames = Array.isArray(manualUsernames) ? manualUsernames : []
  const invalid = extraUsernames.filter((u) => !isValidUsername(u))
  if (invalid.length > 0) {
    res.status(400).json({ message: `Invalid username(s): ${invalid.join(', ')}` })
    return
  }

  const course = await getCourse(user, courseId)
  if (!course) {
    res.status(404).json({ message: 'Course not found' })
    return
  }

  const courseEndDate = new Date(course.activityPeriod.endDate as string)
  courseEndDate.setDate(courseEndDate.getDate() + 60)
  const endDate = toDateString(courseEndDate)

  // Demo user: skip the cluster, report success so the flow can be walked through.
  if (isDemoUser(user)) {
    res.status(201).json({ name, endDate })
    return
  }

  await createProject(name, name)
  await patchNamespaceAnnotations(name, {
    [PROVISIONER_ANNOTATION]: user.username,
    [END_DATE_ANNOTATION]: endDate,
    [COURSE_ANNOTATION]: courseId,
  })
  // Grant the provisioner - and any manually-added usernames for this
  // namespace - admin in the namespace they just created. This covers both a
  // single course namespace and each group namespace (one POST per group), so
  // the teacher always has admin on everything they provision, alongside
  // whoever else they named for that particular namespace.
  await grantNamespaceAdmin(name, [...new Set([user.username, ...extraUsernames])])

  res.status(201).json({ name, endDate })
})

// DELETE /api/okd/namespaces/:id — schedule deletion by setting the end date to
// tomorrow, so the pruner removes the namespace on its next run.
okdRouter.delete('/namespaces/:id', [requireAllowed, requireNamespaceOwner], async (req, res) => {
  const user = req.user as User
  const name = req.params.id

  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  const endDate = toDateString(tomorrow)

  if (isDemoUser(user)) {
    res.json({ name, endDate })
    return
  }

  await patchNamespaceAnnotations(name, { [END_DATE_ANNOTATION]: endDate })

  res.json({ name, endDate })
})

// GET /api/okd/namespaces/:id/users — usernames that currently have admin in
// the namespace (its admin Group's members). Read-only; lets the UI mark
// students who are already in a group when adding more groups to a course.
okdRouter.get('/namespaces/:id/users', [requireAllowed, requireNamespaceOwner], async (req, res) => {
  const user = req.user as User
  const name = req.params.id

  const users = isDemoUser(user) ? getDemoNamespaceUsers(name) : await getAdminGroupMembers(name)

  res.json({ namespace: name, users })
})

// POST /api/okd/namespaces/:id/users — grant users admin in the namespace.
// body.studentNumbers are course students, resolved through SIS: their uid is
// derived from eduPersonPrincipalName (the part before '@'). body.usernames are
// uids the teacher typed in directly (e.g. adding a TA to an existing group) -
// granted as-is without a SIS lookup, like the manual usernames at creation,
// only format-checked. Either or both may be given.
okdRouter.post('/namespaces/:id/users', [requireAllowed, requireNamespaceOwner], async (req, res) => {
  const user = req.user as User
  const name = req.params.id

  const { studentNumbers, usernames: manualUsernames } = req.body as {
    studentNumbers?: string[]
    usernames?: string[]
  }
  const numbers = Array.isArray(studentNumbers) ? studentNumbers : []
  const directUsernames = Array.isArray(manualUsernames) ? manualUsernames : []
  if (numbers.length === 0 && directUsernames.length === 0) {
    res.status(400).json({ message: 'studentNumbers or usernames is required' })
    return
  }

  const invalid = directUsernames.filter((u) => !isValidUsername(u))
  if (invalid.length > 0) {
    res.status(400).json({ message: `Invalid username(s): ${invalid.join(', ')}` })
    return
  }

  let studentUsernames: string[] = []
  if (numbers.length > 0) {
    const students = await getStudentsByNumbers(user, numbers)

    // A non-empty request that resolves to zero SIS records means the lookup
    // failed rather than succeeded with an empty set — surface it instead of
    // returning a misleading 201 that grants no one.
    if (students.length === 0) {
      res.status(502).json({
        message: 'SIS returned no records for the given student numbers',
      })
      return
    }

    studentUsernames = students
      .map((student) => student.eduPersonPrincipalName?.split('@')[0])
      .filter((uid): uid is string => Boolean(uid))
  }

  const usernames = [...new Set([...studentUsernames, ...directUsernames])]

  if (!isDemoUser(user)) {
    await grantNamespaceAdmin(name, usernames)
  }

  res.status(201).json({ namespace: name, users: usernames })
})

export default okdRouter
