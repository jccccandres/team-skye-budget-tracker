import { useState } from 'react'
import { ProgressBar } from '../components/savings/ProgressBar'
import { SavingsGoalForm } from '../components/savings/SavingsGoalForm'
import { SavingsTransactionForm } from '../components/savings/SavingsTransactionForm'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorAlert } from '../components/ui/ErrorAlert'
import { Modal } from '../components/ui/Modal'
import { PageHeader, PrimaryButton, SecondaryButton } from '../components/ui/PageHeader'
import { useSavingsGoals, useSavingsTransactions } from '../hooks/useSavings'
import { formatCurrency, formatDate } from '../lib/format'
import type { SavingsGoal } from '../types/database'
import { PiggyBank } from 'lucide-react'
import { ExpandableAccountCard } from '../components/ui/ExpandableAccountCard'

function GoalCard({ goal, onEdit, onDelete }: { goal: SavingsGoal; onEdit: () => void; onDelete: () => void }) {
  const [expanded, setExpanded] = useState(false)
  const [showTxnForm, setShowTxnForm] = useState(false)
  const { items: transactions, loading, create, remove } = useSavingsTransactions(
    expanded || showTxnForm ? goal.id : null,
  )
  const { refresh: refreshGoals } = useSavingsGoals()

  async function handleAddTransaction(data: Parameters<typeof create>[0]) {
    const result = await create(data)
    if (!result.error) await refreshGoals()
    return result
  }

  async function handleDeleteTransaction(id: string) {
    if (!window.confirm('Delete this transaction?')) return
    await remove(id)
    await refreshGoals()
  }

  return (
    <>
      <ExpandableAccountCard
        title={goal.name}
        subtitle={goal.target_date ? `Target ${formatDate(goal.target_date)}` : 'No target date'}
        icon={<PiggyBank className="h-5 w-5" />}
        balanceLabel="Saved"
        balance={formatCurrency(goal.current_amount)}
        balanceVariant="positive"
        expanded={expanded}
        onToggle={() => setExpanded((value) => !value)}
        details={
          <div>
            {goal.target_amount ? (
              <div>
                <div className="mb-2 flex justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Progress</span>
                  <span>{formatCurrency(goal.target_amount)} target</span>
                </div>
                <ProgressBar current={goal.current_amount} target={goal.target_amount} />
              </div>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">No target amount set.</p>
            )}

            {loading ? (
              <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">Loading history…</p>
            ) : transactions.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">No transactions yet.</p>
            ) : (
              <ul className="mt-4 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                {transactions.map((txn) => (
                  <li key={txn.id} className="flex items-center justify-between text-sm">
                    <div>
                      <span className="text-slate-700 dark:text-slate-300">{formatDate(txn.date)}</span>
                      {txn.note ? <span className="text-slate-400 dark:text-slate-500"> · {txn.note}</span> : null}
                    </div>
                    <div className="flex items-center gap-3">
                      <span
                        className={
                          txn.type === 'deposit'
                            ? 'font-medium text-emerald-700 dark:text-emerald-400'
                            : 'font-medium text-red-700 dark:text-red-400'
                        }
                      >
                        {txn.type === 'deposit' ? '+' : '−'}
                        {formatCurrency(txn.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleDeleteTransaction(txn.id)}
                        className="text-xs text-slate-400 hover:text-red-600"
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        }
        actions={
          <>
            <PrimaryButton onClick={() => setShowTxnForm(true)}>Deposit / Withdraw</PrimaryButton>
            <SecondaryButton onClick={onEdit}>Edit</SecondaryButton>
            <SecondaryButton onClick={onDelete}>Delete</SecondaryButton>
          </>
        }
      />

      {showTxnForm && (
        <Modal title={`Add transaction · ${goal.name}`} onClose={() => setShowTxnForm(false)}>
          <SavingsTransactionForm
            onSubmit={handleAddTransaction}
            onCancel={() => setShowTxnForm(false)}
          />
        </Modal>
      )}
    </>
  )
}

export function SavingsPage() {
  const { items, loading, error, create, update, remove } = useSavingsGoals()
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<SavingsGoal | null>(null)

  function closeForm() {
    setShowForm(false)
    setEditing(null)
  }

  async function handleDelete(goal: SavingsGoal) {
    if (!window.confirm(`Delete savings goal "${goal.name}"? This also removes its history.`)) {
      return
    }
    await remove(goal.id)
  }

  const totalSaved = items.reduce((sum, g) => sum + Number(g.current_amount), 0)

  return (
    <div>
      <PageHeader
        title="Savings"
        description={`${items.length} goal${items.length === 1 ? '' : 's'} · ${formatCurrency(totalSaved)} total saved`}
        action={
          <PrimaryButton
            onClick={() => {
              setEditing(null)
              setShowForm(true)
            }}
          >
            Add goal
          </PrimaryButton>
        }
      />

      {error && (
        <div className="mb-4">
          <ErrorAlert message={error} />
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">Loading savings goals…</p>
      ) : items.length === 0 ? (
        <EmptyState message="No savings goals yet. Add one to start setting money aside." />
      ) : (
        <div className="space-y-4">
          {items.map((goal) => (
            <GoalCard
              key={goal.id}
              goal={goal}
              onEdit={() => {
                setEditing(goal)
                setShowForm(true)
              }}
              onDelete={() => void handleDelete(goal)}
            />
          ))}
        </div>
      )}

      {showForm && (
        <Modal title={editing ? 'Edit goal' : 'Add savings goal'} onClose={closeForm}>
          <SavingsGoalForm
            initial={editing ?? undefined}
            onSubmit={(data) => (editing ? update(editing.id, data) : create(data))}
            onCancel={closeForm}
          />
        </Modal>
      )}
    </div>
  )
}
