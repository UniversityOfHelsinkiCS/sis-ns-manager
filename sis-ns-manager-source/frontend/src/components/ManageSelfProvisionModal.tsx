import type { CourseUnitRealisation, NamespaceInfo, TrackedNamespace } from '@common/types'
import './ManageModal.css'
import { useState } from 'react'
import { getActiveUntil } from '../utils'
import { deleteNamespace, errorMessage } from '../util/okdApi'
import { Modal } from './Modal'
import { Fragment } from 'react/jsx-runtime'
import { formatDate } from '../utils'

interface Props {
  course: CourseUnitRealisation
  namespaces: NamespaceInfo[]
  trackedNamespaces: TrackedNamespace[]
  onClose: () => void
  onDeleted: () => void
}

export function ManageSelfProvisionModal({ course, namespaces, trackedNamespaces, onClose, onDeleted }: Props) {
  const [confirmation, setConfirmation] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const displayName = (course.name.fi ?? course.name.en ?? course.id) as string
  const namespacesCreated = namespaces.length > 0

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
        await Promise.all(pending.map(ns => deleteNamespace(ns.name)))
        onDeleted()
        onClose()
      } catch (err) {
        setError(errorMessage(err, 'Failed to delete namespaces'))
        setLoading(false)
      }
    }

  const confirmToken = course.id
  const confirmed = confirmation === confirmToken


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
                      <tr>
                        <td><code className="ns-table__name">{ns.name}</code></td>
                        <td>{ns.provisioner}</td>
                        <td>{trackedNamespaces.find(tns => tns.namespaceName === ns.name)?.databaseRequested ? 'Yes' : 'No'}</td>
                        <td>{formatDate(ns.created)}</td>
                        <td className="ns-table__actions">
                          <button
                            className="btn btn--secondary btn--sm"
                          >
                            {'View'}
                          </button>
                              <button
                                className="btn btn--secondary btn--sm"
                              >
                                Delete
                              </button>
                        </td>
                      </tr>
                    </Fragment>
                  ))}
                </tbody>
              </table>
              )}
      </div>

      {canDelete && (
        <div className="manage-delete">
          <p className="manage-delete__description">
                Deleting schedules {partial ? 'the remaining ' : 'all '}
                {pending.length} self-provisioned namespace{pending.length !== 1 ? 's ' : ' '}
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
      {(!canDelete && namespacesCreated) && (
        <p className="manage-delete__none">
          All namespaces are already scheduled for deletion.
        </p>
      )}

      {error && (
        <p style={{ color: '#c62828', fontSize: 13, margin: '12px 0 0' }}>{error}</p>
      )}

      <div className="modal__footer">
        <button className="btn btn--secondary" onClick={onClose}>
          {canDelete ? 'Cancel' : 'Close'}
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
      </div>
    </Modal>
  )
}