import { useState } from 'react'
import type { CourseUnitRealisation, NamespaceInfo, Student, TrackedNamespace } from '@common/types'
import { getActiveUntil, getCourseEndDate, formatDate, courseNsName } from '../utils'
import { CreateNamespaceModal, type ExistingGroups } from './CreateNamespaceModal'
import { ManageModal } from './ManageModal'
import { SelfProvisionModal } from './SelfProvisionModal'
import { ManageSelfProvisionModal } from './ManageSelfProvisionModal'
import useApi from '../util/useApi'
import { getNamespaceUsers, type NamespaceSummary } from '../util/okdApi'
import './CourseCard.css'

interface Props {
  course: CourseUnitRealisation
  accountError: Error | null
  onRetryAccount: () => void
}

type SelfServiceResponse = {
  selfServiceCourse: {
    selfServiceEnabled: boolean
    allowingTeacherUsername?: string | null
  } | null
}

function isSelfServiceResponse(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || !('selfServiceCourse' in value)) {
    return false
  }
  const course = value.selfServiceCourse
  if (course === null) return true
  if (typeof course !== 'object') return false

  return (
    'selfServiceEnabled' in course &&
    typeof course.selfServiceEnabled === 'boolean' &&
    'allowingTeacherUsername' in course &&
    (typeof course.allowingTeacherUsername === 'string' ||
      course.allowingTeacherUsername === null)
  )
}

export function CourseCard({ course, accountError, onRetryAccount }: Props) {
  const nsName = courseNsName(course)

  const namespaceQuery = useApi<NamespaceSummary[]>(
    'namespaces',
    '/api/okd/namespaces',
    'GET',
    undefined,
    { validate: Array.isArray }
  )
  const { data, refetch } = namespaceQuery
  const all = Array.isArray(data) ? data : []

  // Namespaces belonging to this course, identified by the course annotation.
  const courseNamespaces = all
    .filter((ns) => ns.course === course.id)
    .sort((a, b) => a.created.localeCompare(b.created))
  
  // Namespaces that are self-provisioned by students for this course.
  const [manageSelfProvisionOpen, setManageSelfProvisionOpen] = useState(false)

  const selfProvisionedNamespaceQuery = useApi<NamespaceSummary[]>(
    ['selfProvisionedNamespaces', course.id],
    `/api/okd/namespaces/self-provisioned/${course.id}`,
    'GET',
    undefined,
    {
      validate: Array.isArray,
      refetchInterval: manageSelfProvisionOpen ? 30_000 : false,
    }
  )
  const { data: selfProvisionedNamespacesData, refetch: refetchSelfProvisionedNamespaces } = selfProvisionedNamespaceQuery
  const selfProvisionedNamespaces = Array.isArray(selfProvisionedNamespacesData) ? selfProvisionedNamespacesData : []

  const trackedNamespaceQuery = useApi<TrackedNamespace[]>(
    ['trackedNamespaces', course.id],
    `/api/db/self-service-courses/${course.id}/self-provisioned-namespaces`,
    'GET',
    undefined,
    {
      validate: Array.isArray,
      refetchInterval: manageSelfProvisionOpen ? 30_000 : false,
    }
  )
  const { data: trackedNamespacesData } = trackedNamespaceQuery
  const trackedNamespaces = Array.isArray(trackedNamespacesData) ? trackedNamespacesData : []

  // Manually added admin users for student-provisioned namespaces.
  const manualUsersQuery = useApi<string[]>(
    ['manualUsers', course.id],
    `/api/db/self-service-courses/${course.id}/manual-users`,
    'GET',
    undefined,
    {
      validate: Array.isArray,
      refetchInterval: 30_000,
    }
  )
  const { data: manualUsersData, refetch: refetchManualUsers } = manualUsersQuery
  const manualUsers = Array.isArray(manualUsersData) ? manualUsersData : []

  // Creation is binary: more than one namespace means group mode. Namespace
  // names are user-defined, so the "Group N" number is just the creation order.
  const groupMode = courseNamespaces.length > 1
  const existingNamespaces: NamespaceInfo[] = courseNamespaces.map((ns, i) => ({
    name: ns.name,
    type: groupMode ? 'group' : 'course',
    groupNumber: groupMode ? i + 1 : undefined,
    created: ns.created,
    activeUntil: ns.endDate ?? undefined,
    studentCount: 0,
  }))

  const existingSelfProvisionedNamespaces: NamespaceInfo[] = selfProvisionedNamespaces.map((ns) => ({
    name: ns.name,
    type: 'self-provisioned',
    groupNumber: undefined,
    provisioner: ns.provisioner ?? undefined,
    created: ns.created,
    activeUntil: ns.endDate ?? undefined,
    studentCount: 0,
  }))

  const isActive = existingNamespaces.length > 0
  // The default active-until date shown to the user: 30 days past the course
  // end — the real annotation (used by the pruner) is set 60 days past course
  // end, giving a 30-day grace window where the namespace still exists but is
  // hidden from the UI below. A scheduled delete overrides this (see below).
  const activeUntilDate = getActiveUntil(course)
  const pastCourseEnd = new Date() > getCourseEndDate(course)
  const hidden = isActive && new Date() > activeUntilDate

  // If a namespace's end-date annotation has been pulled forward before the
  // normal grace window, a delete is scheduled — surface that (sooner) date
  // instead, so "Active until" reflects the imminent removal.
  const scheduledDeletion = existingNamespaces
    .map((ns) => ns.activeUntil)
    .filter((d): d is string => d !== undefined && Boolean(d) && new Date(d) < activeUntilDate)
    .sort()[0]
  const activeUntil = formatDate(scheduledDeletion ?? activeUntilDate)

  const selfServiceQuery = useApi<SelfServiceResponse>(
    ['selfServiceCourse', course.id],
    `/api/db/self-service-courses/${course.id}`,
    'GET',
    undefined,
    {
      validate: isSelfServiceResponse,
      refetchInterval: 30_000,
    },
  )
  const { data: selfService, refetch: refetchSelfService } = selfServiceQuery

  const isSelfServiceEnabled = selfService?.selfServiceCourse?.selfServiceEnabled ?? false
  const isSelfServicePaused = (
    !selfService?.selfServiceCourse?.selfServiceEnabled &&
    selfService?.selfServiceCourse?.allowingTeacherUsername !== null &&
    selfService?.selfServiceCourse?.allowingTeacherUsername !== undefined
  ) ?? false

  const [open, setCreateOpen] = useState(false)
  const [manageOpen, setManageOpen] = useState(false)
  const [selfProvisionOpen, setSelfProvisionOpen] = useState(false)
  const [students, setStudents] = useState<Student[]>([])

  const [openingManagement, setOpeningManagement] = useState(false)
  const [pendingRefreshes, setPendingRefreshes] = useState(0)

  async function refreshAndBlock(refresh: () => Promise<unknown>): Promise<void> {
    setPendingRefreshes((count) => count + 1)
    try {
      await refresh()
    } finally {
      setPendingRefreshes((count) => count - 1)
    }
  }
  // Set while the create modal is open in "Add new groups" mode.
  const [existingGroups, setExistingGroups] = useState<ExistingGroups | undefined>()

  async function fetchStudents() {
    const response = await fetch(`/api/sis/courses/${course.id}/students`)
    setStudents(await response.json())
  }

  async function handleCreateOpen() {
    await fetchStudents()
    setExistingGroups(undefined)
    setCreateOpen(true)
  }

  // Opened from the Manage modal: load the roster plus who is already in each
  // existing group namespace, so those students can be marked.
  async function handleAddGroupsOpen() {
    const names = existingNamespaces.map((ns) => ns.name)
    const [, memberships] = await Promise.all([
      fetchStudents(),
      Promise.allSettled(names.map(getNamespaceUsers)),
    ])

    const groupedIn: Record<string, string[]> = {}
    memberships.forEach((result, i) => {
      if (result.status !== 'fulfilled') return
      for (const user of result.value) {
        const key = user.toLowerCase()
        groupedIn[key] = [...(groupedIn[key] ?? []), names[i]]
      }
    })

    setExistingGroups({
      names,
      groupedIn,
      partial: memberships.some((result) => result.status === 'rejected'),
    })
    setManageOpen(false)
    setCreateOpen(true)
  }

  async function handleManageSelfProvisionOpen() {
    setOpeningManagement(true)
    try {
      const results = await Promise.all([
        selfProvisionedNamespaceQuery.refetch(),
        trackedNamespaceQuery.refetch(),
        manualUsersQuery.refetch(),
        selfServiceQuery.refetch(),
      ])

      if (results.some(result => result.error)) return

      const config = results[3].data?.selfServiceCourse
      if (!config || (!config.selfServiceEnabled && !config.allowingTeacherUsername)) {
        return
      }

      setManageSelfProvisionOpen(true)
    } finally {
     setOpeningManagement(false)
   }
  }

  const queries = [
    namespaceQuery,
    selfProvisionedNamespaceQuery,
    trackedNamespaceQuery,
    manualUsersQuery,
    selfServiceQuery
  ]

  const missingData = queries.some((query) => query.data === undefined)
  const failedQueries = queries.filter(query => query.error)
  const selfServiceRemoved =
    manageSelfProvisionOpen && !isSelfServiceEnabled && !isSelfServicePaused

  const readsUnavailable =
    Boolean(accountError) ||
    failedQueries.length > 0 ||
    openingManagement ||
    pendingRefreshes > 0 ||
    selfServiceRemoved

  const readError = selfServiceRemoved
    ? 'Self-provisioning was removed. Close this dialog.'
    : accountError?.message ??
      failedQueries.map(query => query.error?.message).filter(Boolean).join('; ')

  function retryReads() {
    onRetryAccount()
    for (const query of queries) void query.refetch()
  }

  if (missingData) {
    return (
      <div className="course-card">
        <h2>{(course.name.fi ?? course.name.en ?? course.id) as string}</h2>
        {failedQueries.length > 0 ? (
          <div role="alert">
            <p>Could not load course data:</p>
            <ul>
              {failedQueries.map((query, index) => (
                <li key={index}>{query.error?.message}</li>
              ))}
            </ul>
            <button onClick={retryReads}>
              Retry
            </button>
          </div>
        ) : (
          <p>Loading course data…</p>
        )}
      </div>
    )
  }

  if (hidden) return null

  const displayName = (course.name.fi ?? course.name.en ?? course.id) as string
  const startYear = new Date(course.activityPeriod.startDate as string).getFullYear()

  return (
    <>
      <div className="course-card">
        <div className="course-card__meta">
          <h2 className="course-card__name">{displayName}</h2>
          <span className="course-card__period">{startYear}</span>
        </div>
        <div className="course-card__body">
          <a
            href={`https://studies.helsinki.fi/courses/course-implementation/${course.id}`}
            target="_blank"
            rel="noreferrer"
            className="course-card__code"
          >
            Course page
            <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
              <polyline points="15 3 21 3 21 9"/>
              <line x1="10" y1="14" x2="21" y2="3"/>
            </svg>
          </a>
          {(isActive || isSelfServiceEnabled || isSelfServicePaused) && (
            <span className={`course-card__active-until${(pastCourseEnd || scheduledDeletion) ? ' course-card__active-until--expired' : ''}`}>
              Active until {activeUntil}
            </span>
          )}
        </div>
        {readError && (
          <div role="alert">
            <p>Course data may be stale. Changes are disabled: {readError}</p>
            <button className="btn btn--secondary btn--sm" onClick={retryReads}>
              Retry
            </button>
          </div>
        )}
        <div className="course-card__actions">
          {!isActive && !isSelfServiceEnabled && !isSelfServicePaused ? (
            <>
              <button className="btn btn--primary" onClick={() => setSelfProvisionOpen(true)} disabled={readsUnavailable}>
                Allow self-provisioning
              </button>
              <button className="btn btn--primary" onClick={handleCreateOpen} disabled={readsUnavailable}>
                Create namespace
              </button>
            </>
          ) : (
            <>
              {isActive && !isSelfServiceEnabled && !isSelfServicePaused && (
                <button className="btn btn--manage" onClick={() => setManageOpen(true)} disabled={readsUnavailable}>
                  Manage
                </button>
              )}

              {!isActive && (isSelfServiceEnabled || isSelfServicePaused) && (
                <button className="btn btn--manage" onClick={handleManageSelfProvisionOpen} disabled={readsUnavailable}>
                  Manage self-provisioning
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {open && (
        <CreateNamespaceModal
          course={course}
          nsName={nsName}
          students={students}
          onClose={() => setCreateOpen(false)}
          onCreated={() => {
            setCreateOpen(false)
            void refreshAndBlock(() => refetch())
          }}
          existing={existingGroups}
          readsUnavailable={readsUnavailable}
          readError={readError}
          onRetryReads={retryReads}
        />
      )}
      {selfProvisionOpen && (
        <SelfProvisionModal
          course={course}
          nsPrefix={nsName}
          onClose={() => setSelfProvisionOpen(false)}
          onCreated={() => {
            setSelfProvisionOpen(false)
            void refreshAndBlock(() =>
              Promise.all([refetchSelfService(), refetchManualUsers()]),
            )
          }}
          readsUnavailable={readsUnavailable}
          readError={readError}
          onRetryReads={retryReads}
        />
      )}
      {manageOpen && (
        <ManageModal
          course={course}
          namespaces={existingNamespaces}
          onClose={() => setManageOpen(false)}
          onDeleted={() => {
            void refreshAndBlock(() => refetch())
          }}
          onAddGroups={handleAddGroupsOpen}
          readsUnavailable={readsUnavailable}
          readError={readError}
          onRetryReads={retryReads}
        />
      )}
      {manageSelfProvisionOpen && (
        <ManageSelfProvisionModal
          course={course}
          onClose={() => setManageSelfProvisionOpen(false)}
          namespaces={existingSelfProvisionedNamespaces}
          onDeleted={() => {
            void refreshAndBlock(() => refetchSelfProvisionedNamespaces())
          }}
          onChangeManualUsers={() => {
            void refreshAndBlock(() => refetchManualUsers())
          }}
          onChangeSelfProvision={async () => {
            refreshAndBlock(() => refetchSelfService({ throwOnError: true }))
          }}
          trackedNamespaces={trackedNamespaces}
          selfProvisionEnabled={isSelfServiceEnabled}
          manualUsers={manualUsers}
          readsUnavailable={readsUnavailable}
          readError={readError}
          onRetryReads={retryReads}
        />
      )}
    </>
  )
}
