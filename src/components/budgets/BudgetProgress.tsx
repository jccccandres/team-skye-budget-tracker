import { AlertTriangle } from 'lucide-react'
import { formatCurrency } from '../../lib/format'
import type { BudgetKind } from '../../types/database'

interface BudgetProgressProps {
  actual: number | null
  target: number
  kind: BudgetKind
  title: string
  compact?: boolean
}

/** Shared progress display for the dashboard and the budget management page. */
export function BudgetProgress({ actual, target, kind, title, compact = false }: BudgetProgressProps) {
  if (actual === null) {
    return (
      <p className={`${compact ? 'mt-2 p-2 text-xs' : 'mt-4 p-3 text-sm'} flex items-start gap-2 rounded-lg bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300`}>
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Progress unavailable. A selected wallet may no longer be accessible.
      </p>
    )
  }

  const isIncome = kind === 'income_target'
  const ratio = target > 0 ? actual / target : 0
  const percent = Math.min(100, Math.max(0, ratio * 100))
  const remaining = target - actual
  // Expenses get worse as usage rises; income gets better as the goal nears.
  const color = isIncome
    ? ratio >= 1 ? 'bg-emerald-500' : ratio >= 0.8 ? 'bg-lime-500' : ratio >= 0.5 ? 'bg-amber-500' : 'bg-red-500'
    : ratio > 1 ? 'bg-red-500' : ratio >= 0.8 ? 'bg-amber-500' : ratio >= 0.5 ? 'bg-lime-500' : 'bg-emerald-500'

  return (
    <div className={compact ? 'mt-2' : 'mt-4'}>
      <div className={`${compact ? 'mb-1 text-xs' : 'mb-2 text-sm'} flex flex-wrap justify-between gap-1`}>
        <span className="font-medium text-slate-900 dark:text-slate-100">{formatCurrency(actual)} {isIncome ? 'received' : 'spent'}</span>
        <span className="text-slate-500 dark:text-slate-400">{formatCurrency(target)} {isIncome ? 'goal' : 'limit'}</span>
      </div>
      <div className={`${compact ? 'h-1.5' : 'h-2'} overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800`} role="progressbar" aria-label={`${title} progress`} aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100} aria-valuetext={`${formatCurrency(actual)} of ${formatCurrency(target)}, ${Math.round(ratio * 100)}%`}>
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${percent}%` }} />
      </div>
      <div className={`${compact ? 'mt-1 flex flex-row-reverse items-center justify-between gap-2' : 'mt-2'} text-xs`}>
        <p className="text-right font-medium text-slate-500 dark:text-slate-400">{Math.round(ratio * 100)}%</p>
        <p className={`${compact ? '' : 'mt-2'} ${!isIncome && remaining < 0 ? 'font-medium text-red-600 dark:text-red-400' : 'text-slate-500 dark:text-slate-400'}`}>
          {isIncome
            ? remaining > 0 ? `${formatCurrency(remaining)} more to reach goal` : remaining === 0 ? 'Goal reached' : `Goal reached · ${formatCurrency(-remaining)} above target`
            : remaining >= 0 ? `${formatCurrency(remaining)} remaining` : `${formatCurrency(-remaining)} over limit`}
        </p>
      </div>
    </div>
  )
}
