import { useMemo, useState } from 'react'
import { DebtForm } from '../components/debts/DebtForm'
import { DebtPaymentHistory } from '../components/debts/DebtPaymentHistory'
import { TransferForm } from '../components/transfers/TransferForm'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorAlert } from '../components/ui/ErrorAlert'
import { Modal } from '../components/ui/Modal'
import { PageHeader, PrimaryButton, SecondaryButton } from '../components/ui/PageHeader'
import { ExpandableAccountCard } from '../components/ui/ExpandableAccountCard'
import { useDebts } from '../hooks/useDebts'
import { formatCurrency, formatDate } from '../lib/format'
import {
  DEBT_CATEGORIES,
  debtCategoryLabel,
  type Debt,
  type DebtCategory,
} from '../types/database'
import { Landmark } from 'lucide-react'

type DebtFilter = 'all' | DebtCategory

const FILTER_TABS: { value: DebtFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  ...DEBT_CATEGORIES.map((c) => ({ value: c.value, label: c.label })),
]

function debtTypeLabel(type: Debt['type']) {
  return type === 'installment' ? 'Installment' : 'One-time'
}

function sumRemaining(debts: Debt[]) {
  return debts.reduce((sum, item) => sum + Number(item.remaining_balance), 0)
}

function sumMonthly(debts: Debt[]) {
  return debts.reduce((sum, item) => sum + Number(item.monthly_payment ?? 0), 0)
}

export function DebtsPage() {
  const { items, loading, error, create, update, remove } = useDebts()
  const [activeFilter, setActiveFilter] = useState<DebtFilter>('all')
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<Debt | null>(null)
  const [createCategory, setCreateCategory] = useState<DebtCategory>('other')
  const [payingDebt, setPayingDebt] = useState<Debt | null>(null)
  const [historyDebt, setHistoryDebt] = useState<Debt | null>(null)
  const [expandedDebts, setExpandedDebts] = useState(new Set<string>())

  const filteredItems = useMemo(() => {
    if (activeFilter === 'all') return items
    return items.filter((debt) => debt.category === activeFilter)
  }, [items, activeFilter])

  function closeForm() {
    setShowForm(false)
    setEditing(null)
  }

  function openCreate() {
    setEditing(null)
    setCreateCategory(activeFilter === 'all' ? 'other' : activeFilter)
    setShowForm(true)
  }

  function openEdit(debt: Debt) {
    setEditing(debt)
    setShowForm(true)
  }

  async function handleDelete(debt: Debt) {
    if (!window.confirm(`Delete debt "${debt.name}"?`)) {
      return
    }
    await remove(debt.id)
  }

  const totalRemaining = sumRemaining(filteredItems)
  const totalMonthly = sumMonthly(filteredItems)

  return (
    <div>
      <PageHeader
        title="Debts"
        description={`${filteredItems.length} shown · ${formatCurrency(totalRemaining)} remaining · ${formatCurrency(totalMonthly)}/mo payments`}
        action={
          <PrimaryButton onClick={openCreate}>Add debt</PrimaryButton>
        }
      />

      <div className="-mx-4 mb-5 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:mb-6 md:flex-wrap md:px-0">
        {FILTER_TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            onClick={() => setActiveFilter(tab.value)}
            className={[
              'shrink-0 rounded-md px-3 py-2 text-sm font-medium transition-colors',
              activeFilter === tab.value
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700 dark:hover:bg-slate-700',
            ].join(' ')}
          >
            {tab.label}
            {tab.value !== 'all' && (
              <span className="ml-1.5 text-xs opacity-75">
                ({items.filter((d) => d.category === tab.value).length})
              </span>
            )}
          </button>
        ))}
      </div>

      {error && <div className="mb-4"><ErrorAlert message={error} /></div>}

      {loading ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">Loading debts…</p>
      ) : filteredItems.length === 0 ? (
        <EmptyState
          message={
            activeFilter === 'all'
              ? 'No debts tracked yet. Add a loan or credit card to monitor balances.'
              : `No ${debtCategoryLabel(activeFilter as DebtCategory).toLowerCase()} debts yet.`
          }
        />
      ) : (
        <>
          <div className="space-y-3 pb-4 md:hidden">
            {filteredItems.map((debt) => {
              const expanded = expandedDebts.has(debt.id)
              return (
                <ExpandableAccountCard
                  key={debt.id}
                  title={debt.name}
                  subtitle={debtCategoryLabel(debt.category)}
                  icon={<Landmark className="h-5 w-5" />}
                  balanceLabel="Remaining"
                  balance={formatCurrency(Number(debt.remaining_balance))}
                  balanceVariant="warning"
                  expanded={expanded}
                  onToggle={() => setExpandedDebts((current) => {
                    const next = new Set(current)
                    if (next.has(debt.id)) next.delete(debt.id)
                    else next.add(debt.id)
                    return next
                  })}
                  details={(
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/60"><span className="text-xs text-slate-500 dark:text-slate-400">Total</span><span className="mt-1 block text-lg font-bold text-slate-950 dark:text-slate-100">{formatCurrency(Number(debt.total_amount))}</span></div>
                      <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/60"><span className="text-xs text-slate-500 dark:text-slate-400">Monthly</span><span className="mt-1 block text-lg font-bold text-slate-950 dark:text-slate-100">{debt.monthly_payment ? formatCurrency(Number(debt.monthly_payment)) : '—'}</span></div>
                      <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/60"><span className="text-xs text-slate-500 dark:text-slate-400">Payment</span><span className="mt-1 block text-sm font-bold text-slate-950 dark:text-slate-100">{debtTypeLabel(debt.type)}</span></div>
                      <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/60"><span className="text-xs text-slate-500 dark:text-slate-400">Due</span><span className="mt-1 block text-sm font-bold text-slate-950 dark:text-slate-100">{debt.due_date ? formatDate(debt.due_date) : '—'}</span></div>
                    </div>
                  )}
                  actions={(
                    <>
                      <SecondaryButton className="min-h-10 flex-1" onClick={() => setPayingDebt(debt)}>Pay</SecondaryButton>
                      <SecondaryButton className="min-h-10 flex-1" onClick={() => setHistoryDebt(debt)}>History</SecondaryButton>
                      <SecondaryButton className="min-h-10 flex-1" onClick={() => openEdit(debt)}>Edit</SecondaryButton>
                      <SecondaryButton className="min-h-10 flex-1" onClick={() => void handleDelete(debt)}>Delete</SecondaryButton>
                    </>
                  )}
                />
              )
            })}
          </div>
        </>
      )}

      {showForm && (
        <Modal title={editing ? 'Edit debt' : 'Add debt'} onClose={closeForm}>
          <DebtForm
            initial={editing ?? undefined}
            defaultCategory={editing?.category ?? createCategory}
            onSubmit={(data) => (editing ? update(editing.id, data) : create(data))}
            onCancel={closeForm}
          />
        </Modal>
      )}

      {payingDebt && (
        <Modal title={`Pay · ${payingDebt.name}`} onClose={() => setPayingDebt(null)}>
          <TransferForm
            presetDebtId={payingDebt.id}
            onDone={() => setPayingDebt(null)}
            onCancel={() => setPayingDebt(null)}
          />
        </Modal>
      )}

      {historyDebt && (
        <Modal title={`Payment history · ${historyDebt.name}`} onClose={() => setHistoryDebt(null)}>
          <DebtPaymentHistory debt={historyDebt} />
        </Modal>
      )}
    </div>
  )
}
