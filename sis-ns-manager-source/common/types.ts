export interface Student {
  eduPersonPrincipalName: string
  firstNames: string
  lastName: string
  studentNumber: string
}

// studentId -> group number (1-based), 0 = unassigned
export type GroupAssignment = Record<string, number>

export interface NamespaceInfo {
  name: string
  type: 'course' | 'group' | 'self-provisioned'
  groupNumber?: number
  provisioner?: string
  created: string // ISO date string
  activeUntil?: string // ISO date string, set when enrolled for deletion
  studentCount: number
}

export interface TrackedNamespace {
  id: number
  selfServiceCourseId: number
  provisionerUserId: string
  provisionerUsername: string
  namespaceName: string
  databaseRequested: boolean
  demoOnly: boolean
  courseName: string
  courseCode: string
  createdAt: Date
  updatedAt: Date
}

// --- SIS CourseUnitRealisation ---
// Mirrors the Sequelize model at:
// https://github.com/UniversityOfHelsinkiCS/sis-importer/blob/master/importer-db-api/src/models/CourseUnitRealisation.js

export interface CourseUnitRealisation {
  id: string
  universityOrgIds: string[]
  flowState: string
  name: Record<string, unknown>
  nameSpecifier: Record<string, unknown> | null
  assessmentItemIds: string[]
  activityPeriod: Record<string, unknown>
  teachingLanguageUrn: string
  courseUnitRealisationTypeUrn: string
  studyGroupSets: Record<string, unknown>[]
  organisations: Record<string, unknown>[]
  enrolmentPeriod: Record<string, unknown>
  responsibilityInfos: Record<string, unknown>[]
  customCodeUrns: Record<string, unknown> | null
  documentState: 'ACTIVE' | null
  createdAt: string
  updatedAt: string
}

export type User = {
  // hyPersonSisuId from the OIDC claims
  id: string
  username: string
  hyGroupCn: string[] | null
}