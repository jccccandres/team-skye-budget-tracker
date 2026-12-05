import { SavedItemForm } from './SavedItemForm'
import { Modal } from '../ui/Modal'
import type { GroceryItemCategory } from '../../types/database'

export function UnknownBarcodeModal({ barcode, onSave, onCancel }: { barcode: string; onSave: (input: { name: string; price: number; category: GroceryItemCategory }) => Promise<{ error: string | null }>; onCancel: () => void }) {
  return <Modal title="New barcode item" onClose={onCancel}><SavedItemForm barcode={barcode} onSubmit={onSave} onCancel={onCancel} /></Modal>
}
