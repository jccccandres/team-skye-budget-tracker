import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDownRight, ArrowUpRight, ChevronDown, CreditCard as CreditCardIcon, Landmark, PiggyBank, Plus, UserRound, Users, Wallet as WalletIcon } from 'lucide-react'
import { DashboardActionMenu } from '../components/quick-add/DashboardActionMenu'
import { QuickAddModals } from '../components/quick-add/QuickAddModals'
import { savingsQuickAddActions, type QuickAddAction, type QuickAddScope } from '../components/quick-add/types'
import { TransferHistory } from '../components/transfers/TransferHistory'
import { ProgressBar } from '../components/savings/ProgressBar'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorAlert } from '../components/ui/ErrorAlert'
import { PageHeader } from '../components/ui/PageHeader'
import { useBalanceVerifications } from '../hooks/useBalanceVerifications'
import { useDashboard } from '../hooks/useDashboard'
import { usePreferences } from '../hooks/usePreferences'
import { useSavingsGoals } from '../hooks/useSavings'
import { useWallets } from '../hooks/useWallets'
import { listPanel } from '../lib/classes'
import { formatCurrency, formatDate, formatDateTime, formatMonthDay } from '../lib/format'
import { debtCategoryLabel, type Wallet } from '../types/database'
import type { WalletWithMembers } from '../hooks/useWallets'
import type { DashboardStatCardActions } from '../components/dashboard/DashboardStatCards'

interface DashboardActionContext {
  title: string
  scope: QuickAddScope
  walletId: string | null
}

function expenseSourceLabel(walletId: string | null, wallets: Wallet[]): string {
  if (!walletId) return 'Personal'
  const wallet = wallets.find((w) => w.id === walletId)
  return wallet ? `${wallet.name} (shared)` : 'Shared wallet'
}

function AccountOverviewCard({
  title,
  subtitle,
  icon,
  balance,
  income,
  expenses,
  expanded,
  onToggle,
  actions,
}: {
  title: string
  subtitle: string
  icon: ReactNode
  balance: number
  income: number
  expenses: number
  expanded: boolean
  onToggle: () => void
  actions?: DashboardStatCardActions
}) {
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
          <span className="block text-[11px] font-medium uppercase tracking-wide text-slate-400">Balance</span>
          <span className={`mt-1 block text-lg font-bold tabular-nums ${balance >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
            {formatCurrency(balance)}
          </span>
        </span>
        <ChevronDown className={`h-5 w-5 shrink-0 text-slate-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />
      </button>

      {expanded && (
        <div className="border-t border-slate-100 p-3 dark:border-slate-800 sm:p-4">
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={actions?.onIncome}
              className="rounded-xl bg-emerald-50 p-4 text-left transition hover:bg-emerald-100 dark:bg-emerald-950/30 dark:hover:bg-emerald-950/50"
            >
              <span className="flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400"><ArrowUpRight className="h-4 w-4" />Income</span>
              <span className="mt-2 block text-xl font-bold text-slate-950 dark:text-slate-100">{formatCurrency(income)}</span>
            </button>
            <button
              type="button"
              onClick={actions?.onExpense}
              className="rounded-xl bg-red-50 p-4 text-left transition hover:bg-red-100 dark:bg-red-950/30 dark:hover:bg-red-950/50"
            >
              <span className="flex items-center gap-2 text-xs font-medium text-red-700 dark:text-red-400"><ArrowDownRight className="h-4 w-4" />Expenses</span>
              <span className="mt-2 block text-xl font-bold text-slate-950 dark:text-slate-100">{formatCurrency(expenses)}</span>
            </button>
          </div>
        </div>
      )}
    </article>
  )
}

function PersonalAccountCard({
  data,
  latestVerifiedAt,
  expanded,
  onToggle,
  actions,
}: {
  data: ReturnType<typeof useDashboard>['data']
  latestVerifiedAt: string | null
  expanded: boolean
  onToggle: () => void
  actions?: DashboardStatCardActions
}) {
  return (
    <AccountOverviewCard
      title="Personal"
      subtitle={latestVerifiedAt ? `Verified ${formatDateTime(latestVerifiedAt)}` : 'Not verified yet'}
      icon={<UserRound className="h-5 w-5" />}
      balance={data.netBalance}
      income={data.monthIncome}
      expenses={data.monthExpenses}
      expanded={expanded}
      onToggle={onToggle}
      actions={actions}
    />
  )
}

function WalletAccountCard({
  wallet,
  latestVerifiedAt,
  expanded,
  onToggle,
  actions,
}: {
  wallet: WalletWithMembers
  latestVerifiedAt: string | null
  expanded: boolean
  onToggle: () => void
  actions?: DashboardStatCardActions
}) {
  const { data } = useDashboard(wallet.id)
  return (
    <AccountOverviewCard
      title={wallet.name}
      subtitle={latestVerifiedAt ? `Verified ${formatDateTime(latestVerifiedAt)} · ${wallet.members.length > 1 ? 'Shared' : 'Personal wallet'}` : 'Not verified yet'}
      icon={wallet.members.length > 1 ? <Users className="h-5 w-5" /> : <WalletIcon className="h-5 w-5" />}
      balance={data.netBalance}
      income={data.monthIncome}
      expenses={data.monthExpenses}
      expanded={expanded}
      onToggle={onToggle}
      actions={actions}
    />
  )
}

function DashboardAccountCard({
  title, subtitle, icon, balanceLabel, balance, balanceVariant = 'positive', expanded, onToggle, children,
}: {
  title: string
  subtitle: string
  icon: ReactNode
  balanceLabel: string
  balance: number
  balanceVariant?: 'positive' | 'negative' | 'neutral' | 'warning'
  expanded: boolean
  onToggle: () => void
  children?: ReactNode
}) {
  const balanceClasses = {
    positive: 'text-emerald-700 dark:text-emerald-400',
    negative: 'text-red-700 dark:text-red-400',
    neutral: 'text-slate-950 dark:text-slate-100',
    warning: 'text-amber-700 dark:text-amber-400',
  }

  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_8px_30px_rgba(15,23,42,0.06)] dark:border-slate-800 dark:bg-slate-900">
      <button type="button" onClick={onToggle} aria-expanded={expanded} className="flex w-full items-center gap-3 p-4 text-left sm:p-5">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">{icon}</span>
        <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-slate-950 dark:text-slate-100">{title}</span><span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{subtitle}</span></span>
        <span className="text-right"><span className="block text-[11px] font-medium uppercase tracking-wide text-slate-400">{balanceLabel}</span><span className={`mt-1 block text-lg font-bold tabular-nums ${balanceClasses[balanceVariant]}`}>{formatCurrency(balance)}</span></span>
        <ChevronDown className={`h-5 w-5 shrink-0 text-slate-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />
      </button>
      {expanded && children ? <div className="border-t border-slate-100 p-3 dark:border-slate-800 sm:p-4">{children}</div> : null}
    </article>
  )
}

export function DashboardPage() {
  const [expandedWallets, setExpandedWallets] = useState(new Set<string>())
  const [expandedSavings, setExpandedSavings] = useState(new Set<string>())
  const [expandedCreditCards, setExpandedCreditCards] = useState(new Set<string>())
  const [expandedDebts, setExpandedDebts] = useState(new Set<string>())
  const [isPersonalExpanded, setIsPersonalExpanded] = useState(false)
  const [actionMenu, setActionMenu] = useState<DashboardActionContext | null>(null)
  const [activeForm, setActiveForm] = useState<QuickAddAction | null>(null)
  const [formWalletId, setFormWalletId] = useState<string | null>(null)
  const [verifyScope, setVerifyScope] = useState<QuickAddScope>({
    scopeType: 'personal',
    walletId: null,
    savingsGoalId: null,
  })

  const { showFab } = usePreferences()
  const actionsEnabled = !showFab
  const { data, loading, error } = useDashboard(undefined)
  const { wallets } = useWallets()
  const { items: savingsGoals, loading: savingsLoading } = useSavingsGoals()
  const { latestForScope } = useBalanceVerifications()

  const personalLatest = latestForScope({
    scopeType: 'personal',
    walletId: null,
    savingsGoalId: null,
  })

  const walletVerificationInfo = useMemo(
    () =>
      wallets.map((wallet) => ({
        walletId: wallet.id,
        latest: latestForScope({
          scopeType: 'wallet',
          walletId: wallet.id,
          savingsGoalId: null,
        }),
      })),
    [wallets, latestForScope],
  )

  const unverifiedSummaryText = useMemo(() => {
    const unverifiedWalletCount = walletVerificationInfo.filter((item) => !item.latest).length
    const unverifiedSavingsCount = savingsGoals.filter(
      (goal) =>
        !latestForScope({ scopeType: 'savings_goal', walletId: null, savingsGoalId: goal.id }),
    ).length

    const parts: string[] = []
    if (!personalLatest) parts.push('Personal')
    if (unverifiedWalletCount > 0) {
      parts.push(`${unverifiedWalletCount} wallet${unverifiedWalletCount === 1 ? '' : 's'}`)
    }
    if (unverifiedSavingsCount > 0) {
      parts.push(`${unverifiedSavingsCount} savings goal${unverifiedSavingsCount === 1 ? '' : 's'}`)
    }

    if (parts.length === 0) return null
    return `Not yet verified: ${parts.join(', ')}.`
  }, [walletVerificationInfo, savingsGoals, latestForScope, personalLatest])

  function openActionMenu(context: DashboardActionContext) {
    setActionMenu(context)
  }

  function handleActionSelect(action: QuickAddAction) {
    if (!actionMenu) return

    setFormWalletId(actionMenu.walletId)
    setVerifyScope(actionMenu.scope)
    setActionMenu(null)
    setActiveForm(action)
  }

  function closeActiveForm() {
    setActiveForm(null)
  }

  function openDirectAction(action: QuickAddAction, context: DashboardActionContext) {
    setFormWalletId(context.walletId)
    setVerifyScope(context.scope)
    setActiveForm(action)
  }

  function buildCardActions(context: DashboardActionContext): DashboardStatCardActions | undefined {
    if (!actionsEnabled) return undefined
    return {
      onIncome: () => openDirectAction('income', context),
      onExpense: () => openDirectAction('expense', context),
      onTransfer: () => openDirectAction('transfer', context),
      onNetBalance: () => openActionMenu(context),
    }
  }

  const personalActionContext: DashboardActionContext = {
    title: 'Personal',
    scope: { scopeType: 'personal', walletId: null, savingsGoalId: null },
    walletId: null,
  }

  function walletActionContext(wallet: WalletWithMembers): DashboardActionContext {
    return {
      title: wallet.name,
      scope: { scopeType: 'wallet', walletId: wallet.id, savingsGoalId: null },
      walletId: wallet.id,
    }
  }

  function savingsActionContext(goalName: string, goalId: string): DashboardActionContext {
    return {
      title: goalName,
      scope: { scopeType: 'savings_goal', walletId: null, savingsGoalId: goalId },
      walletId: null,
    }
  }

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="All-time overview"
      />

      {unverifiedSummaryText && (
        <div className="mb-4">
          <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
            {unverifiedSummaryText}
          </p>
        </div>
      )}

      {error && <div className="mb-4"><ErrorAlert message={error} /></div>}

      {loading ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">Loading dashboard…</p>
      ) : (
        <>
          <section className="mt-6">
            <div className="mb-3 flex items-end justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">Accounts</p>
                <h3 className="mt-1 text-lg font-bold text-slate-950 dark:text-slate-100">Money overview</h3>
              </div>
              {actionsEnabled && (
                <button
                  type="button"
                  onClick={() => openActionMenu(personalActionContext)}
                  className="flex min-h-10 items-center gap-2 rounded-xl bg-slate-950 px-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white"
                >
                  <Plus className="h-4 w-4" /> Add
                </button>
              )}
            </div>

            <div className="space-y-3">
              <PersonalAccountCard
                data={data}
                latestVerifiedAt={personalLatest?.created_at ?? null}
                expanded={isPersonalExpanded}
                onToggle={() => setIsPersonalExpanded((current) => !current)}
                actions={buildCardActions(personalActionContext)}
              />

              {wallets.map((wallet) => (
                <WalletAccountCard
                  key={wallet.id}
                  wallet={wallet}
                  latestVerifiedAt={walletVerificationInfo.find((item) => item.walletId === wallet.id)?.latest?.created_at ?? null}
                  expanded={expandedWallets.has(wallet.id)}
                  onToggle={() => setExpandedWallets((prev) => {
                    const next = new Set(prev)
                    if (next.has(wallet.id)) next.delete(wallet.id)
                    else next.add(wallet.id)
                    return next
                  })}
                  actions={buildCardActions(walletActionContext(wallet))}
                />
              ))}
            </div>
          </section>

          <section className="mt-8">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Savings</h3>
              <Link to="/savings" className="text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100">View all</Link>
            </div>
            {savingsLoading ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">Loading savings…</p>
            ) : savingsGoals.length === 0 ? (
              <EmptyState message="No savings goals yet. Add one from the Savings page." />
            ) : (
              <div className="space-y-3">
                {savingsGoals.map((goal) => (
                  <DashboardAccountCard
                    key={goal.id}
                    title={goal.name}
                    subtitle={goal.target_date ? `Target ${formatDate(goal.target_date)}` : 'No target date'}
                    icon={<PiggyBank className="h-5 w-5" />}
                    balanceLabel="Saved"
                    balance={Number(goal.current_amount)}
                    balanceVariant="positive"
                    expanded={expandedSavings.has(goal.id)}
                    onToggle={() => setExpandedSavings((current) => {
                      const next = new Set(current)
                      if (next.has(goal.id)) next.delete(goal.id)
                      else next.add(goal.id)
                      return next
                    })}
                  >
                    <div>
                      {goal.target_amount ? (
                        <div>
                          <div className="mb-2 flex justify-between text-xs text-slate-500 dark:text-slate-400"><span>Progress</span><span>{formatCurrency(goal.target_amount)} target</span></div>
                          <ProgressBar current={goal.current_amount} target={goal.target_amount} />
                        </div>
                      ) : <p className="text-sm text-slate-500 dark:text-slate-400">No target amount set.</p>}
                      {actionsEnabled && (
                        <div className="mt-3">
                          <button type="button" onClick={() => openActionMenu(savingsActionContext(goal.name, goal.id))} className="min-h-10 w-full rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white dark:bg-slate-100 dark:text-slate-950">Deposit / Withdraw</button>
                        </div>
                      )}
                    </div>
                  </DashboardAccountCard>
                ))}
              </div>
            )}
          </section>

          {data.creditCards.length > 0 && (
            <section className="mt-8">
              <h3 className="mb-3 text-lg font-semibold text-slate-900 dark:text-slate-100">Credit cards</h3>
              <div className="space-y-3">
                {data.creditCards.map((card) => (
                  <DashboardAccountCard
                    key={card.name}
                    title={card.name}
                    subtitle={`Due ${formatMonthDay(card.dueDateThisMonth)}`}
                    icon={<CreditCardIcon className="h-5 w-5" />}
                    balanceLabel="This month's bill"
                    balance={card.billableThisMonth}
                    balanceVariant="warning"
                    expanded={expandedCreditCards.has(card.name)}
                    onToggle={() => setExpandedCreditCards((current) => {
                      const next = new Set(current)
                      if (next.has(card.name)) next.delete(card.name)
                      else next.add(card.name)
                      return next
                    })}
                  >
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/60"><span className="text-xs text-slate-500 dark:text-slate-400">Next month</span><span className="mt-1 block text-lg font-bold text-slate-950 dark:text-slate-100">{formatCurrency(card.billableNextMonth)}</span></div>
                      <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/60"><span className="text-xs text-slate-500 dark:text-slate-400">Next due date</span><span className="mt-1 block text-sm font-bold text-slate-950 dark:text-slate-100">{formatMonthDay(card.dueDateNextMonth)}</span></div>
                    </div>
                  </DashboardAccountCard>
                ))}
              </div>
            </section>
          )}

          {data.hasDebts && (
            <section className="mt-8">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Loans &amp; debts</h3>
                <Link to="/debts" className="text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100">View all</Link>
              </div>
              <div className="space-y-3">
                {data.upcomingDebts.map((debt) => (
                  <DashboardAccountCard
                    key={debt.id}
                    title={debt.name}
                    subtitle={`${debtCategoryLabel(debt.category)} · Due ${debt.due_date ? formatDate(debt.due_date) : '—'}`}
                    icon={<Landmark className="h-5 w-5" />}
                    balanceLabel="Remaining"
                    balance={Number(debt.remaining_balance)}
                    balanceVariant="warning"
                    expanded={expandedDebts.has(debt.id)}
                    onToggle={() => setExpandedDebts((current) => {
                      const next = new Set(current)
                      if (next.has(debt.id)) next.delete(debt.id)
                      else next.add(debt.id)
                      return next
                    })}
                  >
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/60"><span className="text-xs text-slate-500 dark:text-slate-400">Monthly payment</span><span className="mt-1 block text-lg font-bold text-slate-950 dark:text-slate-100">{formatCurrency(Number(debt.monthly_payment ?? 0))}</span></div>
                      <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/60"><span className="text-xs text-slate-500 dark:text-slate-400">Total balance</span><span className="mt-1 block text-lg font-bold text-slate-950 dark:text-slate-100">{formatCurrency(Number(debt.total_amount))}</span></div>
                    </div>
                  </DashboardAccountCard>
                ))}
              </div>
            </section>
          )}

          <section className="mt-8">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Recent expenses</h3>
              <Link to="/expenses" className="text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100">
                View all
              </Link>
            </div>
            {data.recentExpenses.length === 0 ? (
              <EmptyState message="No expenses recorded yet." />
            ) : (
              <ul className={listPanel}>
                {data.recentExpenses.map((expense) => (
                  <li
                    key={expense.id}
                    className="flex items-center justify-between px-4 py-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">{expense.category}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {formatDate(expense.date)}
                        {' · '}
                        {expenseSourceLabel(expense.wallet_id, wallets)}
                        {expense.description ? ` · ${expense.description}` : ''}
                      </p>
                    </div>
                    <span
                      className={`text-sm font-medium ${
                        expense.payment_source === 'credit_card'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {formatCurrency(Number(expense.amount))}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="mt-8">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Transfer history</h3>
              <Link to="/transfers" className="text-sm font-medium text-sky-600 hover:text-sky-700 dark:text-sky-400 dark:hover:text-sky-300">See more</Link>
            </div>
            <TransferHistory limit={10} manageActions={false} />
          </section>
        </>
      )}

      {actionMenu && (
        <DashboardActionMenu
          title={actionMenu.title}
          actions={actionMenu.scope.scopeType === 'savings_goal' ? savingsQuickAddActions : undefined}
          onSelect={handleActionSelect}
          onClose={() => setActionMenu(null)}
        />
      )}

      <QuickAddModals
        activeForm={activeForm}
        walletId={formWalletId}
        verifyScope={verifyScope}
        onClose={closeActiveForm}
        onWalletIdChange={setFormWalletId}
      />
    </div>
  )
}
