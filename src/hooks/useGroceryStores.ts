import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { useAuth } from './useAuth'
import type { GroceryStore, GroceryStoreItem, GrocerySavedItem } from '../types/database'

export interface GroceryStoreWithItems extends GroceryStore {
  items: GroceryStoreItem[]
}

export function useGroceryStores() {
  const { user } = useAuth()
  const [stores, setStores] = useState<GroceryStoreWithItems[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!user || !supabase) { setLoading(false); return }
    setLoading(true)
    const [storesResult, itemsResult] = await Promise.all([
      supabase.from('grocery_stores').select('*').eq('user_id', user.id).order('name'),
      supabase.from('grocery_store_items').select('*').eq('user_id', user.id).order('created_at'),
    ])
    if (storesResult.error) setError(storesResult.error.message)
    else {
      const baseStores = (storesResult.data as GroceryStore[]) ?? []
      const storeItems = (itemsResult.data as GroceryStoreItem[]) ?? []
      setStores(baseStores.map((store) => ({ ...store, items: storeItems.filter((item) => item.store_id === store.id) })))
      setError(itemsResult.error?.message ?? null)
    }
    setLoading(false)
  }, [user])

  useEffect(() => { void refresh() }, [refresh])

  const create = useCallback(async (name: string, address: string | null = null) => {
    if (!user || !supabase) return { error: 'Not authenticated.' }
    const row = { id: crypto.randomUUID(), user_id: user.id, name: name.trim(), address: address?.trim() || null }
    const { error: saveError } = await supabase.from('grocery_stores').upsert(row)
    if (saveError) return { error: saveError.message }
    await refresh()
    return { error: null }
  }, [user, refresh])

  const update = useCallback(async (id: string, name: string, address: string | null) => {
    if (!supabase) return { error: 'Unavailable.' }
    const { error: saveError } = await supabase.from('grocery_stores').update({ name: name.trim(), address: address?.trim() || null }).eq('id', id)
    if (saveError) return { error: saveError.message }
    await refresh()
    return { error: null }
  }, [refresh])

  const remove = useCallback(async (id: string) => {
    if (!supabase) return { error: 'Unavailable.' }
    const { error: removeError } = await supabase.from('grocery_stores').delete().eq('id', id)
    if (removeError) return { error: removeError.message }
    await refresh()
    return { error: null }
  }, [refresh])

  const addSavedItem = useCallback(async (storeId: string, savedItem: GrocerySavedItem, price: number, barcode: string | null = null) => {
    if (!user || !supabase) return { error: 'Not authenticated.' }
    const row = { id: crypto.randomUUID(), store_id: storeId, saved_item_id: savedItem.id, user_id: user.id, price, barcode: barcode || savedItem.barcode }
    const { error: saveError } = await supabase.from('grocery_store_items').upsert(row, { onConflict: 'store_id,saved_item_id' })
    if (saveError) return { error: saveError.message }
    await refresh()
    return { error: null }
  }, [user, refresh])

  const updateStoreItemPrice = useCallback(async (id: string, price: number) => {
    if (!supabase) return { error: 'Unavailable.' }
    const { error: saveError } = await supabase.from('grocery_store_items').update({ price }).eq('id', id)
    if (saveError) return { error: saveError.message }
    await refresh()
    return { error: null }
  }, [refresh])

  const removeStoreItem = useCallback(async (id: string) => {
    if (!supabase) return { error: 'Unavailable.' }
    const { error: removeError } = await supabase.from('grocery_store_items').delete().eq('id', id)
    if (removeError) return { error: removeError.message }
    await refresh()
    return { error: null }
  }, [refresh])

  return { stores, loading, error, create, update, remove, addSavedItem, updateStoreItemPrice, removeStoreItem, refresh }
}
