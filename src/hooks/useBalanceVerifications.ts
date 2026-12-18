import { useCallback, useEffect, useMemo, useState } from 'react'
import { notifyDataChanged, useDataChangeListener } from '../lib/dataSync'
import { todayISO } from '../lib/format'
import { supabase } from '../lib/supabaseClient'
import type { BalanceVerification, CreateBalanceVerificationInput, VerificationScopeType } from '../types/database'
import { useAuth } from './useAuth'

export interface VerificationScopeRef {
  scopeType: VerificationScopeType
  walletId: string | null
}

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100
}

function scopeKey(scope: VerificationScopeRef): string | null {
  if (scope.scopeType === 'personal') return 'personal'
  if (scope.scopeType === 'wallet' && scope.walletId) return `wallet:${scope.walletId}`
  return null
}

function scopeFromRow(row: BalanceVerification): VerificationScopeRef {
  return {
    scopeType: row.scope_type,
    walletId: row.wallet_id,
  }
}

export function useBalanceVerifications() {
  const { user } = useAuth()
  const [items, setItems] = useState<BalanceVerification[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!supabase || !user) {
      setItems([])
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)

    const { data, error: fetchError } = await supabase
      .from('balance_verifications')
      .select('*')
      .in('scope_type', ['personal', 'wallet'])
      .order('created_at', { ascending: false })
      .limit(500)

    if (fetchError) {
      setError(fetchError.message)
      setItems([])
      setLoading(false)
      return
    }

    setItems((data as BalanceVerification[]) ?? [])
    setLoading(false)
  }, [user])

  useEffect(() => {
    void refresh()
  }, [refresh])
  useDataChangeListener(refresh)

  const latestByScope = useMemo(() => {
    const map = new Map<string, BalanceVerification>()
    for (const row of items) {
      const key = scopeKey(scopeFromRow(row))
      if (key !== null && !map.has(key)) {
        map.set(key, row)
      }
    }
    return map
  }, [items])

  const latestForScope = useCallback(
    (scope: VerificationScopeRef): BalanceVerification | null => {
      const key = scopeKey(scope)
      return key === null ? null : latestByScope.get(key) ?? null
    },
    [latestByScope],
  )

  const createVerification = useCallback(
    async (input: CreateBalanceVerificationInput) => {
      if (!supabase || !user) return { error: 'Not authenticated.' }

      if (input.scopeType === 'wallet' && !input.walletId) {
        return { error: 'Wallet verification requires a wallet.' }
      }

      if (!Number.isFinite(input.actualAmount)) {
        return { error: 'Enter a valid actual amount.' }
      }

      const { data: totalsData, error: totalsError } = await supabase
        .rpc('get_wallet_totals', {
          p_wallet_id: input.scopeType === 'wallet' ? input.walletId : null,
          p_start: null,
          p_end: null,
        })
        .single()

      if (totalsError) return { error: totalsError.message }

      const totals = totalsData as {
        total_income: number
        total_expenses: number
        total_credit_card_expenses: number
        transferred_out: number
      }

      const expectedAmount = Number(totals.total_income) -
        (Number(totals.total_expenses) - Number(totals.total_credit_card_expenses)) -
        Number(totals.transferred_out)

      const delta = roundCurrency(input.actualAmount - expectedAmount)
      const hasAdjustment = Math.abs(delta) >= 0.01

      let adjustmentKind: BalanceVerification['adjustment_kind'] = 'none'
      let adjustmentReferenceId: string | null = null

      if (hasAdjustment) {
        if (delta > 0) {
          const { data: incomeData, error: incomeError } = await supabase
            .from('income')
            .insert({
              user_id: user.id,
              wallet_id: input.scopeType === 'wallet' ? input.walletId : null,
              amount: roundCurrency(Math.abs(delta)),
              source: 'Balance Reconciliation',
              frequency: 'One-time',
              date: input.date || todayISO(),
            })
            .select('id')
            .single()

          if (incomeError) return { error: incomeError.message }

          adjustmentKind = 'income'
          adjustmentReferenceId = (incomeData as { id: string }).id
        } else {
          const { data: expenseData, error: expenseError } = await supabase
            .from('expenses')
            .insert({
              user_id: user.id,
              wallet_id: input.scopeType === 'wallet' ? input.walletId : null,
              amount: roundCurrency(Math.abs(delta)),
              category: 'Balance Reconciliation',
              description: 'Balance verification adjustment',
              payment_source: 'wallet',
              credit_card_id: null,
              date: input.date || todayISO(),
            })
            .select('id')
            .single()

          if (expenseError) return { error: expenseError.message }

          adjustmentKind = 'expense'
          adjustmentReferenceId = (expenseData as { id: string }).id
        }
      }

      const { data: verificationData, error: verificationError } = await supabase
        .from('balance_verifications')
        .insert({
          user_id: user.id,
          scope_type: input.scopeType,
          wallet_id: input.scopeType === 'wallet' ? input.walletId : null,
          savings_goal_id: null,
          expected_amount: roundCurrency(expectedAmount),
          actual_amount: roundCurrency(input.actualAmount),
          delta,
          note: input.note,
          adjustment_applied: hasAdjustment,
          adjustment_kind: adjustmentKind,
          adjustment_reference_id: adjustmentReferenceId,
        })
        .select('*')
        .single()

      if (verificationError) return { error: verificationError.message }

      await refresh()
      notifyDataChanged()

      return {
        error: null,
        verification: verificationData as BalanceVerification,
      }
    },
    [user, refresh],
  )

  return {
    items,
    loading,
    error,
    latestForScope,
    createVerification,
    refresh,
  }
}
