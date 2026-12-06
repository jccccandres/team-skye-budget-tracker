import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { notifyDataChanged } from '../lib/dataSync'
import type { CreateTransferInput, Transfer } from '../types/database'
import { useAuth } from './useAuth'

/**
 * @param enabled - Pass `false` to skip fetching transfers entirely (e.g.
 * when a consumer only needs aggregate totals from `get_wallet_totals` and
 * doesn't need the actual transfer rows). Defaults to `true`.
 */
export function useTransfers(enabled: boolean = true) {
  const { user } = useAuth()
  const [items, setItems] = useState<Transfer[]>([])
  const [creatorEmails, setCreatorEmails] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!supabase || !user || !enabled) {
      setItems([])
      setCreatorEmails({})
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    const { data, error: fetchError } = await supabase
      .from('transfers')
      .select('*')
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })

    if (fetchError) {
      setError(fetchError.message)
      setItems([])
      setCreatorEmails({})
      setLoading(false)
      return
    }

    const transfers = (data as Transfer[]) ?? []
    setItems(transfers)

    const peerIds = [...new Set(transfers.map((t) => t.user_id).filter((id) => id !== user.id))]
    if (peerIds.length === 0) {
      setCreatorEmails({})
    } else {
      const { data: emailRows } = await supabase.rpc('get_wallet_peer_emails', {
        peer_user_ids: peerIds,
      })

      const emails: Record<string, string> = {}
      for (const row of (emailRows as { user_id: string; email: string }[] | null) ?? []) {
        emails[row.user_id] = row.email
      }
      setCreatorEmails(emails)
    }

    setLoading(false)
  }, [user, enabled])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const createTransfer = useCallback(
    async (input: CreateTransferInput) => {
      if (!supabase || !user) return { error: 'Not authenticated.' }

      const { error: rpcError } = await supabase.rpc('create_transfer', {
        p_amount: input.amount,
        p_fee: input.fee,
        p_date: input.date,
        p_note: input.note,
        p_source_type: input.sourceType,
        p_source_wallet_id: input.sourceWalletId,
        p_destination_type: input.destinationType,
        p_destination_wallet_id: input.destinationWalletId,
        p_destination_savings_goal_id: input.destinationSavingsGoalId,
        p_destination_debt_id: input.destinationDebtId,
        p_destination_credit_card_id: input.destinationCreditCardId,
        p_category: input.category,
      })

      if (rpcError) return { error: rpcError.message }

      await refresh()
      notifyDataChanged()
      return { error: null }
    },
    [user, refresh],
  )

  const updateTransfer = useCallback(
    async (transferId: string, input: CreateTransferInput) => {
      if (!supabase || !user) return { error: 'Not authenticated.' }

      const { error: rpcError } = await supabase.rpc('update_transfer', {
        p_transfer_id: transferId,
        p_amount: input.amount,
        p_fee: input.fee,
        p_date: input.date,
        p_note: input.note,
        p_source_type: input.sourceType,
        p_source_wallet_id: input.sourceWalletId,
        p_destination_type: input.destinationType,
        p_destination_wallet_id: input.destinationWalletId,
        p_destination_savings_goal_id: input.destinationSavingsGoalId,
        p_destination_debt_id: input.destinationDebtId,
        p_destination_credit_card_id: input.destinationCreditCardId,
        p_category: input.category,
      })

      if (rpcError) return { error: rpcError.message }
      await refresh()
      notifyDataChanged()
      return { error: null }
    },
    [user, refresh],
  )

  const deleteTransfer = useCallback(
    async (transferId: string) => {
      if (!supabase || !user) return { error: 'Not authenticated.' }
      const { error: rpcError } = await supabase.rpc('delete_transfer', { p_transfer_id: transferId })
      if (rpcError) return { error: rpcError.message }
      await refresh()
      notifyDataChanged()
      return { error: null }
    },
    [user, refresh],
  )

  return { items, creatorEmails, loading, error, createTransfer, updateTransfer, deleteTransfer, refresh }
}

function inDateRange(date: string, start?: string, end?: string): boolean {
  if (start && date < start) return false
  if (end && date > end) return false
  return true
}

/**
 * Sum of transfers moving money OUT of a given source, optionally scoped to
 * a date range (inclusive). Omit `start`/`end` for an all-time total.
 *
 * Pass `walletId: null` for Personal - Personal transfers can only ever be
 * made by their own owner (there's no way for anyone else to move money
 * out of your Personal funds), so filtering to `userId` is correct there.
 *
 * For a shared wallet, ANY member can transfer money out of it, and that
 * should count against the wallet's balance regardless of which member did
 * it - so `userId` is intentionally NOT used to filter in that case.
 */
export function sumTransfersOut(
  transfers: Transfer[],
  walletId: string | null,
  start: string | undefined,
  end: string | undefined,
  userId: string,
): number {
  return transfers
    .filter((t) => inDateRange(t.date, start, end))
    .filter((t) =>
      walletId === null
        ? t.source_type === 'personal' && t.user_id === userId
        : t.source_type === 'wallet' && t.source_wallet_id === walletId,
    )
    .reduce((sum, t) => sum + Number(t.amount), 0)
}
