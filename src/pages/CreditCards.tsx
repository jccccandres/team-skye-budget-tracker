import { useState } from 'react'
import { CreditCardForm } from '../components/credit-cards/CreditCardForm'
import { TransferForm } from '../components/transfers/TransferForm'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorAlert } from '../components/ui/ErrorAlert'
import { Modal } from '../components/ui/Modal'
import { PageHeader, SecondaryButton } from '../components/ui/PageHeader'
import { ExpandableAccountCard } from '../components/ui/ExpandableAccountCard'
import { useCreditCardBalances } from '../hooks/useCreditCardBalances'
import { useCreditCards } from '../hooks/useCreditCards'
import { formatCurrency } from '../lib/format'
import type { CreditCard } from '../types/database'
import { CreditCard as CreditCardIcon } from 'lucide-react'
import { CreditCardPaymentHistory } from '../components/credit-cards/CreditCardPaymentHistory'

export function CreditCardsPage() {
  const { items, loading, error, create, update, remove } = useCreditCards()
  const { balances, error: balancesError } = useCreditCardBalances()
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<CreditCard | null>(null)
  const [payingCard, setPayingCard] = useState<CreditCard | null>(null)
  const [historyCard, setHistoryCard] = useState<CreditCard | null>(null)
  const [expandedCards, setExpandedCards] = useState(new Set<string>())

  function closeForm() {
    setShowForm(false)
    setEditing(null)
  }

  function openEdit(card: CreditCard) {
    setEditing(card)
    setShowForm(true)
  }

  async function handleDelete(card: CreditCard) {
    if (!window.confirm(`Delete credit card "${card.name}"?`)) {
      return
    }
    await remove(card.id)
  }

  function owedFor(card: CreditCard): number {
    return balances[card.id]?.owed ?? 0
  }

  const totalLimit = items.reduce((sum, item) => sum + Number(item.limit_amount), 0)

  return (
    <div>
      <PageHeader
        title="Credit cards"
        description={`${items.length} cards · ${formatCurrency(totalLimit)} total limit`}
        action={
          <SecondaryButton onClick={() => setShowForm(true)}>
            Add card
          </SecondaryButton>
        }
      />

      {error && (
        <div className="mb-4">
          <ErrorAlert message={error} />
        </div>
      )}

      {balancesError && (
        <div className="mb-4">
          <ErrorAlert message={balancesError} />
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">Loading credit cards…</p>
      ) : items.length === 0 ? (
        <EmptyState message="No credit cards tracked yet. Add one to monitor limit, balance, and due dates." />
      ) : (
        <div className="space-y-3 pb-4 md:hidden">
          {items.map((card) => {
            const owed = owedFor(card)
            const availableCredit = Number(card.limit_amount) - owed
            const expanded = expandedCards.has(card.id)
            return (
              <ExpandableAccountCard
                key={card.id}
                title={card.name}
                subtitle={`Cutoff ${card.cutoff_day} · Due ${card.due_day}`}
                icon={<CreditCardIcon className="h-5 w-5" />}
                balanceLabel="Payable"
                balance={formatCurrency(owed)}
                balanceVariant="warning"
                expanded={expanded}
                onToggle={() => setExpandedCards((current) => {
                  const next = new Set(current)
                  if (next.has(card.id)) next.delete(card.id)
                  else next.add(card.id)
                  return next
                })}
                details={(
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/60">
                      <span className="text-xs text-slate-500 dark:text-slate-400">Limit</span>
                      <span className="mt-1 block text-lg font-bold text-slate-950 dark:text-slate-100">{formatCurrency(Number(card.limit_amount))}</span>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/60">
                      <span className="text-xs text-slate-500 dark:text-slate-400">Available</span>
                      <span className="mt-1 block text-lg font-bold text-slate-950 dark:text-slate-100">{formatCurrency(availableCredit)}</span>
                    </div>
                  </div>
                )}
                actions={(
                  <>
                    <SecondaryButton className="min-h-10 flex-1" onClick={() => setPayingCard(card)}>Pay</SecondaryButton>
                    <SecondaryButton className="min-h-10 flex-1" onClick={() => setHistoryCard(card)}>History</SecondaryButton>
                    <SecondaryButton className="min-h-10 flex-1" onClick={() => openEdit(card)}>Edit</SecondaryButton>
                    <SecondaryButton className="min-h-10 flex-1" onClick={() => void handleDelete(card)}>Delete</SecondaryButton>
                  </>
                )}
              />
            )
          })}
        </div>
      )}

      {showForm && (
        <Modal title={editing ? 'Edit credit card' : 'Add credit card'} onClose={closeForm}>
          <CreditCardForm
            initial={editing ?? undefined}
            onSubmit={(data) => (editing ? update(editing.id, data) : create(data))}
            onCancel={closeForm}
          />
        </Modal>
      )}

      {payingCard && (
        <Modal title={`Pay bill · ${payingCard.name}`} onClose={() => setPayingCard(null)}>
          <TransferForm
            presetCreditCardId={payingCard.id}
            onDone={() => setPayingCard(null)}
            onCancel={() => setPayingCard(null)}
          />
        </Modal>
      )}

      {historyCard && (
        <Modal title={`Payment history · ${historyCard.name}`} onClose={() => setHistoryCard(null)}>
          <CreditCardPaymentHistory card={historyCard} />
        </Modal>
      )}
    </div>
  )
}
