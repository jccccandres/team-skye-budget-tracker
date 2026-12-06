import { useState } from 'react'
import { TransferHistory } from '../components/transfers/TransferHistory'
import { TransferForm } from '../components/transfers/TransferForm'
import { Modal } from '../components/ui/Modal'
import { PageHeader, PrimaryButton } from '../components/ui/PageHeader'

export function TransfersPage() {
  const [showCreate, setShowCreate] = useState(false)

  return (
    <div>
      <PageHeader
        title="Transfers"
        description="View, edit, and delete your transfer history"
        action={<PrimaryButton className="rounded-xl" onClick={() => setShowCreate(true)}>New transfer</PrimaryButton>}
      />

      <TransferHistory />

      {showCreate && (
        <Modal title="New transfer" onClose={() => setShowCreate(false)}>
          <TransferForm onDone={() => setShowCreate(false)} onCancel={() => setShowCreate(false)} />
        </Modal>
      )}
    </div>
  )
}
