import { useMemo, useState } from 'react'
import { ExpenseForm } from '../components/expenses/ExpenseForm'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorAlert } from '../components/ui/ErrorAlert'
import { Modal } from '../components/ui/Modal'
import { PageHeader, SecondaryButton } from '../components/ui/PageHeader'
import { RecordCard, RecordCardList } from '../components/ui/RecordCard'
import {
  RecordFilters,
  emptyRecordFilters,
  hasActiveFilters,
} from '../components/ui/RecordFilters'
import { WalletSwitcher } from '../components/wallets/WalletSwitcher'
import { useCreditCards } from '../hooks/useCreditCards'
import { useExpenses } from '../hooks/useExpenses'
import { useWallets } from '../hooks/useWallets'
import { useToast } from '../hooks/useToast'
import {
  tableBody,
  tableElement,
  tableHead,
  tableHeadCell,
  tableRow,
  tableWrapper,
} from '../lib/classes'
import { formatCurrency, formatDate } from '../lib/format'
import type { Expense } from '../types/database'

export function ExpensesPage() {
  const { wallets } = useWallets()
  const [activeWalletId, setActiveWalletId] = useState<string | null>(null)
  const { items: allItems, loading, error, online, pendingIds, create, update, remove } =
    useExpenses(activeWalletId)
  const { items: creditCards } = useCreditCards()
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<Expense | null>(null)
  const { showToast } = useToast()
  const [filters, setFilters] = useState(emptyRecordFilters)

  function paymentSourceLabel(expense: Expense): string {
    if (expense.payment_source !== 'credit_card') return 'Wallet'
    const card = creditCards.find((c) => c.id === expense.credit_card_id)
    return card ? `Credit card · ${card.name}` : 'Credit card'
  }

  const categories = useMemo(
    () => [...new Set(allItems.map((i) => i.category))].sort((a, b) => a.localeCompare(b)),
    [allItems],
  )

  const items = useMemo(() => {
    const q = filters.search.trim().toLowerCase()
    return allItems.filter((e) => {
      if (filters.group && e.category !== filters.group) return false
      if (filters.extra && e.payment_source !== filters.extra) return false
      if (filters.start && e.date < filters.start) return false
      if (filters.end && e.date > filters.end) return false
      if (q) {
        const haystack = `${e.category} ${e.description ?? ''} ${e.amount}`.toLowerCase()
        if (!haystack.includes(q)) return false
      }
      return true
    })
  }, [allItems, filters])

  function closeForm() {
    setShowForm(false)
    setEditing(null)
  }

  function openEdit(expense: Expense) {
    setEditing(expense)
    setShowForm(true)
  }

  async function handleDelete(expense: Expense) {
    const message = expense.transfer_id
      ? `Delete this transfer fee (${formatCurrency(expense.amount)})? The transfer will remain; only this expense entry is removed.`
      : `Delete expense "${expense.category}" (${formatCurrency(expense.amount)})?`

    if (!window.confirm(message)) {
      return
    }
    await remove(expense.id)
    showToast('Expense deleted', 'info')
  }

  const total = items.reduce((sum, item) => sum + Number(item.amount), 0)

  return (
    <div>
      <PageHeader
        title="Expenses"
        description={
          online
            ? `${items.length}${hasActiveFilters(filters) ? ` of ${allItems.length}` : ''} entries · ${formatCurrency(total)} total`
            : `${items.length}${hasActiveFilters(filters) ? ` of ${allItems.length}` : ''} entries · ${formatCurrency(total)} total · Offline — changes will sync when you're back online`
        }
      />

      <WalletSwitcher
        wallets={wallets}
        activeWalletId={activeWalletId}
        onChange={setActiveWalletId}
      />

      <RecordFilters
        idPrefix="expense"
        value={filters}
        onChange={setFilters}
        searchPlaceholder="Category, description or amount"
        group={{
          label: 'Category',
          allLabel: 'All categories',
          options: categories.map((c) => ({ value: c, label: c })),
        }}
        extra={{
          label: 'Payment source',
          allLabel: 'All sources',
          options: [
            { value: 'wallet', label: 'Wallet' },
            { value: 'credit_card', label: 'Credit card' },
          ],
        }}
      />

      {error && (
        <div className="mb-4">
          <ErrorAlert message={error} />
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">Loading expenses…</p>
      ) : allItems.length === 0 ? (
        <EmptyState message="No expenses yet. Add your first expense to start tracking." />
      ) : items.length === 0 ? (
        <EmptyState message="No expenses match your filters." />
      ) : (
        <>
          <RecordCardList>
            {items.map((expense) => (
              <RecordCard
                key={expense.id}
                title={expense.category}
                subtitle={formatDate(expense.date)}
                amount={formatCurrency(Number(expense.amount))}
                amountVariant={expense.payment_source === 'credit_card' ? 'creditCard' : 'expense'}
                meta={[
                  ...(expense.description
                    ? [{ label: 'Description', value: expense.description }]
                    : []),
                  ...(expense.transfer_id ? [{ label: 'Type', value: 'Transfer fee' }] : []),
                  { label: 'Payment source', value: paymentSourceLabel(expense) },
                  ...(pendingIds.has(expense.id) ? [{ label: 'Sync', value: 'Not synced yet' }] : []),
                ]}
                onEdit={() => openEdit(expense)}
                onDelete={() => void handleDelete(expense)}
              />
            ))}
          </RecordCardList>

          <div className={`hidden md:block ${tableWrapper}`}>
            <table className={tableElement}>
              <thead className={tableHead}>
                <tr>
                  <th className={`${tableHeadCell} text-left`}>Date</th>
                  <th className={`${tableHeadCell} text-left`}>Category</th>
                  <th className={`${tableHeadCell} text-left`}>Description</th>
                  <th className={`${tableHeadCell} text-left`}>Payment source</th>
                  <th className={`${tableHeadCell} text-right`}>Amount</th>
                  <th className={`${tableHeadCell} text-right`}>Actions</th>
                </tr>
              </thead>
              <tbody className={tableBody}>
                {items.map((expense) => (
                  <tr key={expense.id} className={tableRow}>
                    <td className="whitespace-nowrap px-4 py-3 text-sm text-slate-700 dark:text-slate-300">
                      {formatDate(expense.date)}
                    </td>
                    <td className="px-4 py-3 text-sm font-medium text-slate-900 dark:text-slate-100">
                      {expense.category}
                      {pendingIds.has(expense.id) ? (
                        <span className="ml-2 text-xs font-normal text-slate-400 dark:text-slate-500">
                          (not synced)
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-500 dark:text-slate-400">
                      {expense.description || '—'}
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-500 dark:text-slate-400">
                      {paymentSourceLabel(expense)}
                    </td>
                    <td
                      className={`whitespace-nowrap px-4 py-3 text-right text-sm font-medium ${
                        expense.payment_source === 'credit_card'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {formatCurrency(Number(expense.amount))}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right text-sm">
                      <div className="flex justify-end gap-2">
                        <SecondaryButton onClick={() => openEdit(expense)}>Edit</SecondaryButton>
                        <SecondaryButton onClick={() => void handleDelete(expense)}>
                          Delete
                        </SecondaryButton>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {showForm && (
        <Modal title={editing ? 'Edit expense' : 'Add expense'} onClose={closeForm}>
          <ExpenseForm
            initial={editing ?? undefined}
            onSubmit={(data) => (editing ? update(editing.id, data) : create(data))}
            onCancel={closeForm}
          />
        </Modal>
      )}
    </div>
  )
}
