import type {
  CreditCard,
  Debt,
  Transfer,
  TransferDestinationType,
  TransferSourceType,
  Wallet,
} from '../types/database'

interface HasTransferSource {
  source_type: TransferSourceType
  source_wallet_id: string | null
}

interface HasTransferDestination {
  destination_type: TransferDestinationType
  destination_wallet_id: string | null
  destination_debt_id: string | null
  destination_credit_card_id: string | null
}

export function transferSourceLabel(transfer: HasTransferSource, wallets: Wallet[]): string {
  if (transfer.source_type === 'personal') return 'Personal'
  const wallet = wallets.find((w) => w.id === transfer.source_wallet_id)
  return wallet ? wallet.name : 'Wallet'
}

export function transferDestinationLabel(
  transfer: HasTransferDestination,
  wallets: Wallet[],
  debts: Debt[] = [],
  creditCards: CreditCard[] = [],
): string {
  if (transfer.destination_type === 'wallet') {
    const wallet = wallets.find((w) => w.id === transfer.destination_wallet_id)
    return wallet ? wallet.name : 'Wallet'
  }
  if (transfer.destination_type === 'debt') {
    const debt = debts.find((d) => d.id === transfer.destination_debt_id)
    return debt ? `${debt.name} (payment)` : 'Debt payment'
  }
  if (transfer.destination_type === 'credit_card') {
    const card = creditCards.find((c) => c.id === transfer.destination_credit_card_id)
    return card ? `${card.name} (bill payment)` : 'Credit card payment'
  }
  return 'Transfer destination'
}

export function transferCreatorLabel(
  transfer: Transfer,
  currentUserId: string,
  creatorEmails: Record<string, string>,
): string {
  if (transfer.user_id === currentUserId) return 'You'
  return creatorEmails[transfer.user_id] ?? 'Another member'
}
