import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Modal } from '../components/ui/Modal'
import { PageHeader } from '../components/ui/PageHeader'
import { ErrorAlert } from '../components/ui/ErrorAlert'
import { EmptyState } from '../components/ui/EmptyState'
import { SavedItemForm } from '../components/grocery/SavedItemForm'
import { useSavedGroceryItems } from '../hooks/useSavedGroceryItems'
import { formatCurrency, formatDateTime } from '../lib/format'
import type { GrocerySavedItem } from '../types/database'

export function SavedGroceryItemsPage() {
  const { items, history, loading, error, online, updateSaved, removeSaved } = useSavedGroceryItems()
  const [editing, setEditing] = useState<GrocerySavedItem | null>(null)

  async function handleRemove(item: GrocerySavedItem) {
    if (!window.confirm(`Delete saved item "${item.name}"?`)) return
    await removeSaved(item.id)
  }

  return (
    <div>
      <Link to="/grocery" className="mb-3 inline-flex text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100">← Grocery lists</Link>
      <PageHeader title="Saved grocery items" description={online ? 'Barcode catalog and price history' : 'Offline — changes require a connection'} />
      {error && <div className="mb-4"><ErrorAlert message={error} /></div>}
      {loading && items.length === 0 ? <p className="text-sm text-slate-500">Loading saved items…</p> : items.length === 0 ? <EmptyState message="No saved barcode items yet. Scan an item from a grocery list to add it here." /> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-700 dark:bg-slate-900">
            {items.map((item) => (
              <li key={item.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1"><p className="truncate font-medium text-slate-900 dark:text-slate-100">{item.name}</p><p className="text-xs text-slate-500 dark:text-slate-400">Barcode {item.barcode}</p></div>
                <span className="font-medium text-slate-700 dark:text-slate-300">{formatCurrency(item.price)}</span>
                <button onClick={() => setEditing(item)} className="rounded-md bg-blue-600 px-3 py-1 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 dark:bg-blue-500 dark:hover:bg-blue-600">Edit</button>
                <button type="button" onClick={() => void handleRemove(item)} className="text-xs text-slate-400 hover:text-red-600">Delete</button>
              </li>
            ))}
          </ul>
          <aside className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">Price history</h3>
            {history.length === 0 ? <p className="mt-3 text-sm text-slate-500">No price changes yet.</p> : <ul className="mt-3 space-y-3">{history.map((entry) => { const item = items.find((saved) => saved.id === entry.saved_item_id); return <li key={entry.id} className="text-sm"><p className="font-medium text-slate-800 dark:text-slate-200">{item?.name ?? 'Saved item'}</p><p className="text-slate-500 dark:text-slate-400">{entry.old_price == null ? 'Added at' : `${formatCurrency(entry.old_price)} →`} {formatCurrency(entry.new_price)}</p><p className="text-xs text-slate-400">{formatDateTime(entry.changed_at)} · {entry.source}</p></li> })}</ul>}
          </aside>
        </div>
      )}
      {editing && <Modal title="Edit saved item" onClose={() => setEditing(null)}><SavedItemForm initial={editing} onSubmit={(input) => updateSaved(editing.id, input)} onCancel={() => setEditing(null)} /></Modal>}
    </div>
  )
}
