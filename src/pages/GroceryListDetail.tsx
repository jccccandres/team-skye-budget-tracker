import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AddItemForm } from '../components/grocery/AddItemForm'
import { PricePromptModal } from '../components/grocery/PricePromptModal'
import { ErrorAlert } from '../components/ui/ErrorAlert'
import { EmptyState } from '../components/ui/EmptyState'
import { PageHeader } from '../components/ui/PageHeader'
import { useGroceryItems } from '../hooks/useGroceryItems'
import { useGroceryLists } from '../hooks/useGroceryLists'
import { useSavedGroceryItems } from '../hooks/useSavedGroceryItems'
import { useGroceryStores } from '../hooks/useGroceryStores'
import { formatCurrency } from '../lib/format'
import type { GroceryItem, GroceryItemCategory, GrocerySavedItem } from '../types/database'
import { BarcodeScannerModal } from '../components/grocery/BarcodeScannerModal'
import { BarcodeScanButton } from '../components/grocery/BarcodeScanButton'
import { BarcodePriceModal } from '../components/grocery/BarcodePriceModal'
import { UnknownBarcodeModal } from '../components/grocery/UnknownBarcodeModal'

const sections: { category: GroceryItemCategory; label: string }[] = [
  { category: 'meat_frozen', label: 'Meat & Frozen' },
  { category: 'fruits_veggies', label: 'Fruits & Vegetables' },
  { category: 'pantry_snacks', label: 'Pantry & Snacks' },
  { category: 'household_cleaning', label: 'Household & Cleaning' },
]

export function GroceryListDetailPage() {
  const { listId } = useParams<{ listId: string }>()
  const { lists, loading: listsLoading } = useGroceryLists()
  const {
    items,
    loading: itemsLoading,
    error,
    online,
    pendingIds,
    total,
    checkedCount,
    addItem,
    updateItem,
    setChecked,
    removeItem,
  } = useGroceryItems(listId ?? null)
  const savedCatalog = useSavedGroceryItems()
  const storeCatalog = useGroceryStores()
  const [pricePromptFor, setPricePromptFor] = useState<GroceryItem | null>(null)
  const [scannerOpen, setScannerOpen] = useState(false)
  const [unknownBarcode, setUnknownBarcode] = useState<string | null>(null)
  const [knownBarcodeItem, setKnownBarcodeItem] = useState<GrocerySavedItem | null>(null)
  const [barcodeTargetItem, setBarcodeTargetItem] = useState<GroceryItem | null>(null)
  const [linkUnknownBarcode, setLinkUnknownBarcode] = useState<{ item: GroceryItem; barcode: string } | null>(null)

  const list = lists.find((l) => l.id === listId)

  function handleToggle(item: GroceryItem) {
    if (item.checked) {
      const shouldUncheck = window.confirm(`Mark "${item.name}" as unchecked?`)
      if (!shouldUncheck) return

      // Unchecking clears the price too — it'll be re-prompted if checked again.
      void setChecked(item.id, false, null, item.previous_price ?? item.unit_price ?? item.price, item.quantity ?? 1, item.unit_price ?? item.price)
    } else {
      setPricePromptFor(item)
    }
  }

  async function handleRemove(item: GroceryItem) {
    if (!window.confirm(`Remove "${item.name}"?`)) return
    await removeItem(item.id)
  }

  async function handleBarcode(barcode: string) {
    setScannerOpen(false)
    try {
      const saved = await savedCatalog.findByBarcode(barcode)
      if (saved) {
        const store = list?.store_id ? storeCatalog.stores.find((candidate) => candidate.id === list.store_id) : undefined
        const storeItem = store?.items.find((candidate) => candidate.saved_item_id === saved.id)
        setKnownBarcodeItem(storeItem ? { ...saved, price: storeItem.price } : saved)
      } else if (barcodeTargetItem) {
        setLinkUnknownBarcode({ item: barcodeTargetItem, barcode })
      } else {
        setUnknownBarcode(barcode)
      }
    } catch (lookupError) {
      window.alert(lookupError instanceof Error ? lookupError.message : 'Could not look up barcode.')
    }
  }

  async function addScannedItem(saved: GrocerySavedItem, price: number) {
    const selectedStore = list?.store_id
      ? storeCatalog.stores.find((candidate) => candidate.id === list.store_id)
      : undefined

    const result = selectedStore
      ? await storeCatalog.addSavedItem(selectedStore.id, saved, price)
      : await savedCatalog.updatePriceFromScan(saved, price)

    if (!result.error) {
      if (barcodeTargetItem) {
        await updateItem(barcodeTargetItem.id, {
          name: saved.name,
          category: saved.category,
          price,
          previous_price: barcodeTargetItem.unit_price ?? barcodeTargetItem.price ?? saved.price,
          quantity: barcodeTargetItem.quantity ?? 1,
          unit_price: price,
        })
      } else {
        await addItem(saved.name, saved.category, price, false, list?.store_id ?? null, knownBarcodeItem?.price ?? saved.price)
      }
      setKnownBarcodeItem(null)
      setBarcodeTargetItem(null)
    } else window.alert(result.error)
  }

  async function handleSuggestedAdd(name: string, category: GroceryItemCategory, suggestion?: GrocerySavedItem) {
    const saved = suggestion ?? await savedCatalog.findByName(name)
    if (!saved) return addItem(name, category)

    const store = list?.store_id
      ? storeCatalog.stores.find((candidate) => candidate.id === list.store_id)
      : undefined
    const storeItem = store?.items.find((candidate) => candidate.saved_item_id === saved.id)
    const price = storeItem?.price ?? saved.price

    return addItem(saved.name, saved.category, price, false, list?.store_id ?? null, price)
  }

  return (
    <div>
      <Link
        to="/grocery"
        className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
      >
        ← All lists
      </Link>

      <PageHeader
        title={list?.name ?? (listsLoading ? 'Loading…' : 'List not found')}
        description={
          items.length === 0
            ? undefined
            : `${checkedCount} of ${items.length} checked · Total ${formatCurrency(total)}${
                online ? '' : ' · Offline — changes will sync when you\'re back online'
              }`
        }
      />

      {error && (
        <div className="mb-4">
          <ErrorAlert message={error} />
        </div>
      )}

      <div className="mb-3">
        <div className="mb-3 flex justify-end">
          <BarcodeScanButton onClick={() => setScannerOpen(true)} />
        </div>
        <AddItemForm
          onSubmit={handleSuggestedAdd}
          suggestions={
            list?.store_id
              ? (() => {
                  const selectedStore = storeCatalog.stores.find((store) => store.id === list.store_id)
                  const linkedIds = new Set(selectedStore?.items.map((storeItem) => storeItem.saved_item_id) ?? [])
                  return savedCatalog.items.filter((saved) => linkedIds.has(saved.id))
                })()
              : savedCatalog.items
          }
        />
      </div>

      {itemsLoading && items.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">Loading items…</p>
      ) : items.length === 0 ? (
        <EmptyState message="No items yet. Add your first grocery item above." />
      ) : (
        <div className="space-y-6">
          {sections.map(({ category, label }) => {
            const sectionItems = [...items.filter((i) => i.category === category)].sort(
              (a, b) => Number(a.checked) - Number(b.checked),
            )
            if (sectionItems.length === 0) return null

            return (
              <div key={category}>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {label} ({sectionItems.length})
                </h3>
                <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_8px_30px_rgba(15,23,42,0.06)] dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900">
                  {sectionItems.map((item) => (
                    <li key={item.id} className="flex items-center gap-3 px-3 py-3.5 transition-colors hover:bg-slate-50/70 sm:px-4 dark:hover:bg-slate-800/40">
                      <input
                        type="checkbox"
                        checked={item.checked}
                        onChange={() => handleToggle(item)}
                        className="h-6 w-6 shrink-0 cursor-pointer rounded-md border-slate-300 text-slate-900 focus:ring-2 focus:ring-slate-400 focus:ring-offset-2 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-offset-slate-900"
                        aria-label={`Mark ${item.name} as ${item.checked ? 'unchecked' : 'checked'}`}
                      />
                      <span className="min-w-0 flex-1">
                        <span
                          className={
                            'block truncate text-sm ' +
                            (item.checked
                              ? 'text-slate-400 line-through dark:text-slate-500'
                              : 'text-slate-900 dark:text-slate-100')
                          }
                        >
                          {item.name}
                          {pendingIds.has(item.id) ? (
                            <span className="ml-2 text-xs text-slate-400 dark:text-slate-500">(not synced)</span>
                          ) : null}
                        </span>
                        {item.checked && (item.quantity !== 1 || item.unit_price != null) && (
                          <span className="mt-0.5 block text-xs font-medium text-slate-500 dark:text-slate-400">
                            {item.quantity !== 1 ? `× ${item.quantity}` : 'Quantity 1'}
                            {item.unit_price != null ? ` · ${formatCurrency(item.unit_price)} per piece` : ''}
                          </span>
                        )}
                      </span>
                      {item.checked && item.price != null && (
                        <span className="flex shrink-0 flex-col items-end">
                          <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                            {formatCurrency(item.price)}
                          </span>
                          {item.previous_price != null && (
                            <span className="text-xs text-slate-400 dark:text-slate-500">
                              Previous {formatCurrency(item.previous_price)}
                            </span>
                          )}
                        </span>
                      )}
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setBarcodeTargetItem(item)
                            setScannerOpen(true)
                          }}
                          className="min-h-10 shrink-0 rounded-xl border border-slate-200 px-2.5 text-xs font-semibold text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 active:scale-95 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        >
                          Scan
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRemove(item)}
                          className="min-h-10 shrink-0 rounded-xl border border-transparent px-3 text-xs font-semibold text-slate-400 transition hover:border-red-100 hover:bg-red-50 hover:text-red-600 active:scale-95 dark:text-slate-500 dark:hover:border-red-950/50 dark:hover:bg-red-950/30 dark:hover:text-red-400"
                        >
                          Remove
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </div>
      )}

      {pricePromptFor && (
        <PricePromptModal
          itemName={pricePromptFor.name}
          initialPrice={pricePromptFor.unit_price ?? pricePromptFor.price}
          initialQuantity={pricePromptFor.quantity ?? 1}
          onConfirm={(totalPrice, quantity, unitPrice) => {
            void (async () => {
              await setChecked(pricePromptFor.id, true, totalPrice, pricePromptFor.previous_price ?? pricePromptFor.price, quantity, unitPrice)

              if (unitPrice != null) {
                try {
                  const saved = await savedCatalog.findByName(pricePromptFor.name)
                  if (saved) {
                    await savedCatalog.updatePriceFromScan(saved, unitPrice)
                    const store = list?.store_id
                      ? storeCatalog.stores.find((candidate) => candidate.id === list.store_id)
                      : undefined
                    if (store) await storeCatalog.addSavedItem(store.id, saved, unitPrice)
                  }
                } catch (syncError) {
                  console.error('Could not update saved grocery item price', syncError)
                }
              }
              setPricePromptFor(null)
            })()
          }}
          onCancel={() => setPricePromptFor(null)}
        />
      )}

      {scannerOpen && (
        <BarcodeScannerModal
          onBarcode={(barcode) => void handleBarcode(barcode)}
          onCancel={() => {
            setScannerOpen(false)
            setBarcodeTargetItem(null)
          }}
        />
      )}

      {unknownBarcode && (
        <UnknownBarcodeModal
          barcode={unknownBarcode}
          onSave={async (input) => {
            const result = await savedCatalog.createSaved({ barcode: unknownBarcode, ...input })
            if (!result.error) {
              if (list?.store_id) {
                const saved = await savedCatalog.findByBarcode(unknownBarcode)
                const store = storeCatalog.stores.find((candidate) => candidate.id === list.store_id)
                if (saved && store) await storeCatalog.addSavedItem(store.id, saved, input.price)
              }
              await addItem(input.name, input.category, input.price, false, list?.store_id ?? null, null)
              setUnknownBarcode(null)
            }
            return result
          }}
          onCancel={() => setUnknownBarcode(null)}
        />
      )}

      {knownBarcodeItem && (
        <BarcodePriceModal
          item={knownBarcodeItem}
          onConfirm={(price) => void addScannedItem(knownBarcodeItem, price)}
          onCancel={() => {
            setKnownBarcodeItem(null)
            setBarcodeTargetItem(null)
          }}
        />
      )}

      {linkUnknownBarcode && (
        <UnknownBarcodeModal
          barcode={linkUnknownBarcode.barcode}
          initialName={linkUnknownBarcode.item.name}
          initialPrice={linkUnknownBarcode.item.unit_price ?? linkUnknownBarcode.item.price}
          initialCategory={linkUnknownBarcode.item.category}
          onSave={async (input) => {
            const result = await savedCatalog.createSaved({ barcode: linkUnknownBarcode.barcode, ...input })
            if (!result.error) {
              const saved = await savedCatalog.findByBarcode(linkUnknownBarcode.barcode)
              const store = list?.store_id
                ? storeCatalog.stores.find((candidate) => candidate.id === list.store_id)
                : undefined
              if (saved && store) await storeCatalog.addSavedItem(store.id, saved, input.price)
              await updateItem(linkUnknownBarcode.item.id, {
                name: input.name,
                category: input.category,
                price: input.price,
                previous_price: linkUnknownBarcode.item.unit_price ?? linkUnknownBarcode.item.price ?? input.price,
                quantity: linkUnknownBarcode.item.quantity ?? 1,
                unit_price: input.price,
              })
              setLinkUnknownBarcode(null)
              setBarcodeTargetItem(null)
            }
            return result
          }}
          onCancel={() => {
            setLinkUnknownBarcode(null)
            setBarcodeTargetItem(null)
          }}
        />
      )}
    </div>
  )
}
