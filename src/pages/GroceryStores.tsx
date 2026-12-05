import { type FormEvent, useState } from 'react'
import { Modal } from '../components/ui/Modal'
import { PageHeader, PrimaryButton, SecondaryButton } from '../components/ui/PageHeader'
import { ErrorAlert } from '../components/ui/ErrorAlert'
import { EmptyState } from '../components/ui/EmptyState'
import { FormField, TextInput } from '../components/ui/FormField'
import { useGroceryStores } from '../hooks/useGroceryStores'
import { useSavedGroceryItems } from '../hooks/useSavedGroceryItems'
import { formatCurrency } from '../lib/format'
import type { GroceryStore } from '../types/database'

function StoreForm({ initial, onSubmit, onCancel }: { initial?: GroceryStore; onSubmit: (name: string, address: string | null) => Promise<{ error: string | null }>; onCancel: () => void }) {
  const [name, setName] = useState(initial?.name ?? '')
  const [address, setAddress] = useState(initial?.address ?? '')
  const [error, setError] = useState<string | null>(null)
  async function submit(event: FormEvent) { event.preventDefault(); if (!name.trim()) { setError('Enter a store name.'); return }; const result = await onSubmit(name.trim(), address.trim() || null); if (result.error) setError(result.error); else onCancel() }
  return <form onSubmit={submit} className="space-y-4"><FormField label="Store name" htmlFor="store-name"><TextInput id="store-name" value={name} onChange={(event) => setName(event.target.value)} autoFocus /></FormField><FormField label="Address (optional)" htmlFor="store-address"><TextInput id="store-address" value={address} onChange={(event) => setAddress(event.target.value)} /></FormField>{error && <ErrorAlert message={error} />}<div className="flex justify-end gap-2"><button type="button" onClick={onCancel} className="rounded-md px-4 py-2 text-sm font-medium text-slate-600">Cancel</button><PrimaryButton type="submit">Save store</PrimaryButton></div></form>
}

export function GroceryStoresPage() {
  const { stores, loading, error, create, update, remove, addSavedItem, updateStoreItemPrice, removeStoreItem } = useGroceryStores()
  const savedCatalog = useSavedGroceryItems()
  const [editing, setEditing] = useState<GroceryStore | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [selectedStoreId, setSelectedStoreId] = useState<string | null>(null)
  const [selectedSavedId, setSelectedSavedId] = useState('')
  const [itemPrice, setItemPrice] = useState('')
  const [itemError, setItemError] = useState<string | null>(null)

  async function handleAddItem(storeId: string) {
    const saved = savedCatalog.items.find((item) => item.id === selectedSavedId)
    const price = Number(itemPrice)
    if (!saved) { setItemError('Select a saved item.'); return }
    if (!Number.isFinite(price) || price < 0) { setItemError('Enter a valid store price.'); return }
    setItemError(null)
    const result = await addSavedItem(storeId, saved, price)
    if (result.error) setItemError(result.error)
    else { setSelectedSavedId(''); setItemPrice(''); setSelectedStoreId(null) }
  }

  async function handleRemoveStore(store: GroceryStore) { if (window.confirm(`Delete "${store.name}"?`)) await remove(store.id) }

  return <div><PageHeader title="Grocery stores" description="Reuse your saved items and keep store-specific prices" action={<PrimaryButton onClick={() => { setEditing(null); setShowForm(true) }}>New store</PrimaryButton>} />{error && <div className="mb-4"><ErrorAlert message={error} /></div>}{loading && stores.length === 0 ? <p className="text-sm text-slate-500">Loading stores…</p> : stores.length === 0 ? <EmptyState message="No stores yet. Create a store, then assign saved items and prices." /> : <div className="grid gap-4 lg:grid-cols-2">{stores.map((store) => <div key={store.id} className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900"><div className="flex items-start gap-3"><div className="min-w-0 flex-1"><h3 className="font-semibold text-slate-900 dark:text-slate-100">{store.name}</h3>{store.address && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{store.address}</p>}</div><SecondaryButton onClick={() => { setEditing(store); setShowForm(true) }}>Edit</SecondaryButton><button type="button" onClick={() => void handleRemoveStore(store)} className="text-xs text-slate-400 hover:text-red-600">Delete</button></div><div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800"><div className="mb-2 flex items-center justify-between"><h4 className="text-sm font-medium text-slate-700 dark:text-slate-300">Items</h4><button type="button" onClick={() => setSelectedStoreId(store.id)} className="text-xs font-medium text-sky-600">Add saved item</button></div>{store.items.length === 0 ? <p className="text-sm text-slate-500">No store-specific items yet.</p> : <ul className="space-y-2">{store.items.map((storeItem) => { const saved = savedCatalog.items.find((item) => item.id === storeItem.saved_item_id); return <li key={storeItem.id} className="flex items-center gap-2 text-sm"><span className="min-w-0 flex-1 truncate">{saved?.name ?? 'Saved item'}</span><button type="button" onClick={async () => { const value = window.prompt('Store price', String(storeItem.price)); if (value == null) return; const price = Number(value); if (Number.isFinite(price) && price >= 0) await updateStoreItemPrice(storeItem.id, price) }} className="font-medium text-slate-700">{formatCurrency(storeItem.price)}</button><button type="button" onClick={() => void removeStoreItem(storeItem.id)} className="text-xs text-slate-400 hover:text-red-600">Remove</button></li> })}</ul>}</div></div>)}</div>}{showForm && <Modal title={editing ? 'Edit store' : 'New store'} onClose={() => setShowForm(false)}><StoreForm initial={editing ?? undefined} onSubmit={(name, address) => editing ? update(editing.id, name, address) : create(name, address)} onCancel={() => setShowForm(false)} /></Modal>}{selectedStoreId && <Modal title="Add saved item to store" onClose={() => setSelectedStoreId(null)}><div className="space-y-4"><FormField label="Saved item" htmlFor="store-saved-item"><select id="store-saved-item" value={selectedSavedId} onChange={(event) => setSelectedSavedId(event.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 dark:border-slate-600 dark:bg-slate-800"><option value="">Select item</option>{savedCatalog.items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></FormField><FormField label="Store price" htmlFor="store-item-price"><TextInput id="store-item-price" type="number" min="0" step="0.01" value={itemPrice} onChange={(event) => setItemPrice(event.target.value)} /></FormField>{itemError && <ErrorAlert message={itemError} />}<div className="flex justify-end gap-2"><button type="button" onClick={() => setSelectedStoreId(null)} className="rounded-md px-4 py-2 text-sm text-slate-600">Cancel</button><PrimaryButton onClick={() => void handleAddItem(selectedStoreId)}>Add item</PrimaryButton></div></div></Modal>}</div>
}
