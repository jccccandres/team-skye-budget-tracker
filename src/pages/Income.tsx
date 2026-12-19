import { useMemo, useState } from 'react'
import { IncomeForm } from '../components/income/IncomeForm'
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
import { useIncome } from '../hooks/useIncome'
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
import type { Income } from '../types/database'

export function IncomePage() {
  const { wallets } = useWallets()
  const [activeWalletId, setActiveWalletId] = useState<string | null>(null)
  const { items: allItems, loading, error, create, update, remove } = useIncome(activeWalletId)
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<Income | null>(null)
  const { showToast } = useToast()
  const [filters, setFilters] = useState(emptyRecordFilters)

  const frequencies = useMemo(
    () => [...new Set(allItems.map((i) => i.frequency))].sort((a, b) => a.localeCompare(b)),
    [allItems],
  )

  const items = useMemo(() => {
    const q = filters.search.trim().toLowerCase()
    return allItems.filter((i) => {
      if (filters.group && i.frequency !== filters.group) return false
      if (filters.start && i.date < filters.start) return false
      if (filters.end && i.date > filters.end) return false
      if (q) {
        const haystack =
          `${i.source} ${i.frequency} ${i.amount} ${i.savings_migration_note ?? ''}`.toLowerCase()
        if (!haystack.includes(q)) return false
      }
      return true
    })
  }, [allItems, filters])

  function closeForm() {
    setShowForm(false)
    setEditing(null)
  }

  function openEdit(income: Income) {
    setEditing(income)
    setShowForm(true)
  }

  async function handleDelete(income: Income) {
    const message = income.transfer_id
      ? `Delete this transfer deposit from "${income.source}" (${formatCurrency(income.amount)})? This will also remove it from transfer history and update dashboard balances.`
      : `Delete income from "${income.source}" (${formatCurrency(income.amount)})?`

    if (!window.confirm(message)) {
      return
    }
    await remove(income.id)
    showToast('Income deleted', 'info')
  }

  const total = items.reduce((sum, item) => sum + Number(item.amount), 0)

  return (
    <div>
      <PageHeader
        title="Income"
        description={`${items.length}${hasActiveFilters(filters) ? ` of ${allItems.length}` : ''} entries · ${formatCurrency(total)} total`}
      />

      <WalletSwitcher
        wallets={wallets}
        activeWalletId={activeWalletId}
        onChange={setActiveWalletId}
      />

      <RecordFilters
        idPrefix="income"
        value={filters}
        onChange={setFilters}
        searchPlaceholder="Source, amount or note"
        group={{
          label: 'Frequency',
          allLabel: 'All frequencies',
          options: frequencies.map((f) => ({ value: f, label: f })),
        }}
      />

      {error && (
        <div className="mb-4">
          <ErrorAlert message={error} />
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">Loading income…</p>
      ) : allItems.length === 0 ? (
        <EmptyState message="No income recorded yet. Add your first income entry." />
      ) : items.length === 0 ? (
        <EmptyState message="No income matches your filters." />
      ) : (
        <>
          <RecordCardList>
            {items.map((income) => (
              <RecordCard
                key={income.id}
                title={income.source}
                subtitle={formatDate(income.date)}
                amount={formatCurrency(Number(income.amount))}
                amountVariant="income"
                meta={[
                  { label: 'Frequency', value: income.frequency },
                  ...(income.transfer_id ? [{ label: 'Type', value: 'Transfer' }] : []),
                  ...(income.savings_migration_note ? [{ label: 'Savings deposit note', value: income.savings_migration_note }] : []),
                ]}
                onEdit={() => openEdit(income)}
                onDelete={() => void handleDelete(income)}
              />
            ))}
          </RecordCardList>

          <div className={`hidden md:block ${tableWrapper}`}>
            <table className={tableElement}>
              <thead className={tableHead}>
                <tr>
                  <th className={`${tableHeadCell} text-left`}>Date</th>
                  <th className={`${tableHeadCell} text-left`}>Source</th>
                  <th className={`${tableHeadCell} text-left`}>Frequency</th>
                  <th className={`${tableHeadCell} text-right`}>Amount</th>
                  <th className={`${tableHeadCell} text-right`}>Actions</th>
                </tr>
              </thead>
              <tbody className={tableBody}>
                {items.map((income) => (
                  <tr key={income.id} className={tableRow}>
                    <td className="whitespace-nowrap px-4 py-3 text-sm text-slate-700 dark:text-slate-300">
                      {formatDate(income.date)}
                    </td>
                    <td className="px-4 py-3 text-sm font-medium text-slate-900 dark:text-slate-100">
                      {income.source}
                      {income.savings_migration_note && (
                        <p className="mt-1 whitespace-pre-wrap break-words text-xs font-normal text-slate-500 dark:text-slate-400">
                          Savings deposit note: {income.savings_migration_note}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-500 dark:text-slate-400">
                      {income.frequency}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right text-sm font-medium text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(Number(income.amount))}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right text-sm">
                      <div className="flex justify-end gap-2">
                        <SecondaryButton onClick={() => openEdit(income)}>Edit</SecondaryButton>
                        <SecondaryButton onClick={() => void handleDelete(income)}>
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
        <Modal title={editing ? 'Edit income' : 'Add income'} onClose={closeForm}>
          <IncomeForm
            initial={editing ?? undefined}
            onSubmit={(data) => (editing ? update(editing.id, data) : create(data))}
            onCancel={closeForm}
          />
        </Modal>
      )}
    </div>
  )
}
