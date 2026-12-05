import { type FormEvent, useState } from 'react'
import { ErrorAlert } from '../ui/ErrorAlert'
import { FormField, TextInput } from '../ui/FormField'
import { Modal } from '../ui/Modal'
import { PrimaryButton } from '../ui/PageHeader'

interface PricePromptModalProps {
  itemName: string
  initialPrice?: number | null
  initialQuantity?: number
  onConfirm: (totalPrice: number | null, quantity: number, unitPrice: number | null) => void
  onCancel: () => void
}

/**
 * Shown right after an item is checked off. Price is optional - the user
 * can confirm with no price and the item still counts as checked, it just
 * won't contribute to the list total.
 */
export function PricePromptModal({ itemName, initialPrice, initialQuantity = 1, onConfirm, onCancel }: PricePromptModalProps) {
  const [price, setPrice] = useState(initialPrice == null ? '' : String(initialPrice))
  const [quantity, setQuantity] = useState(String(initialQuantity))
  const [error, setError] = useState<string | null>(null)

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError(null)

    const parsedQuantity = Number(quantity)
    if (!Number.isFinite(parsedQuantity) || parsedQuantity <= 0) {
      setError('Enter a quantity greater than zero.')
      return
    }

    if (!price.trim()) {
      onConfirm(null, parsedQuantity, null)
      return
    }

    const unitPrice = Number(price)
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      setError('Enter a valid unit price, or leave it blank.')
      return
    }

    onConfirm(Number((unitPrice * parsedQuantity).toFixed(2)), parsedQuantity, unitPrice)
  }

  return (
    <Modal title={`Price for "${itemName}"`} onClose={onCancel}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormField label="Unit price (optional)" htmlFor="grocery-item-price">
          <TextInput
            id="grocery-item-price"
            type="number"
            min="0"
            step="0.01"
            autoFocus
            placeholder="Leave blank to skip"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </FormField>

        <FormField label="Quantity" htmlFor="grocery-item-quantity">
          <TextInput
            id="grocery-item-quantity"
            type="number"
            min="0.001"
            step="0.001"
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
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
          <PrimaryButton type="submit">Confirm</PrimaryButton>
        </div>
      </form>
    </Modal>
  )
}
