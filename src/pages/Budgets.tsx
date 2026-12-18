import { useState } from 'react'
import { AlertTriangle, ChevronLeft, ChevronRight, Pencil, Plus, Trash2, TrendingDown, TrendingUp } from 'lucide-react'
import { BudgetForm } from '../components/budgets/BudgetForm'
import { ErrorAlert } from '../components/ui/ErrorAlert'
import { Modal } from '../components/ui/Modal'
import { PageHeader, PrimaryButton } from '../components/ui/PageHeader'
import { useBudgets } from '../hooks/useBudgets'
import { useWallets } from '../hooks/useWallets'
import { formatCurrency, todayISO } from '../lib/format'
import type { Budget, BudgetKind, Wallet } from '../types/database'

function isValidMonth(value: string) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value) && value.slice(0, 4) !== '0000' && value <= '9999-11'
}

function adjacentMonth(value: string, offset: number) {
  const [year, month] = value.split('-').map(Number)
  const total = year * 12 + month - 1 + offset
  const nextYear = Math.floor(total / 12)
  if (nextYear < 1 || nextYear > 9999) return value
  const next = `${String(nextYear).padStart(4, '0')}-${String(total % 12 + 1).padStart(2, '0')}`
  return isValidMonth(next) ? next : value
}

export function BudgetsPage() {
  const { wallets, loading: walletsLoading, error: walletError } = useWallets()
  const [month, setMonth] = useState(() => todayISO().slice(0, 7))
  const { items, actuals, loading, error, create, update, remove } = useBudgets(`${month}-01`)
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<Budget | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const incomeBudgets = items.filter((item) => item.kind === 'income_target')
  const spendingBudgets = items.filter((item) => item.kind === 'spending_limit')

  function openCreate() {
    setEditing(null)
    setShowForm(true)
  }

  function openEdit(budget: Budget) {
    setEditing(budget)
    setShowForm(true)
  }

  async function handleDelete(budget: Budget) {
    const label = budget.kind === 'income_target' ? 'income budget' : budget.title || 'spending budget'
    if (!window.confirm(`Delete “${label}”? This removes the recurring budget for every month.`)) return
    setActionError(null)
    try {
      const result = await remove(budget.id)
      if (result.error) setActionError(result.error)
    } catch (deleteError) {
      setActionError(deleteError instanceof Error ? deleteError.message : 'Could not delete budget.')
    }
  }

  return (
    <div>
      <PageHeader
        title="Budgets"
        description="Plan your spending and income, one month at a time."
        action={<PrimaryButton onClick={openCreate}><span className="inline-flex items-center gap-2"><Plus className="h-4 w-4" /> Add budget</span></PrimaryButton>}
      />

      <div className="mb-6 rounded-xl border border-sky-100 bg-sky-50/70 p-4 text-sm text-slate-700 dark:border-sky-900 dark:bg-sky-950/30 dark:text-slate-300">
        <p className="font-semibold text-slate-900 dark:text-slate-100">Personal budgets, recurring every month</p>
        <p className="mt-1">Spending includes expenses in the selected accounts and categories, including credit card expenses. If no categories are selected, all categories count. Personal covers transactions without a wallet. Income includes transfer receipts once. Budgets are yours, even when they use shared wallets.</p>
        <p className="mt-1">Choose a month to view its progress; budgets are not limited to the month in which they were created.</p>
      </div>

      <div className="mb-5 flex flex-wrap items-end gap-2">
        <div>
          <label htmlFor="budget-month" className="block text-sm font-medium text-slate-700 dark:text-slate-300">Progress month</label>
          <div className="mt-1 flex items-center gap-2">
            <button type="button" onClick={() => setMonth((current) => adjacentMonth(current, -1))} disabled={month === '0001-01'} aria-label="Previous month" className="rounded-md border border-slate-300 p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"><ChevronLeft className="h-5 w-5" /></button>
            <input id="budget-month" type="month" min="0001-01" max="9999-11" value={month} onChange={(event) => { if (isValidMonth(event.target.value)) setMonth(event.target.value) }} className="rounded-md border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100" />
            <button type="button" onClick={() => setMonth((current) => adjacentMonth(current, 1))} disabled={month === '9999-11'} aria-label="Next month" className="rounded-md border border-slate-300 p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"><ChevronRight className="h-5 w-5" /></button>
          </div>
        </div>
      </div>

      <div className="mb-4 space-y-2">
        {error && <ErrorAlert message={error} />}
        {walletError && <ErrorAlert message={`Could not load wallets: ${walletError}`} />}
        {actionError && <ErrorAlert message={actionError} />}
      </div>

      {loading ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">Loading budgets and progress…</p>
      ) : error && items.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">Budgets could not be displayed.</p>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center dark:border-slate-700 dark:bg-slate-900">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300"><TrendingDown className="h-6 w-6" /></div>
          <h3 className="font-semibold text-slate-900 dark:text-slate-100">No budgets yet</h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Add a spending budget or an income goal for Personal or your wallets to get started.</p>
          <PrimaryButton className="mt-4" onClick={openCreate}><span className="inline-flex items-center gap-2"><Plus className="h-4 w-4" /> Create a budget</span></PrimaryButton>
        </div>
      ) : (
        <div className="space-y-7">
          <BudgetSection title="Spending budgets" emptyMessage="No spending budgets yet." budgets={spendingBudgets} actuals={actuals} wallets={wallets} walletsLoading={walletsLoading} walletError={walletError} onEdit={openEdit} onDelete={handleDelete} />
          <BudgetSection title="Income budgets" emptyMessage="No income budgets yet." budgets={incomeBudgets} actuals={actuals} wallets={wallets} walletsLoading={walletsLoading} walletError={walletError} onEdit={openEdit} onDelete={handleDelete} />
        </div>
      )}

      {showForm && (
        <Modal title={editing ? 'Edit budget' : 'Add budget'} onClose={() => setShowForm(false)}>
          <BudgetForm initial={editing ?? undefined} wallets={wallets} walletsLoading={walletsLoading} walletError={walletError} onSubmit={(input) => editing ? update(editing.id, input) : create(input)} onCancel={() => setShowForm(false)} />
        </Modal>
      )}
    </div>
  )
}

function BudgetSection({ title, emptyMessage, budgets, actuals, wallets, walletsLoading, walletError, onEdit, onDelete }: {
  title: string
  emptyMessage: string
  budgets: Budget[]
  actuals: Record<string, number | null>
  wallets: Wallet[]
  walletsLoading: boolean
  walletError: string | null
  onEdit: (budget: Budget) => void
  onDelete: (budget: Budget) => void
}) {
  return (
    <section>
      <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{title}</h3>
      {budgets.length === 0 ? <p className="text-sm text-slate-500 dark:text-slate-400">{emptyMessage}</p> : (
        <div className="grid gap-3 md:grid-cols-2">
          {budgets.map((budget) => <BudgetCard key={budget.id} budget={budget} actual={actuals[budget.id] ?? null} wallets={wallets} walletsLoading={walletsLoading} walletError={walletError} onEdit={onEdit} onDelete={onDelete} />)}
        </div>
      )}
    </section>
  )
}

function BudgetCard({ budget, actual, wallets, walletsLoading, walletError, onEdit, onDelete }: {
  budget: Budget
  actual: number | null
  wallets: Wallet[]
  walletsLoading: boolean
  walletError: string | null
  onEdit: (budget: Budget) => void
  onDelete: (budget: Budget) => void
}) {
  const isIncome = budget.kind === 'income_target'
  const amount = Number(budget.amount)
  const title = isIncome ? 'Income goal' : budget.title || 'Spending budget'
  const accountNames = [
    ...(budget.include_personal ? ['Personal'] : []),
    ...budget.wallet_ids.map((id) => wallets.find((wallet) => wallet.id === id)?.name ?? (walletsLoading ? 'Loading wallet…' : walletError ? 'Wallet unavailable to display' : 'Unavailable wallet')),
  ].join(', ')
  const remaining = actual === null ? null : amount - actual
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${isIncome ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300'}`}>
            {isIncome ? <TrendingUp className="h-5 w-5" /> : <TrendingDown className="h-5 w-5" />}
          </span>
          <div className="min-w-0">
            <h4 className="break-words font-semibold text-slate-900 dark:text-slate-100">{title}</h4>
            <p className="mt-0.5 break-words text-xs text-slate-500 dark:text-slate-400">{accountNames}</p>
            {!isIncome && <p className="mt-1 break-words text-xs text-slate-500 dark:text-slate-400">{budget.categories.length ? budget.categories.join(' · ') : 'All categories'}</p>}
          </div>
        </div>
        <div className="flex shrink-0 gap-1">
          <button type="button" onClick={() => onEdit(budget)} className="rounded-md p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" aria-label={`Edit ${title}`}><Pencil className="h-4 w-4" /></button>
          <button type="button" onClick={() => onDelete(budget)} className="rounded-md p-2 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950" aria-label={`Delete ${title}`}><Trash2 className="h-4 w-4" /></button>
        </div>
      </div>
      {actual === null ? (
        <p className="mt-4 flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Progress unavailable. A selected wallet may no longer be accessible.</p>
      ) : (
        <div className="mt-4">
          <div className="mb-2 flex flex-wrap justify-between gap-1 text-sm"><span className="font-medium text-slate-900 dark:text-slate-100">{formatCurrency(actual)} {isIncome ? 'received' : 'spent'}</span><span className="text-slate-500 dark:text-slate-400">{formatCurrency(amount)} {isIncome ? 'goal' : 'limit'}</span></div>
          <ProgressBar actual={actual} target={amount} kind={budget.kind} title={title} />
          <p className="mt-2 text-right text-xs font-medium text-slate-500 dark:text-slate-400">{Math.round((actual / amount) * 100)}%</p>
          <p className={`mt-2 text-xs ${!isIncome && remaining !== null && remaining < 0 ? 'font-medium text-red-600 dark:text-red-400' : 'text-slate-500 dark:text-slate-400'}`}>
            {remaining !== null && (isIncome
              ? remaining > 0 ? `${formatCurrency(remaining)} more to reach goal` : remaining === 0 ? 'Goal reached' : `Goal reached · ${formatCurrency(-remaining)} above target`
              : remaining >= 0 ? `${formatCurrency(remaining)} remaining` : `${formatCurrency(-remaining)} over limit`)}
          </p>
        </div>
      )}
    </article>
  )
}

function ProgressBar({ actual, target, kind, title }: { actual: number; target: number; kind: BudgetKind; title: string }) {
  const ratio = target > 0 ? actual / target : 0
  const percent = Math.min(100, Math.max(0, ratio * 100))
  const color = kind === 'income_target' ? 'bg-emerald-500' : ratio > 1 ? 'bg-red-500' : ratio >= 0.8 ? 'bg-amber-500' : 'bg-sky-500'
  return (
    <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800" role="progressbar" aria-label={`${title} progress`} aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100} aria-valuetext={`${formatCurrency(actual)} of ${formatCurrency(target)}, ${Math.round(ratio * 100)}%`}>
      <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${percent}%` }} />
    </div>
  )
}
