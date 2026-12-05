import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from './useAuth'
import { useOnlineStatus } from '../lib/offlineStore'
import type { GroceryItemCategory, GroceryPriceHistory, GrocerySavedItem } from '../types/database'

export function useSavedGroceryItems() {
  const { user } = useAuth()
  const online = useOnlineStatus()
  const [items, setItems] = useState<GrocerySavedItem[]>([])
  const [history, setHistory] = useState<GroceryPriceHistory[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!user || !supabase) {
      setLoading(false)
      return
    }
    setLoading(true)
    const [itemsResult, historyResult] = await Promise.all([
      supabase.from('grocery_saved_items').select('*').eq('user_id', user.id).order('name'),
      supabase.from('grocery_price_history').select('*').eq('user_id', user.id).order('changed_at', { ascending: false }).limit(250),
    ])
    if (itemsResult.error) setError(itemsResult.error.message)
    else {
      setItems((itemsResult.data as GrocerySavedItem[]) ?? [])
      setError(null)
    }
    if (!historyResult.error) setHistory((historyResult.data as GroceryPriceHistory[]) ?? [])
    setLoading(false)
  }, [user])

  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => { if (online) void refresh() }, [online, refresh])

  const findByBarcode = useCallback(async (barcode: string) => {
    if (!user || !supabase) return null
    const { data, error: lookupError } = await supabase
      .from('grocery_saved_items').select('*').eq('user_id', user.id).eq('barcode', barcode).maybeSingle()
    if (lookupError) throw new Error(lookupError.message)
    return data as GrocerySavedItem | null
  }, [user])

  const findByName = useCallback(async (name: string) => {
    if (!user || !supabase) return null
    const { data, error: lookupError } = await supabase
      .from('grocery_saved_items').select('*').eq('user_id', user.id).ilike('name', name).maybeSingle()
    if (lookupError) throw new Error(lookupError.message)
    return data as GrocerySavedItem | null
  }, [user])

  const createSaved = useCallback(async (input: { barcode: string; name: string; price: number; category: GroceryItemCategory }) => {
    if (!user || !supabase) return { error: 'Not authenticated.' }
    const row = {
      id: crypto.randomUUID(), user_id: user.id, barcode: input.barcode, name: input.name,
      price: input.price, category: input.category,
    }
    const { error: saveError } = await supabase.from('grocery_saved_items').upsert(row, { onConflict: 'user_id,barcode' })
    if (saveError) return { error: saveError.message }
    await supabase.from('grocery_price_history').insert({
      id: crypto.randomUUID(), saved_item_id: row.id, user_id: user.id,
      old_price: null, new_price: input.price, source: 'scan',
    })
    await refresh()
    return { error: null }
  }, [user, refresh])

  const updateSaved = useCallback(async (id: string, input: { name: string; price: number; category: GroceryItemCategory }) => {
    if (!user || !supabase) return { error: 'Not authenticated.' }
    const existing = items.find((item) => item.id === id)
    if (!existing) return { error: 'Saved item not found.' }
    const { error: saveError } = await supabase.from('grocery_saved_items').update(input).eq('id', id)
    if (saveError) return { error: saveError.message }
    if (existing.price !== input.price) {
      await supabase.from('grocery_price_history').insert({
        id: crypto.randomUUID(), saved_item_id: id, user_id: user.id,
        old_price: existing.price, new_price: input.price, source: 'manual',
      })
    }
    await refresh()
    return { error: null }
  }, [user, items, refresh])

  const updatePriceFromScan = useCallback(async (item: GrocerySavedItem, price: number) => {
    if (!user || !supabase) return { error: 'Not authenticated.' }
    if (item.price !== price) {
      const { error: saveError } = await supabase.from('grocery_saved_items').update({ price }).eq('id', item.id)
      if (saveError) return { error: saveError.message }
      await supabase.from('grocery_price_history').insert({
        id: crypto.randomUUID(), saved_item_id: item.id, user_id: user.id,
        old_price: item.price, new_price: price, source: 'scan',
      })
      await refresh()
    }
    return { error: null }
  }, [user, refresh])

  const removeSaved = useCallback(async (id: string) => {
    if (!supabase) return { error: 'Unavailable.' }
    const { error: removeError } = await supabase.from('grocery_saved_items').delete().eq('id', id)
    if (removeError) return { error: removeError.message }
    await refresh()
    return { error: null }
  }, [refresh])

  return { items, history, loading, error, online, findByBarcode, findByName, createSaved, updateSaved, updatePriceFromScan, removeSaved, refresh }
}
