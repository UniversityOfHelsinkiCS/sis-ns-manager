import type { CourseUnitRealisation, NamespaceInfo, TrackedNamespace } from '@common/types'
import './ManageModal.css'
import { useState } from 'react'
import { getActiveUntil, USERNAME_MAX, validateUsername } from '../utils'
import {
  deleteSelfProvisionedNamespace,
  errorMessage,
  addSelfProvisionedNamespaceUsernames,
  deleteSelfProvisionedNamespaceUsernames,
} from '../util/okdApi'
import {
  addSelfServiceCourseManualUsers,
  deleteSelfServiceCourseManualUsers,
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
  onAddManualUsers: () => void
  onChangeSelfProvision: () => void
}

interface ManualUser {
  username: string
}

export function ManageSelfProvisionModal({ course, namespaces, trackedNamespaces, manualUsers: initialManualUsers, selfProvisionEnabled: initialSelfProvisionEnabled, onClose, onDeleted, onAddManualUsers, onChangeSelfProvision }: Props) {
  const [confirmation, setConfirmation] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  
  const [manualUsername, setManualUsername] = useState('')
  const [manualUsers, setManualUsers] = useState<ManualUser[]>(initialManualUsers.map(user => ({ username: user })))

  // Per-row deletion of group namespaces: the name of the group namespace whose
  // inline type-to-confirm is currently open, and the text typed into it.
  const [rowConfirm, setRowConfirm] = useState<string | null>(null)
  const [rowInput, setRowInput] = useState('')

  const displayName = (course.name.fi ?? course.name.en ?? course.id) as string
  const namespacesCreated = namespaces.length > 0

  const [selfProvisionEnabled, setSelfProvisionEnabled] = useState(initialSelfProvisionEnabled)

  // Namespaces already scheduled for deletion — seeded from the current data
  // (endDate pulled forward well before the normal grace window) and extended
  // optimistically as the user deletes rows, so the table reflects it without
  // waiting on a refetch.
  const isScheduled = (ns: NamespaceInfo) =>
    ns.activeUntil ? new Date(ns.activeUntil) < getActiveUntil(course) : false
  const [scheduled, setScheduled] = useState<Set<string>>(
    () => new Set(namespaces.filter(isScheduled).map(ns => ns.name)),
  )
  console.log(namespaces)

  // Namespaces not yet scheduled for deletion — the only ones the bulk delete
  // can act on. When none are left there is nothing to confirm.
  const pending = namespaces.filter(ns => !scheduled.has(ns.name))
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
    try {
      await Promise.all(pending.map(ns => {
        return deleteSelfProvisionedNamespace(course.id, ns.name).then(() => {
          setScheduled(prev => new Set(prev).add(ns.name))
        })
      }))
      onDeleted()
    } catch (err) {
      setError(errorMessage(err, 'Failed to delete namespaces'))
    } finally {
      setConfirmation('')
      setLoading(false)
    }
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
  async function handleRowDelete(name: string) {
    setLoading(true)
    setError(null)
    try {
      await deleteSelfProvisionedNamespace(course.id, name)
      setScheduled(prev => new Set(prev).add(name))
      cancelRowConfirm()
      onDeleted()
    } catch (err) {
      setError(errorMessage(err, 'Failed to delete namespace'))
    } finally {
      setLoading(false)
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

  const manualUsersChanged = manualUsers.some(user => !initialManualUsers.some(init => init === user.username)) ||
    initialManualUsers.some(init => !manualUsers.some(user => user.username === init))
  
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
      const deletedManualUsers = initialManualUsers
        .filter(init => !manualUsers.some(user => user.username === init))
      const addedManualUsers = manualUsers
        .filter(user => !initialManualUsers.includes(user.username))
        .map(user => user.username)
      await updateSelfServiceCourseManualUsers(
        course.id,
        addedManualUsers,
        deletedManualUsers
      )
      if (addedManualUsers.length > 0) {
        await addSelfProvisionedNamespaceUsernames(course.id, addedManualUsers)
      }
      if (deletedManualUsers.length > 0) {
        await deleteSelfProvisionedNamespaceUsernames(course.id, deletedManualUsers)
      }
    } catch (err) {
      setError(errorMessage(err, 'Failed to update manual users'))
    } finally {
      onAddManualUsers()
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
      setSelfProvisionEnabled(prev => !prev)
    } catch (err) {
      setError(errorMessage(err, 'Failed to toggle self-provisioning'))
    } finally {
      setLoading(false)
      onChangeSelfProvision()
    }
  }

  async function handleRemoveSelfProvision() {
    setLoading(true)
    setError(null)
    try {
      await disallowSelfProvisioning(course.id)
      setSelfProvisionEnabled(false)
      onClose()
      onDeleted()
    } catch (err) {
      setError(errorMessage(err, 'Failed to remove self-provisioning'))
    } finally {
      onChangeSelfProvision()
      setLoading(false)
    }
  }


  return (
    <Modal title={`Manage self-provisioning — ${displayName}`} onClose={onClose}>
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
                      <tr className={scheduled.has(ns.name) ? 'ns-table__row--scheduled' : undefined}>
                        <td><code className="ns-table__name">{ns.name}</code></td>
                        <td>{ns.provisioner}</td>
                        <td>{trackedNamespaces.find(tns => tns.namespaceName === ns.name)?.databaseRequested ? 'Yes' : 'No'}</td>
                        <td>{formatDate(ns.created)}</td>
                        <td className="ns-table__actions">
                          {scheduled.has(ns.name) ? (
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
                                onClick={() => handleRowDelete(ns.name)}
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
        <button className="btn btn--secondary" onClick={handleToggleSelfProvision}>
          {selfProvisionEnabled ? 'Pause ' : 'Resume '}
          Self-Provisioning
        </button>
        <button
          className="btn btn--primary"
          onClick={handleSaveChanges}
          disabled={!manualUsersChanged || loading}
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