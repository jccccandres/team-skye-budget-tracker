import { type FormEvent, useState } from 'react'
import type { GroceryItemCategory, GrocerySavedItem } from '../../types/database'
import { ErrorAlert } from '../ui/ErrorAlert'
import { FormField, SelectInput, TextInput } from '../ui/FormField'
import { PrimaryButton } from '../ui/PageHeader'

const categories: { value: GroceryItemCategory; label: string }[] = [
  { value: 'meat_frozen', label: 'Meat & Frozen' },
  { value: 'fruits_veggies', label: 'Fruits & Vegetables' },
  { value: 'pantry_snacks', label: 'Pantry & Snacks' },
  { value: 'household_cleaning', label: 'Household & Cleaning' },
]

interface Props {
  barcode?: string
  initial?: GrocerySavedItem
  initialName?: string
  initialPrice?: number | null
  initialCategory?: GroceryItemCategory
  onSubmit: (input: { name: string; price: number; category: GroceryItemCategory }) => Promise<{ error: string | null }>
  onCancel: () => void
}

export function SavedItemForm({ barcode, initial, initialName, initialPrice, initialCategory, onSubmit, onCancel }: Props) {
  const [name, setName] = useState(initial?.name ?? initialName ?? '')
  const [price, setPrice] = useState(initial ? String(initial.price) : initialPrice == null ? '' : String(initialPrice))
  const [category, setCategory] = useState<GroceryItemCategory>(initial?.category ?? initialCategory ?? 'pantry_snacks')
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const parsed = Number(price)
    if (!name.trim()) { setError('Enter a name.'); return }
    if (!Number.isFinite(parsed) || parsed < 0) { setError('Enter a valid price.'); return }
    setError(null)
    const result = await onSubmit({ name: name.trim(), price: parsed, category })
    if (result.error) setError(result.error)
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {barcode && <p className="text-xs text-slate-500 dark:text-slate-400">Barcode: {barcode}</p>}
      <FormField label="Name" htmlFor="saved-item-name"><TextInput id="saved-item-name" value={name} onChange={(event) => setName(event.target.value)} autoFocus /></FormField>
      <FormField label="Price" htmlFor="saved-item-price"><TextInput id="saved-item-price" type="number" min="0" step="0.01" value={price} onChange={(event) => setPrice(event.target.value)} /></FormField>
      <FormField label="Category" htmlFor="saved-item-category"><SelectInput id="saved-item-category" value={category} onChange={(event) => setCategory(event.target.value as GroceryItemCategory)}>{categories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</SelectInput></FormField>
      {error && <ErrorAlert message={error} />}
      <div className="flex justify-end gap-2"><button type="button" onClick={onCancel} className="rounded-md px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">Cancel</button><PrimaryButton type="submit">Save item</PrimaryButton></div>
    </form>
  )
}
