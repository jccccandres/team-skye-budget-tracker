import { type FormEvent, useState } from 'react'
import type { GrocerySavedItem } from '../../types/database'
import { Modal } from '../ui/Modal'
import { ErrorAlert } from '../ui/ErrorAlert'
import { FormField, TextInput } from '../ui/FormField'
import { PrimaryButton } from '../ui/PageHeader'

export function BarcodePriceModal({ item, onConfirm, onCancel }: { item: GrocerySavedItem; onConfirm: (price: number) => void; onCancel: () => void }) {
  const [price, setPrice] = useState(String(item.price))
  const [error, setError] = useState<string | null>(null)
  function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = Number(price)
    if (!Number.isFinite(parsed) || parsed < 0) { setError('Enter a valid price.'); return }
    onConfirm(parsed)
  }
  return <Modal title={`Confirm price for "${item.name}"`} onClose={onCancel}><form onSubmit={submit} className="space-y-4"><p className="text-sm text-slate-500 dark:text-slate-400">Saved barcode price: {item.price}</p><FormField label="Current price" htmlFor="barcode-confirm-price"><TextInput id="barcode-confirm-price" type="number" min="0" step="0.01" value={price} onChange={(event) => setPrice(event.target.value)} autoFocus /></FormField>{error && <ErrorAlert message={error} />}<div className="flex justify-end gap-2"><button type="button" onClick={onCancel} className="min-h-11 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-600 shadow-sm transition hover:bg-slate-50 active:scale-95 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800">Cancel</button><PrimaryButton type="submit" className="min-h-11 rounded-xl px-5 shadow-sm">Confirm & add</PrimaryButton></div></form></Modal>
}
