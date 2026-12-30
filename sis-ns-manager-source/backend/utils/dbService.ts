import { SelfServiceCourse } from '../db/models/SelfServiceCourse.ts'
import { SelfServiceCourseResponsibility } from '../db/models/SelfServiceCourseResponsibility.ts'
import { TrackedNamespace } from '../db/models/TrackedNamespaces.ts'
import { sequelize } from '../db/sequelize.ts'
import { CLUSTER_NAME, demoOnly } from './config.ts'
import '../db/associations.ts'

export const createSelfServiceCourse = async (
    course_unit_realisation_code: string,
    source_course_name: string,
    start_date: string,
    end_date: string,
    self_service_enabled: boolean,
    allowing_teacher_username: string,
    ns_prefix: string,
    usernames: string[]
): Promise<number> => {
  return sequelize.transaction(async transaction => {
    const now = new Date()
    const existingCourse = await SelfServiceCourse.findOne({
      where: {
        course_unit_realisation_code,
        self_service_enabled: false,
        cluster: CLUSTER_NAME,
        demo_only: demoOnly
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
        demo_only: demoOnly,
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
      demo_only: demoOnly,
      ns_prefix,
      created_at: now,
      updated_at: now
      }, { transaction })
    }

    await SelfServiceCourseResponsibility.bulkCreate(
      [...new Set([...usernames, allowing_teacher_username])].map(username => ({
        self_service_course_id: course.id,
        responsible_person_id: username,
        demo_only: demoOnly,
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
  {
    where: {
      id: self_service_course_id,
      demo_only: demoOnly,
      cluster: CLUSTER_NAME
    }
  }
  )
  await SelfServiceCourseResponsibility.destroy({
    where: {
      self_service_course_id,
      demo_only: demoOnly,
      cluster: CLUSTER_NAME
    }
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
  {
    where: {
      id: self_service_course_id,
      demo_only: demoOnly,
      cluster: CLUSTER_NAME
    }
  }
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
  {
    where: {
      id: self_service_course_id,
      demo_only: demoOnly,
      cluster: CLUSTER_NAME
    }
  }
  )
}

export const deleteSelfServiceCourse = async (
    self_service_course_id: number
): Promise<void> => {
  await SelfServiceCourse.destroy({
    where: { 
      id: self_service_course_id,
      demo_only: demoOnly,
      cluster: CLUSTER_NAME
    }
  })
}

export const updateSelfServiceCourseResponsibilities = async (
    self_service_course_id: number,
    added: string[],
    removed: string[],
): Promise<void> => {
  await sequelize.transaction(async (transaction) => {
    if (removed.length > 0) {
      await SelfServiceCourseResponsibility.destroy({
        where: {
          self_service_course_id,
          responsible_person_id: removed,
          demo_only: demoOnly,
          cluster: CLUSTER_NAME,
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
          demo_only: demoOnly,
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
    where: {
      course_unit_realisation_code: course_code,
      cluster: CLUSTER_NAME,
      demo_only: demoOnly,
    }
  })
}

export const getTrackedSelfProvisionedNamespaces = async (
    self_service_course_code: string,
): Promise<{ namespaces: TrackedNamespace[] }> => {
  const namespaces = await TrackedNamespace.findAll({
    include: [{
      model: SelfServiceCourse,
      as: 'selfServiceCourse',
      where: {
        course_unit_realisation_code: self_service_course_code,
        demo_only: demoOnly,
        cluster: CLUSTER_NAME
      }
    }],
    where: {
      demo_only: demoOnly,
      cluster: CLUSTER_NAME
    }
  })
  return { namespaces }
}

export const getSelfServiceCourseManualUsers = async (
    self_service_course_code: string,
): Promise<{ usernames: string[] }> => {
  const course = await SelfServiceCourse.findOne({
    where: {
      course_unit_realisation_code: self_service_course_code,
      demo_only: demoOnly,
      cluster: CLUSTER_NAME
     },
    include: [{
      model: SelfServiceCourseResponsibility,
      as: 'responsibilities',
      attributes: ['responsible_person_id'],
      required: false,
      where: {
        demo_only: demoOnly,
        cluster: CLUSTER_NAME
      }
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
): Promise<number[]> => {
  const now = new Date()
  const createdResponsibilities = await SelfServiceCourseResponsibility.bulkCreate(
    responsibilities.map(responsibility => ({
      self_service_course_id,
      responsible_person_id: responsibility,
      demo_only: demoOnly,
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
): Promise<number> => {
  return await TrackedNamespace.destroy({
    where: {
      self_service_course_id,
      namespace_name,
      demo_only: demoOnly,
      cluster: CLUSTER_NAME
    }
  })
}
