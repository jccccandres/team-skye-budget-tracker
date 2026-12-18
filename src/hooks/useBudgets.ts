import { useCallback, useEffect, useRef, useState } from 'react'
import { notifyDataChanged, useDataChangeListener } from '../lib/dataSync'
import { supabase } from '../lib/supabaseClient'
import type { Budget, BudgetInput } from '../types/database'
import { useAuth } from './useAuth'

interface BudgetState {
  scope: string
  items: Budget[]
  actuals: Record<string, number | null>
  loading: boolean
  error: string | null
}

function nextMonthStart(monthStart: string): string {
  const match = /^(\d{4})-(\d{2})-01$/.exec(monthStart)
  if (!match) throw new Error('Month must be the first day of a month in YYYY-MM-DD format.')
  const year = Number(match[1])
  const month = Number(match[2])
  if (year < 1 || month < 1 || month > 12 || (year === 9999 && month === 12)) {
    throw new Error('Month is out of range.')
  }
  const nextYear = month === 12 ? year + 1 : year
  const nextMonth = month === 12 ? 1 : month + 1
  return `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}-01`
}

function budgetValues(input: BudgetInput): BudgetInput {
  return {
    kind: input.kind,
    title: input.title,
    wallet_ids: input.wallet_ids,
    include_personal: input.include_personal,
    categories: input.categories,
    amount: input.amount,
  }
}

export function useBudgets(monthStart: string) {
  const { user } = useAuth()
  const userId = user?.id ?? null
  const scope = JSON.stringify([userId, monthStart])
  const currentScope = useRef(scope)
  currentScope.current = scope
  const requestId = useRef(0)
  const [state, setState] = useState<BudgetState>({
    scope, items: [], actuals: {}, loading: Boolean(userId), error: null,
  })

  const refresh = useCallback(async () => {
    // A write started in an earlier scope must not restart that scope's fetch.
    if (currentScope.current !== scope) return
    const request = ++requestId.current
    const isCurrent = () => currentScope.current === scope && requestId.current === request

    if (!supabase || !userId) {
      setState({ scope, items: [], actuals: {}, loading: false, error: null })
      return
    }

    setState({ scope, items: [], actuals: {}, loading: true, error: null })
    try {
      const end = nextMonthStart(monthStart)
      const [budgetsResult, progressResult] = await Promise.all([
        supabase.from('budgets').select('*').eq('user_id', userId).order('created_at'),
        supabase.rpc('get_budget_progress', { p_start: monthStart, p_end: end }),
      ])
      if (budgetsResult.error) throw new Error(budgetsResult.error.message)
      if (progressResult.error) throw new Error(progressResult.error.message)

      const items = (budgetsResult.data ?? []) as Budget[]
      const actuals: Record<string, number | null> = {}
      for (const row of progressResult.data ?? []) {
        const value = row.actual
        const validValue = value === null || typeof value === 'number'
          || (typeof value === 'string' && value.trim() !== '')
        const actual = value === null ? null : Number(value)
        if (typeof row.budget_id !== 'string' || !validValue || (actual !== null && !Number.isFinite(actual))) {
          throw new Error('Invalid budget progress returned by the server.')
        }
        actuals[row.budget_id] = actual
      }
      if (items.some((item) => !Object.hasOwn(actuals, item.id))) {
        throw new Error('Budget progress is incomplete. Please refresh and try again.')
      }
      if (isCurrent()) setState({ scope, items, actuals, loading: false, error: null })
    } catch (cause) {
      if (isCurrent()) {
        setState({
          scope, items: [], actuals: {}, loading: false,
          error: cause instanceof Error ? cause.message : 'Could not load budgets.',
        })
      }
    }
  }, [monthStart, scope, userId])

  useEffect(() => {
    void refresh()
    return () => { requestId.current++ }
  }, [refresh])
  useDataChangeListener(refresh)

  const create = useCallback(async (input: BudgetInput) => {
    if (!supabase || !userId) return { error: 'Not authenticated.' }
    const { error } = await supabase.from('budgets').insert({ ...budgetValues(input), user_id: userId })
    if (error) return { error: error.message }
    notifyDataChanged()
    await refresh()
    return { error: null }
  }, [refresh, userId])

  const update = useCallback(async (id: string, input: BudgetInput) => {
    if (!supabase || !userId) return { error: 'Not authenticated.' }
    const { data, error } = await supabase.from('budgets').update(budgetValues(input))
      .eq('id', id).eq('user_id', userId).select('id')
    if (error) return { error: error.message }
    if (!data?.length) return { error: 'Budget not found or access denied.' }
    notifyDataChanged()
    await refresh()
    return { error: null }
  }, [refresh, userId])

  const remove = useCallback(async (id: string) => {
    if (!supabase || !userId) return { error: 'Not authenticated.' }
    const { data, error } = await supabase.from('budgets').delete()
      .eq('id', id).eq('user_id', userId).select('id')
    if (error) return { error: error.message }
    if (!data?.length) return { error: 'Budget not found or access denied.' }
    notifyDataChanged()
    await refresh()
    return { error: null }
  }, [refresh, userId])

  const visibleState = state.scope === scope
    ? state
    : { items: [], actuals: {}, loading: Boolean(userId), error: null }

  return { items: visibleState.items, actuals: visibleState.actuals, loading: visibleState.loading,
    error: visibleState.error, create, update, remove, refresh }
}
