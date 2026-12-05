import { useState } from 'react'
import { Link } from 'react-router-dom'
import { GroceryInviteBanner } from '../components/grocery/GroceryInviteBanner'
import { GroceryListForm } from '../components/grocery/GroceryListForm'
import { GroceryShareForm } from '../components/grocery/GroceryShareForm'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorAlert } from '../components/ui/ErrorAlert'
import { Modal } from '../components/ui/Modal'
import { PageHeader, PrimaryButton, SecondaryButton } from '../components/ui/PageHeader'
import { useGroceryLists } from '../hooks/useGroceryLists'
import { useGroceryStores } from '../hooks/useGroceryStores'
import { useAuth } from '../hooks/useAuth'
import { formatDateTime } from '../lib/format'
import type { GroceryList } from '../types/database'

export function GroceryListsPage() {
  const { user } = useAuth()
  const {
    lists,
    pendingInvites,
    loading,
    error,
    online,
    pendingIds,
    create,
    update,
    remove,
    inviteToList,
    respondToInvite,
  } = useGroceryLists()
  const { stores } = useGroceryStores()
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<GroceryList | null>(null)
  const [sharing, setSharing] = useState<GroceryList | null>(null)

  function closeForm() {
    setShowForm(false)
    setEditing(null)
  }

  async function handleDelete(list: GroceryList) {
    if (!window.confirm(`Delete list "${list.name}"? This also removes its items.`)) return
    await remove(list.id)
  }

  return (
    <div>
      <PageHeader
        title="Grocery lists"
        description={
          online
            ? `${lists.length} list${lists.length === 1 ? '' : 's'}`
            : `${lists.length} list${lists.length === 1 ? '' : 's'} · Offline — changes will sync when you're back online`
        }
        action={
          <div className="flex gap-2">
            <Link
              to="/grocery/saved-items"
              className="inline-flex h-10 items-center rounded-md border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Saved items
            </Link>
            <Link
              to="/grocery/stores"
              className="inline-flex h-10 items-center rounded-md border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Stores
            </Link>
            <PrimaryButton
              onClick={() => {
                setEditing(null)
                setShowForm(true)
              }}
            >
              New list
            </PrimaryButton>
          </div>
        }
      />

      <GroceryInviteBanner
        pendingInvites={pendingInvites}
        lists={lists}
        respondToInvite={respondToInvite}
      />

      {error && (
        <div className="mb-4">
          <ErrorAlert message={error} />
        </div>
      )}

      {loading && lists.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">Loading grocery lists…</p>
      ) : lists.length === 0 ? (
        <EmptyState message="No grocery lists yet. Create one to start planning your next shopping trip." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {lists.map((list) => (
            <div
              key={list.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900"
            >
              {list.user_id === user?.id ? null : (
                <p className="mb-1 text-xs font-medium uppercase tracking-wide text-sky-600 dark:text-sky-400">
                  Shared with you
                </p>
              )}
              <Link to={`/grocery/${list.id}`} className="min-w-0">
                <h3 className="truncate font-medium text-slate-900 dark:text-slate-100">{list.name}</h3>
                <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                  Created {formatDateTime(list.created_at)}
                  {pendingIds.has(list.id) ? ' · Not synced yet' : ''}
                </p>
                <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                  {stores.find((store) => store.id === list.store_id)?.name ?? 'No store selected'}
                </p>
              </Link>
              <div className="mt-3 flex flex-wrap gap-2">
                {list.user_id === user?.id ? (
                  <>
                    <SecondaryButton
                      disabled={pendingIds.has(list.id)}
                      onClick={() => {
                        setSharing(list)
                      }}
                    >
                      Share
                    </SecondaryButton>
                    <SecondaryButton
                      onClick={() => {
                        setEditing(list)
                        setShowForm(true)
                      }}
                    >
                      Rename
                    </SecondaryButton>
                    <SecondaryButton onClick={() => void handleDelete(list)}>Delete</SecondaryButton>
                  </>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <Modal title={editing ? 'Rename list' : 'New grocery list'} onClose={closeForm}>
          <GroceryListForm
            initial={editing ?? undefined}
            onSubmit={(name, storeId) => (editing ? update(editing.id, { name, store_id: storeId }) : create({ name, store_id: storeId }))}
            onCancel={closeForm}
          />
        </Modal>
      )}

      {sharing && (
        <Modal title="Share grocery list" onClose={() => setSharing(null)}>
          <GroceryShareForm
            listName={sharing.name}
            onSubmit={(email) => inviteToList(sharing.id, email)}
            onCancel={() => setSharing(null)}
          />
        </Modal>
      )}
    </div>
  )
}
