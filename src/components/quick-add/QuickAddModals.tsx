import { ExpenseForm } from '../expenses/ExpenseForm'
import { IncomeForm } from '../income/IncomeForm'
import { TransferForm } from '../transfers/TransferForm'
import { VerifyBalanceModal } from '../verification/VerifyBalanceModal'
import { Modal } from '../ui/Modal'
import { useBalanceVerifications } from '../../hooks/useBalanceVerifications'
import { useExpenses } from '../../hooks/useExpenses'
import { useIncome } from '../../hooks/useIncome'
import { useToast } from '../../hooks/useToast'
import { useWallets } from '../../hooks/useWallets'
import type { QuickAddAction, QuickAddScope } from './types'

interface QuickAddModalsProps {
  activeForm: QuickAddAction | null
  walletId: string | null
  verifyScope: QuickAddScope
  onClose: () => void
  onWalletIdChange: (id: string | null) => void
}

export function QuickAddModals({
  activeForm,
  walletId,
  verifyScope,
  onClose,
  onWalletIdChange,
}: QuickAddModalsProps) {
  const { wallets } = useWallets()
  const { createVerification } = useBalanceVerifications()
  const { showToast } = useToast()
  const { create: createExpense } = useExpenses(walletId)
  const { create: createIncome } = useIncome(walletId)

  async function handleVerify(input: {
    scopeType: QuickAddScope['scopeType']
    walletId: string | null
    actualAmount: number
    date: string
    note: string | null
  }) {
    const result = await createVerification(input)
    if (result.error) {
      showToast(result.error, 'error')
      return { error: result.error }
    }

    const verified = result.verification
    if (!verified) {
      showToast('Balance verification failed.', 'error')
      return { error: 'Balance verification failed.' }
    }

    if (Math.abs(Number(verified.delta)) < 0.01) {
      showToast('Balance verified. No adjustment was needed.', 'success')
    } else {
      showToast('Balance verified. A reconciliation transaction was added.', 'success')
    }

    return { error: null }
  }

  return (
    <>
      {activeForm === 'transfer' && (
        <Modal title="Transfer money" onClose={onClose}>
          <TransferForm onDone={onClose} onCancel={onClose} />
        </Modal>
      )}

      {activeForm === 'expense' && (
        <Modal title="Add expense" onClose={onClose}>
          <div className="space-y-4">
            <ExpenseForm
              walletId={walletId}
              onWalletIdChange={onWalletIdChange}
              onSubmit={createExpense}
              onCancel={onClose}
            />
          </div>
        </Modal>
      )}

      {activeForm === 'income' && (
        <Modal title="Add income" onClose={onClose}>
          <div className="space-y-4">
            <IncomeForm
              walletId={walletId}
              onWalletIdChange={onWalletIdChange}
              onSubmit={createIncome}
              onCancel={onClose}
            />
          </div>
        </Modal>
      )}

      {activeForm === 'verify' && (
        <VerifyBalanceModal
          wallets={wallets}
          defaultScope={verifyScope}
          onClose={onClose}
          onVerify={handleVerify}
        />
      )}
    </>
  )
}
