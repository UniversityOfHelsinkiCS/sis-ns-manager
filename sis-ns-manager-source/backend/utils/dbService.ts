import { SelfServiceCourse } from '../db/models/SelfServiceCourse.ts'
import { SelfServiceCourseResponsibility } from '../db/models/SelfServiceCourseResponsibility.ts'
import { TrackedNamespace } from '../db/models/TrackedNamespaces.ts'
import { sequelize } from '../db/sequelize.ts'
import '../db/associations.ts'

const getDisabledSelfServiceCourseByCourseCode = async (
    course_unit_realisation_code: string
): Promise<SelfServiceCourse|null> => {
  return await SelfServiceCourse.findOne({
    where: {
      course_unit_realisation_code: course_unit_realisation_code,
      self_service_enabled: false
    }
  })
}

const enableSelfServiceCourse = async (
    self_service_course_id: number,
    start_date: string,
    end_date: string,
    allowing_teacher_username: string,
    demo_only: boolean,
    ns_prefix: string
): Promise<void> => {
  const now = new Date()
  await SelfServiceCourse.update(
    {
      self_service_enabled: true,
      start_date,
      end_date,
      allowing_teacher_username,
      demo_only,
      ns_prefix,
      updated_at: now
    },
    { where: { id: self_service_course_id } }
  )
}

export const createSelfServiceCourse = async (
    course_unit_realisation_code: string,
    source_course_name: string,
    start_date: string,
    end_date: string,
    self_service_enabled: boolean,
    allowing_teacher_username: string,
    demo_only: boolean,
    ns_prefix: string
): Promise<number> => {
  const now = new Date()
  const existingCourse = await getDisabledSelfServiceCourseByCourseCode(course_unit_realisation_code)
  if (existingCourse) {
    if (typeof allowing_teacher_username !== 'string' || allowing_teacher_username.length === 0) {
      throw new Error('Cannot re-enable self-service course without allowing teacher username')
    }
    await enableSelfServiceCourse(existingCourse.id, start_date, end_date, allowing_teacher_username, demo_only, ns_prefix)
    return existingCourse.id
  }
  const self_service_course = await SelfServiceCourse.create({
    course_unit_realisation_code,
    source_course_name,
    start_date,
    end_date,
    self_service_enabled,
    allowing_teacher_username,
    demo_only,
    ns_prefix,
    created_at: now,
    updated_at: now
  })
  return self_service_course.id
}

export const disableSelfServiceCourse = async (
    self_service_course_id: number
): Promise<void> => {
  const now = new Date()
  await SelfServiceCourse.update({
    self_service_enabled: false,
    updated_at: now,
    allowing_teacher_username: null
  },
    { where: { id: self_service_course_id } }
  )
  await SelfServiceCourseResponsibility.destroy({
    where: { self_service_course_id }
  })
}

export const pauseSelfServiceCourse = async (
    self_service_course_id: number
): Promise<void> => {
  const now = new Date()
  await SelfServiceCourse.update({
    self_service_enabled: false,
    updated_at: now
  },
    { where: { id: self_service_course_id } }
  )
}

export const resumeSelfServiceCourse = async (
    self_service_course_id: number
): Promise<void> => {
  const now = new Date()
  await SelfServiceCourse.update({
    self_service_enabled: true,
    updated_at: now
  },
    { where: { id: self_service_course_id } }
  )
}

export const deleteSelfServiceCourse = async (
    self_service_course_id: number
): Promise<void> => {
  await SelfServiceCourse.destroy({
    where: { id: self_service_course_id }
  })
}

export const deleteSelfServiceCourseManualUsers = async (
    self_service_course_id: number,
    usernames: string[]
): Promise<void> => {
  await SelfServiceCourseResponsibility.destroy({
    where: {
      self_service_course_id,
      responsible_person_id: usernames
    }
  })
}

export const updateSelfServiceCourseResponsibilities = async (
    self_service_course_id: number,
    added: string[],
    removed: string[],
    demo_only: boolean
): Promise<void> => {
  await sequelize.transaction(async (transaction) => {
    if (removed.length > 0) {
      await SelfServiceCourseResponsibility.destroy({
        where: {
          self_service_course_id,
          responsible_person_id: removed
        },
        transaction
      })
    }
    if (added.length > 0) {
      const now = new Date()
      await SelfServiceCourseResponsibility.bulkCreate(
        added.map(username => ({
          self_service_course_id,
          responsible_person_id: username,
          demo_only,
          created_at: now,
          updated_at: now
        })),
        { transaction }
      )
    }
  })
}

export const getSelfServiceCourseByCourseCode = async (
    course_code: string
): Promise<SelfServiceCourse|null> => {
  return await SelfServiceCourse.findOne({
    where: { course_unit_realisation_code: course_code }
  })
}

export const getTrackedSelfProvisionedNamespaces = async (
    self_service_course_code: string,
    demo_only: boolean = false
): Promise<{ namespaces: TrackedNamespace[] }> => {
  const namespaces = await TrackedNamespace.findAll({
    include: [{
      model: SelfServiceCourse,
      as: 'selfServiceCourse',
      where: {
        course_unit_realisation_code: self_service_course_code,
        demo_only
      }
    }]
  })
  return { namespaces }
}

export const getSelfServiceCourseManualUsers = async (
    self_service_course_code: string,
    demo_only: boolean = false
): Promise<{ usernames: string[] }> => {
  const course = await SelfServiceCourse.findOne({
    where: {
      course_unit_realisation_code: self_service_course_code,
      demo_only: demo_only
     },
    include: [{
      model: SelfServiceCourseResponsibility,
      as: 'responsibilities',
      attributes: ['responsible_person_id']
    }]
  })
  if (!course) {
    return {
      usernames: []
    }
  }
  return { usernames: course.responsibilities
    .map(user => user.responsible_person_id)
    .filter(username => username !== course.allowing_teacher_username)
  }
}

export const createSelfServiceCourseResponsibilities = async (
    self_service_course_id: number,
    responsibilities: string[],
    demo_only: boolean
): Promise<number[]> => {
  const now = new Date()
  const createdResponsibilities = await SelfServiceCourseResponsibility.bulkCreate(
    responsibilities.map(responsibility => ({
      self_service_course_id,
      responsible_person_id: responsibility,
      demo_only,
      created_at: now,
      updated_at: now
    }))
  )
  return createdResponsibilities.map(r => r.id)
}
