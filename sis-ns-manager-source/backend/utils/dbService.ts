import { SelfServiceCourse } from '../db/models/SelfServiceCourse.ts'
import { SelfServiceCourseResponsibility } from '../db/models/SelfServiceCourseResponsibility.ts'
import { TrackedNamespace } from '../db/models/TrackedNamespaces.ts'
import { sequelize } from '../db/sequelize.ts'
import { CLUSTER_NAME } from './config.ts'
import '../db/associations.ts'

export const createSelfServiceCourse = async (
    course_unit_realisation_code: string,
    source_course_name: string,
    start_date: string,
    end_date: string,
    self_service_enabled: boolean,
    allowing_teacher_username: string,
    demo_only: boolean,
    ns_prefix: string,
    usernames: string[]
): Promise<number> => {
  return sequelize.transaction(async transaction => {
    const now = new Date()
    const existingCourse = await SelfServiceCourse.findOne({
      where: {
        course_unit_realisation_code,
        self_service_enabled: false,
        cluster: CLUSTER_NAME
      },
      transaction,
      lock: transaction.LOCK.UPDATE,
    })

    let course: SelfServiceCourse

    if (existingCourse) {
      if (existingCourse.self_service_enabled || existingCourse.allowing_teacher_username !== null) {
        throw new Error('Self-provisioning is already enabled or paused')
      }
      course = existingCourse
      await course.update({
        self_service_enabled: true,
        start_date,
        end_date,
        allowing_teacher_username,
        demo_only,
        ns_prefix,
        updated_at: now
      }, { transaction })
    } else {
      course = await SelfServiceCourse.create({
      course_unit_realisation_code,
      source_course_name,
      start_date,
      end_date,
      self_service_enabled,
      cluster: CLUSTER_NAME,
      allowing_teacher_username,
      demo_only,
      ns_prefix,
      created_at: now,
      updated_at: now
      }, { transaction })
    }

    await SelfServiceCourseResponsibility.bulkCreate(
      [...new Set([...usernames, allowing_teacher_username])].map(username => ({
        self_service_course_id: course.id,
        responsible_person_id: username,
        demo_only,
        cluster: CLUSTER_NAME,
        created_at: now,
        updated_at: now
      })),
      { transaction }
    )

    return course.id
  })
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
          cluster: CLUSTER_NAME,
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
    where: { course_unit_realisation_code: course_code, cluster: CLUSTER_NAME }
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
        demo_only,
        cluster: CLUSTER_NAME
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
      demo_only: demo_only,
      cluster: CLUSTER_NAME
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
      cluster: CLUSTER_NAME,
      created_at: now,
      updated_at: now
    }))
  )
  return createdResponsibilities.map(r => r.id)
}

export const deleteTrackedNamespaceByCourse = async (
    self_service_course_id: number,
    namespace_name: string,
    demo_only: boolean
): Promise<number> => {
  return await TrackedNamespace.destroy({
    where: {
      self_service_course_id,
      namespace_name,
      demo_only,
      cluster: CLUSTER_NAME
    }
  })
}
