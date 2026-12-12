import { SavedItemForm } from './SavedItemForm'
import { Modal } from '../ui/Modal'
import type { GroceryItemCategory } from '../../types/database'

export function UnknownBarcodeModal({ barcode, initialName, initialPrice, initialCategory, onSave, onCancel }: {
  barcode: string
  initialName?: string
  initialPrice?: number | null
  initialCategory?: GroceryItemCategory
  onSave: (input: { name: string; price: number; category: GroceryItemCategory }) => Promise<{ error: string | null }>
  onCancel: () => void
}) {
  return <Modal title="New barcode item" onClose={onCancel}><SavedItemForm barcode={barcode} initialName={initialName} initialPrice={initialPrice} initialCategory={initialCategory} onSubmit={onSave} onCancel={onCancel} /></Modal>
}
