import { Link } from 'react-router-dom'
import { ArrowRight, TrendingDown, TrendingUp } from 'lucide-react'
import { BudgetProgress } from '../budgets/BudgetProgress'
import { ErrorAlert } from '../ui/ErrorAlert'
import { useBudgets } from '../../hooks/useBudgets'
import { todayISO } from '../../lib/format'
import type { Wallet } from '../../types/database'

interface DashboardBudgetsProps {
  wallets: Wallet[]
  walletsLoading: boolean
  walletError: string | null
}

export function DashboardBudgets({ wallets, walletsLoading, walletError }: DashboardBudgetsProps) {
  const monthStart = `${todayISO().slice(0, 7)}-01`
  const { items, actuals, loading, error, refresh } = useBudgets(monthStart)
  const [year, month] = monthStart.split('-').map(Number)
  const monthLabel = new Intl.DateTimeFormat('en-PH', { month: 'long', year: 'numeric' })
    .format(new Date(year, month - 1, 1))

  return (
    <section className="mb-5" aria-labelledby="dashboard-budgets-title">
      <div className="mb-2 flex items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h3 id="dashboard-budgets-title" className="text-base font-bold text-slate-950 dark:text-slate-100">Budgets</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">{monthLabel}</p>
        </div>
        <Link to="/budgets" className="inline-flex items-center gap-1 text-sm font-medium text-sky-600 hover:text-sky-700 dark:text-sky-400 dark:hover:text-sky-300">
          Manage <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      {loading ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">Loading budgets…</p>
      ) : error ? (
        <div className="space-y-2">
          <ErrorAlert message={`Could not load budgets: ${error}`} />
          <button type="button" onClick={() => void refresh()} className="text-sm font-medium text-sky-600 hover:underline dark:text-sky-400">Try again</button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
          No budgets yet. <Link to="/budgets" className="font-medium text-sky-600 hover:underline dark:text-sky-400">Create a budget</Link> to track this month's progress.
        </div>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {[...items].sort((a, b) => Number(b.kind === 'income_target') - Number(a.kind === 'income_target')).map((budget) => {
            const isIncome = budget.kind === 'income_target'
            const title = budget.title || (isIncome ? 'Income goal' : 'Spending budget')
            const accountNames = [
              ...(budget.include_personal ? ['Personal'] : []),
              ...budget.wallet_ids.map((id) => wallets.find((wallet) => wallet.id === id)?.name
                ?? (walletsLoading ? 'Loading wallet…' : walletError ? 'Wallet unavailable to display' : 'Unavailable wallet')),
            ].join(', ')
            return (
              <article key={budget.id} className="min-w-0 rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div className="flex min-w-0 items-start gap-2">
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${isIncome ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300'}`}>
                    {isIncome ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
                  </span>
                  <div className="min-w-0">
                    <h4 className="break-words text-sm font-semibold text-slate-950 dark:text-slate-100">{title}</h4>
                    <p className="mt-0.5 break-words text-xs text-slate-500 dark:text-slate-400">{accountNames}</p>
                  </div>
                </div>
                <BudgetProgress actual={actuals[budget.id] ?? null} target={Number(budget.amount)} kind={budget.kind} title={title} compact />
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
