import { type FormEvent, useState } from 'react'
import { ErrorAlert } from '../ui/ErrorAlert'
import { FormField, TextInput } from '../ui/FormField'
import { PrimaryButton } from '../ui/PageHeader'
import type { GroceryList } from '../../types/database'
import { useGroceryStores } from '../../hooks/useGroceryStores'
import { todayISO, formatDate } from '../../lib/format'

interface GroceryListFormProps {
  initial?: GroceryList
  onSubmit: (name: string, storeId: string | null) => Promise<{ error: string | null }>
  onCancel: () => void
}

export function GroceryListForm({ initial, onSubmit, onCancel }: GroceryListFormProps) {
  const [name, setName] = useState(initial?.name ?? '')
  const [storeId, setStoreId] = useState(initial?.store_id ?? '')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const { stores } = useGroceryStores()

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)

    if (!name.trim()) {
      setError('Enter a list name.')
      return
    }

    setSubmitting(true)
    const result = await onSubmit(name.trim(), storeId || null)
    if (result.error) setError(result.error)
    else onCancel()
    setSubmitting(false)
  }

  function handleStoreChange(storeId: string) {
    setStoreId(storeId)
    if (!initial) {
      const selected = stores.find((store) => store.id === storeId)
      setName(selected ? `${selected.name} - ${formatDate(todayISO())}` : '')
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <FormField label="Store" htmlFor="grocery-list-store">
        <select
          id="grocery-list-store"
          value={storeId}
          onChange={(event) => handleStoreChange(event.target.value)}
          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 shadow-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
        >
          <option value="">No store selected</option>
          {stores.map((store) => (
            <option key={store.id} value={store.id}>
              {store.name}
            </option>
          ))}
        </select>
      </FormField>

      <FormField label="List name" htmlFor="grocery-list-name">
        <TextInput
          id="grocery-list-name"
          type="text"
          required
          autoFocus
          placeholder="e.g. Weekly groceries"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </FormField>

      {error && <ErrorAlert message={error} />}

      <div className="flex justify-end gap-2 pt-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          Cancel
        </button>
        <PrimaryButton type="submit" disabled={submitting}>
          {submitting ? 'Saving…' : initial ? 'Rename' : 'Create list'}
        </PrimaryButton>
      </div>
    </form>
  )
}
