import { useState } from 'react'
import { useAuth } from '../../hooks/useAuth'
import { useCreditCards } from '../../hooks/useCreditCards'
import { useDebts } from '../../hooks/useDebts'
import { useSavingsGoals } from '../../hooks/useSavings'
import { useTransfers } from '../../hooks/useTransfers'
import { useWallets } from '../../hooks/useWallets'
import { listPanel } from '../../lib/classes'
import { formatCurrency, formatDate } from '../../lib/format'
import {
  transferCreatorLabel,
  transferDestinationLabel,
  transferSourceLabel,
} from '../../lib/transfers'
import { transferCategoryLabel } from '../../types/database'
import { EmptyState } from '../ui/EmptyState'
import { Modal } from '../ui/Modal'
import { SecondaryButton } from '../ui/PageHeader'
import { TransferForm } from './TransferForm'

export function TransferHistory({
  start,
  end,
  limit,
  manageActions = true,
}: {
  start?: string
  end?: string
  limit?: number
  manageActions?: boolean
} = {}) {
  const { user } = useAuth()
  const { wallets } = useWallets()
  const { items: goals } = useSavingsGoals()
  const { items: debts } = useDebts()
  const { items: creditCards } = useCreditCards()
  const { items: allItems, creatorEmails, loading, deleteTransfer } = useTransfers()

  const filteredItems =
    start && end ? allItems.filter((t) => t.date >= start && t.date <= end) : allItems
  const items = limit ? filteredItems.slice(0, limit) : filteredItems

  const [editingTransfer, setEditingTransfer] = useState<(typeof allItems)[number] | null>(null)

  async function handleDelete(transferId: string) {
    if (!window.confirm('Delete this transfer? Linked balances and records will be adjusted.')) return
    await deleteTransfer(transferId)
  }

  if (loading) {
    return <p className="text-sm text-slate-500 dark:text-slate-400">Loading transfers…</p>
  }

  if (items.length === 0) {
    return (
      <EmptyState
        message={start && end ? 'No transfers in this month.' : 'No transfers yet.'}
      />
    )
  }

  return (
    <>
      <ul className={listPanel}>
        {items.map((transfer) => (
          <li key={transfer.id} className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                {transferSourceLabel(transfer, wallets)} {' → '} {transferDestinationLabel(transfer, wallets, goals, debts, creditCards)}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {formatDate(transfer.date)} {' · Created by '} {user ? transferCreatorLabel(transfer, user.id, creatorEmails) : '—'}
                {transfer.note ? ` · ${transfer.note}` : ''}
                {transfer.category ? ` · ${transferCategoryLabel(transfer.category)}` : ''}
                {transfer.fee ? ` · Fee ${formatCurrency(Number(transfer.fee))}` : ''}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-300">{formatCurrency(Number(transfer.amount))}</span>
              {transfer.fee ? <p className="text-xs text-slate-500 dark:text-slate-400">+ {formatCurrency(Number(transfer.fee))} fee</p> : null}
              {manageActions && transfer.user_id === user?.id && (
                <div className="flex gap-1">
                  <SecondaryButton className="min-h-9 rounded-xl px-3 py-1 text-xs" onClick={() => setEditingTransfer(transfer)}>Edit</SecondaryButton>
                  <SecondaryButton className="min-h-9 rounded-xl px-3 py-1 text-xs text-red-600 hover:border-red-200 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30" onClick={() => void handleDelete(transfer.id)}>Delete</SecondaryButton>
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>

      {editingTransfer && (
        <Modal title="Edit transfer" onClose={() => setEditingTransfer(null)}>
          <TransferForm initial={editingTransfer} onDone={() => setEditingTransfer(null)} onCancel={() => setEditingTransfer(null)} />
        </Modal>
      )}
    </>
  )
}
