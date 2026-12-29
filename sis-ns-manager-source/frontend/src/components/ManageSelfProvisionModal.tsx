import type { CourseUnitRealisation, NamespaceInfo, TrackedNamespace } from '@common/types'
import './ManageModal.css'
import { useState } from 'react'
import { getActiveUntil, USERNAME_MAX, validateUsername } from '../utils'
import {
  deleteSelfProvisionedNamespace,
  errorMessage,
  updateSelfProvisionedNamespaceUsernames,
} from '../util/okdApi'
import {
  updateSelfServiceCourseManualUsers,
  pauseSelfProvisioning,
  resumeSelfProvisioning,
  disallowSelfProvisioning,
} from '../util/dbApi'
import { Modal } from './Modal'
import { Fragment } from 'react/jsx-runtime'
import { formatDate } from '../utils'

interface Props {
  course: CourseUnitRealisation
  namespaces: NamespaceInfo[]
  trackedNamespaces: TrackedNamespace[]
  manualUsers: string[]
  selfProvisionEnabled: boolean
  onClose: () => void
  onDeleted: () => void
  onChangeManualUsers: () => void
  onChangeSelfProvision: () => Promise<void>
  readsUnavailable: boolean
  readError: string
  onRetryReads: () => void
}

interface ManualUser {
  username: string
}

export function ManageSelfProvisionModal({ course, namespaces, trackedNamespaces, manualUsers: initialManualUsers, selfProvisionEnabled: initialSelfProvisionEnabled, onClose, onDeleted, onChangeManualUsers, onChangeSelfProvision, readsUnavailable, readError, onRetryReads }: Props) {
  const [confirmation, setConfirmation] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  
  const [manualUsername, setManualUsername] = useState('')
  const [manualUsers, setManualUsers] = useState<ManualUser[]>(initialManualUsers.map(user => ({ username: user })))

  const [baselineManualUsers, setBaselineManualUsers] = useState(initialManualUsers)

  const sameUsers = (a: string[], b: string[]) =>
    a.length === b.length && a.every(username => b.includes(username))

  const manualUsersConflict = !sameUsers(baselineManualUsers, initialManualUsers)

  // Per-row deletion of group namespaces: the name of the group namespace whose
  // inline type-to-confirm is currently open, and the text typed into it.
  const [rowConfirm, setRowConfirm] = useState<string | null>(null)
  const [rowInput, setRowInput] = useState('')

  const displayName = (course.name.fi ?? course.name.en ?? course.id) as string
  const namespacesCreated = namespaces.length > 0

  const selfProvisionEnabled = initialSelfProvisionEnabled

  // Namespaces already scheduled for deletion — seeded from the current data
  // (endDate pulled forward well before the normal grace window) and extended
  // optimistically as the user deletes rows, so the table reflects it without
  // waiting on a refetch.
  const isScheduled = (ns: NamespaceInfo) =>
    ns.activeUntil ? new Date(ns.activeUntil) < getActiveUntil(course) : false

  const scheduleKey = (ns: NamespaceInfo) => `${ns.name}/${ns.created}`

  const [scheduled, setScheduled] = useState<Set<string>>(
    () => new Set(),
  )

  const scheduledNamespaces = new Set(
    namespaces
      .filter(ns => isScheduled(ns) || scheduled.has(scheduleKey(ns)))
      .map(ns => ns.name),
  )

  // Namespaces not yet scheduled for deletion — the only ones the bulk delete
  // can act on. When none are left there is nothing to confirm.
  const pending = namespaces.filter(ns => !scheduledNamespaces.has(ns.name))
  const canDelete = pending.length > 0
  const partial = pending.length < namespaces.length

  const deletionDate = (() => {
    const d = new Date()
    d.setDate(d.getDate() + 1)
    return formatDate(d)
  })()
  
  async function handleDelete() {
    setLoading(true)
    setError(null)

    const results = await Promise.allSettled(
      pending.map(ns => deleteSelfProvisionedNamespace(course.id, ns.name)),
    )
    const failed: string[] = []
    results.forEach((result, index) => {
      const name = pending[index].name
      if (result.status === 'fulfilled') {
        setScheduled(prev => new Set(prev).add(scheduleKey(pending[index])))
      } else {
        failed.push(name)
      }
    })

    if (failed.length > 0) {
      setError(`Failed to schedule deletion for: ${failed.join(', ')}`)
    }

    setConfirmation('')
    setLoading(false)
    onDeleted()
  }

  function startRowConfirm(name: string) {
    setRowConfirm(name)
    setRowInput('')
    setError(null)
  }
  function cancelRowConfirm() {
    setRowConfirm(null)
    setRowInput('')
  }
  async function handleRowDelete(ns: NamespaceInfo) {
    setLoading(true)
    setError(null)
    try {
      await deleteSelfProvisionedNamespace(course.id, ns.name)
      setScheduled(prev => new Set(prev).add(scheduleKey(ns)))
      cancelRowConfirm()
    } catch (err) {
      setError(errorMessage(err, 'Failed to delete namespace'))
    } finally {
      setLoading(false)
      onDeleted()
    }
  }

  const confirmToken = course.id
  const confirmed = confirmation === confirmToken
  const columnCount = 5
  
  const trimmedManualUsername = manualUsername.trim().toLowerCase()
  const manualUsernameError = trimmedManualUsername ? validateUsername(trimmedManualUsername) : null
  const manualUsernameTaken = manualUsers.some(user => user.username === trimmedManualUsername)
  const canAddManualUser =
    !!trimmedManualUsername &&
    !manualUsernameError &&
    !manualUsernameTaken

  const manualUsersChanged = manualUsers.some(user => !baselineManualUsers.some(init => init === user.username)) ||
    baselineManualUsers.some(init => !manualUsers.some(user => user.username === init))
  
  function addManualUser() {
    if (!canAddManualUser) return
    setManualUsers(prev => [...prev, { username: trimmedManualUsername }])
    setManualUsername('')
  }

  function removeManualUser(username: string) {
    setManualUsers(prev => prev.filter(user => user.username !== username))
  }

  async function handleSaveChanges() {
    setLoading(true)
    setError(null)
    try {
      const deletedManualUsers = baselineManualUsers
        .filter(init => !manualUsers.some(user => user.username === init))
      const addedManualUsers = manualUsers
        .filter(user => !baselineManualUsers.includes(user.username))
        .map(user => user.username)
      await updateSelfServiceCourseManualUsers(
        course.id,
        addedManualUsers,
        deletedManualUsers
      )
      setBaselineManualUsers(manualUsers.map(user => user.username))
      await updateSelfProvisionedNamespaceUsernames(course.id, addedManualUsers, deletedManualUsers)
    } catch (err) {
      setError(errorMessage(err, 'Failed to update manual users'))
    } finally {
      onChangeManualUsers()
      setLoading(false)
    }
  }

  async function handleToggleSelfProvision() {
    setLoading(true)
    setError(null)
    try {
      if (selfProvisionEnabled) {
        await pauseSelfProvisioning(course.id)
      } else {
        await resumeSelfProvisioning(course.id)
      }
      await onChangeSelfProvision()
    } catch (err) {
      setError(errorMessage(err, 'Failed to toggle self-provisioning'))
    } finally {
      setLoading(false)
    }
  }

  async function handleRemoveSelfProvision() {
    setLoading(true)
    setError(null)
    try {
      await disallowSelfProvisioning(course.id)
      onClose()
    } catch (err) {
      setError(errorMessage(err, 'Failed to remove self-provisioning'))
    } finally {
      setLoading(false)
      void onChangeSelfProvision().catch(error => {
        console.error('Failed to refresh self-provisioning configuration', error)
      })
      onDeleted()
      onChangeManualUsers()
    }
  }


  return (
    <Modal
      title={`Manage self-provisioning — ${displayName}`}
      onClose={onClose}
      readsUnavailable={readsUnavailable}
      readError={readError}
      onRetryReads={onRetryReads}
    >
      <div className="modal-field">
        <span className="modal-field__label">Course</span>
        <span className="modal-field__text">{displayName}</span>
      </div>
      
      <div className="modal-field">
              <span className="modal-field__label">
                {`Self-provisioned namespaces (${namespaces.length})`}
              </span>
              {!namespacesCreated ? (
                <p className="ns-table__hint">No self-provisioned namespaces have been created.</p>
              ) : (
              <table className="ns-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Provisioner</th>
                    <th>DB</th>
                    <th>Created</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {namespaces.map(ns => (
                    <Fragment key={ns.name}>
                      <tr className={scheduledNamespaces.has(ns.name) ? 'ns-table__row--scheduled' : undefined}>
                        <td><code className="ns-table__name">{ns.name}</code></td>
                        <td>{ns.provisioner}</td>
                        <td>
                          {(() => {
                            const tracked = trackedNamespaces.find(tns => tns.namespaceName === ns.name)
                            return tracked ? (tracked.databaseRequested ? 'Yes' : 'No') : 'ERR'
                          })()}
                        </td>
                        <td>{formatDate(ns.created)}</td>
                        <td className="ns-table__actions">
                          {scheduledNamespaces.has(ns.name) ? (
                            <span className="ns-table__scheduled">Scheduled</span>
                          ) : (
                              <button
                                className="btn btn--secondary btn--sm"
                                onClick={() => startRowConfirm(ns.name)}
                                disabled={loading || rowConfirm === ns.name}
                              >
                                Delete
                              </button>
                          )}
                        </td>
                      </tr>
                      {rowConfirm === ns.name && (
                        <tr className="ns-row-confirm-row">
                          <td colSpan={columnCount}>
                            <p className="ns-table__hint">
                              Deleting a namespace schedules it for removal — it stays
                              available for a 1-day grace period and is permanently
                              deleted tomorrow ({deletionDate}). Type{' '}
                              <code>{ns.name}</code> to confirm.
                            </p>
                            <div className="ns-row-confirm">
                              <input
                                className="ns-row-confirm__input"
                                type="text"
                                placeholder={ns.name}
                                value={rowInput}
                                onChange={e => setRowInput(e.target.value)}
                                disabled={loading}
                                autoFocus
                              />
                              <button
                                className="btn btn--danger btn--sm"
                                onClick={() => handleRowDelete(ns)}
                                disabled={rowInput !== ns.name || loading}
                              >
                                {loading ? 'Deleting…' : 'Delete namespace'}
                              </button>
                              <button
                                className="btn btn--secondary btn--sm"
                                onClick={cancelRowConfirm}
                                disabled={loading}
                              >
                                Cancel
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
              )}
      </div>

      <div className="modal-field">
        <span className="modal-field__label">Namespace admins</span>
        <div className="modal-manual-users__row">
          <input
            className="modal-field__input"
            type="text"
            placeholder="username"
            value={manualUsername}
            onChange={e => setManualUsername(e.target.value.toLocaleLowerCase())}
            maxLength={USERNAME_MAX}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addManualUser()
              }
            }}
            disabled={loading}
            spellCheck={false}
            autoComplete="off"
          />
          <button
            className="btn btn--secondary btn--sm"
            onClick={addManualUser}
            disabled={!canAddManualUser || loading}
          >
            Add
          </button>
        </div>
        {trimmedManualUsername && manualUsernameError && (
          <span className="modal-field__error">{manualUsernameError}</span>
        )}
        {trimmedManualUsername && !manualUsernameError && manualUsernameTaken && (
          <span className="modal-field__error">Already added</span>
        )}

        {manualUsers.length > 0 && (
          <ul className="modal-manual-users__list">
            {manualUsers.map(user => (
              <li key={user.username} className="modal-manual-users__item">
                <span className="modal-manual-users__name">{user.username}</span>
                <button
                  className="btn btn--secondary btn--sm"
                  onClick={() => removeManualUser(user.username)}
                  disabled={loading}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        {manualUsersConflict && (
          <div role="alert">
            <p style={{ color: '#c62828', fontSize: 13, margin: '12px 0 0' }}>Admins changed on the server. Reload them before saving.</p>
            <button
              className="btn btn--secondary btn--sm"
              disabled={loading}
              onClick={() => {
                setBaselineManualUsers(initialManualUsers)
                setManualUsers(initialManualUsers.map(username => ({ username })))
              }}
            >
              Reload
            </button>
          </div>
        )}
      </div>

      {canDelete && (
        <div className="manage-delete">
          <p className="manage-delete__description">
                Deleting schedules {partial ? 'the remaining ' : 'all '}
                {pending.length} self-provisioned namespace{(pending.length !== 1 || !partial) ? 's ' : ' '}
                for removal. They remain available for a 1-day grace period and are
                permanently deleted tomorrow ({deletionDate}). Type the course id
                below to confirm.
          </p>
          <code className="modal-field__value">{confirmToken}</code>
          <input
            className="manage-delete__input"
            type="text"
            placeholder={confirmToken}
            value={confirmation}
            onChange={e => setConfirmation(e.target.value)}
            disabled={loading}
          />
        </div>
      )}
      {!canDelete && !selfProvisionEnabled && (
        <div className="manage-delete">
          <p className="manage-delete__description">
            Self-provisioning is paused. If you only want to pause it, no further action is needed.

            Removing self-provisioning deletes its configuration and returns namespace control to the responsible
            teachers for this course. To use it again, you'll need to set it up again, including the namespace
            prefix and any namespace admins.

            Type the course code below to confirm.
          </p>
          <code className="modal-field__value">{confirmToken}</code>
          <input
            className="manage-delete__input"
            type="text"
            placeholder={confirmToken}
            value={confirmation}
            onChange={e => setConfirmation(e.target.value)}
            disabled={loading}
          />
        </div>
      )}
      {(!canDelete && namespacesCreated) && (
        <p className="manage-delete__none">
          All namespaces are scheduled for deletion.
        </p>
      )}

      {error && (
        <p style={{ color: '#c62828', fontSize: 13, margin: '12px 0 0' }}>{error}</p>
      )}

      <div className="modal__footer">
        <button className="btn btn--secondary" onClick={onClose}>
          {canDelete ? 'Cancel' : 'Close'}
        </button>
        <button className="btn btn--secondary" onClick={handleToggleSelfProvision} disabled={loading}>
          {selfProvisionEnabled ? 'Pause ' : 'Resume '}
          Self-Provisioning
        </button>
        <button
          className="btn btn--primary"
          onClick={handleSaveChanges}
          disabled={!manualUsersChanged || manualUsersConflict || loading}
        >
          Save changes
        </button>
        {canDelete && (
          <button
            className="btn btn--danger"
            onClick={handleDelete}
            disabled={!confirmed || loading}
          >
            {loading
              ? 'Deleting…'
              : partial ? 'Delete remaining namespaces' : 'Delete all namespaces'}
          </button>
        )}
        {(!canDelete && !selfProvisionEnabled) && (
          <button
            className="btn btn--danger"
            onClick={handleRemoveSelfProvision}
            disabled={!confirmed || loading}
          >
            Remove Self-Provisioning
          </button>
        )}
      </div>
    </Modal>
  )
}