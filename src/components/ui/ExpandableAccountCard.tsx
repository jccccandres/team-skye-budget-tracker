import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'

interface ExpandableAccountCardProps {
  title: string
  subtitle: string
  icon: ReactNode
  balanceLabel: string
  balance: string
  balanceVariant?: 'positive' | 'negative' | 'neutral' | 'warning'
  details?: ReactNode
  actions?: ReactNode
  expanded: boolean
  onToggle: () => void
}

const balanceClasses = {
  positive: 'text-emerald-700 dark:text-emerald-400',
  negative: 'text-red-700 dark:text-red-400',
  neutral: 'text-slate-950 dark:text-slate-100',
  warning: 'text-amber-700 dark:text-amber-400',
}

export function ExpandableAccountCard({
  title,
  subtitle,
  icon,
  balanceLabel,
  balance,
  balanceVariant = 'neutral',
  details,
  actions,
  expanded,
  onToggle,
}: ExpandableAccountCardProps) {
  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_8px_30px_rgba(15,23,42,0.06)] dark:border-slate-800 dark:bg-slate-900">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="flex w-full items-center gap-3 p-4 text-left sm:p-5"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-slate-950 dark:text-slate-100">{title}</span>
          <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{subtitle}</span>
        </span>
        <span className="text-right">
          <span className="block text-[11px] font-medium uppercase tracking-wide text-slate-400">{balanceLabel}</span>
          <span className={`mt-1 block text-lg font-bold tabular-nums ${balanceClasses[balanceVariant]}`}>{balance}</span>
        </span>
        <ChevronDown className={`h-5 w-5 shrink-0 text-slate-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />
      </button>

      {expanded && (
        <div className="border-t border-slate-100 p-3 dark:border-slate-800 sm:p-4">
          {details}
          {actions && <div className="mt-3 flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
    </article>
  )
}
