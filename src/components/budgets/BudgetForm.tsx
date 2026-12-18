import { type FormEvent, useState } from 'react'
import { EXPENSE_CATEGORIES, type Budget, type BudgetInput, type BudgetKind, type Wallet } from '../../types/database'
import { ErrorAlert } from '../ui/ErrorAlert'
import { FormField, SelectInput, TextInput } from '../ui/FormField'
import { PrimaryButton } from '../ui/PageHeader'

interface BudgetFormProps {
  initial?: Budget
  wallets: Wallet[]
  walletsLoading: boolean
  walletError: string | null
  onSubmit: (input: BudgetInput) => Promise<{ error: string | null }>
  onCancel: () => void
}

const PERSONAL_ACCOUNT = 'personal'

export function BudgetForm({ initial, wallets, walletsLoading, walletError, onSubmit, onCancel }: BudgetFormProps) {
  const [kind, setKind] = useState<BudgetKind>(initial?.kind ?? 'spending_limit')
  const [title, setTitle] = useState(initial?.title ?? '')
  const [walletIds, setWalletIds] = useState<string[]>(initial?.kind === 'spending_limit' ? initial.wallet_ids : [])
  const [includePersonal, setIncludePersonal] = useState(initial?.kind === 'spending_limit' && initial.include_personal)
  const [incomeAccount, setIncomeAccount] = useState(initial?.kind === 'income_target' ? initial.include_personal ? PERSONAL_ACCOUNT : initial.wallet_ids[0] ?? '' : '')
  const [categories, setCategories] = useState<string[]>(initial?.categories ?? [])
  const [amount, setAmount] = useState(initial ? String(initial.amount) : '')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const availableIds = new Set(wallets.map((wallet) => wallet.id))
  const missingWalletIds = walletsLoading || walletError ? [] : walletIds.filter((id) => !availableIds.has(id))
  const categoryOptions = [...EXPENSE_CATEGORIES, ...categories.filter((category) => !EXPENSE_CATEGORIES.some((item) => item === category))]

  function toggleValue(value: string, values: string[], setValues: (values: string[]) => void) {
    setValues(values.includes(value) ? values.filter((item) => item !== value) : [...values, value])
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const parsedAmount = Number(amount)
    const personalSelected = kind === 'spending_limit' ? includePersonal : incomeAccount === PERSONAL_ACCOUNT
    const selectedWallets = kind === 'spending_limit' ? walletIds : incomeAccount && !personalSelected ? [incomeAccount] : []
    if (kind === 'spending_limit' && !title.trim()) {
      setError('Enter a title for this spending budget.')
      return
    }
    if (selectedWallets.length > 0 && (walletsLoading || walletError)) {
      setError('Wallets must load successfully before saving a budget with selected wallets.')
      return
    }
    if ((!personalSelected && selectedWallets.length === 0) || selectedWallets.some((id) => !availableIds.has(id))) {
      setError('Select Personal or accessible wallets and remove any unavailable wallets.')
      return
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Enter an amount greater than zero.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const result = await onSubmit({
        kind,
        title: kind === 'spending_limit' ? title.trim() : null,
        wallet_ids: selectedWallets,
        include_personal: personalSelected,
        categories: kind === 'spending_limit' ? categories : [],
        amount: parsedAmount,
      })
      if (result.error) setError(result.error)
      else onCancel()
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Could not save budget.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <p className="text-sm text-slate-500 dark:text-slate-400">Your budget is personal and repeats every calendar month. Changing the progress month does not change the budget.</p>
      <FormField label="Budget type" htmlFor="budget-kind">
        <SelectInput id="budget-kind" value={kind} onChange={(event) => setKind(event.target.value as BudgetKind)}>
          <option value="spending_limit">Spending budget</option>
          <option value="income_target">Income budget</option>
        </SelectInput>
      </FormField>
      {kind === 'spending_limit' && (
        <FormField label="Title" htmlFor="budget-title">
          <TextInput id="budget-title" required value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Household essentials" />
        </FormField>
      )}
      <p className="text-sm text-slate-500 dark:text-slate-400">Personal includes transactions not assigned to a wallet.</p>
      {walletsLoading && <p className="text-sm text-slate-500 dark:text-slate-400">Loading wallets…</p>}
      {walletError && <ErrorAlert message={`Could not load wallets: ${walletError}`} />}
      {kind === 'spending_limit' ? (
        <fieldset>
          <legend className="text-sm font-medium text-slate-700 dark:text-slate-300">Accounts <span className="font-normal text-slate-500">(select Personal and/or wallets)</span></legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:text-slate-200">
              <input type="checkbox" checked={includePersonal} onChange={(event) => setIncludePersonal(event.target.checked)} className="h-4 w-4 accent-sky-600" />
              Personal
            </label>
            {!walletsLoading && !walletError && wallets.map((wallet) => (
              <label key={wallet.id} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:text-slate-200">
                <input type="checkbox" checked={walletIds.includes(wallet.id)} onChange={() => toggleValue(wallet.id, walletIds, setWalletIds)} className="h-4 w-4 accent-sky-600" />
                <span className="min-w-0 break-words">{wallet.name}</span>
              </label>
            ))}
            {(walletsLoading || walletError) && walletIds.map((id) => (
              <label key={id} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:text-slate-200">
                <input type="checkbox" checked onChange={() => toggleValue(id, walletIds, setWalletIds)} className="h-4 w-4 accent-sky-600" />
                {wallets.find((wallet) => wallet.id === id)?.name ?? 'Selected wallet'} (uncheck to remove)
              </label>
            ))}
            {missingWalletIds.map((id) => (
              <label key={id} className="flex items-center gap-2 rounded-lg border border-amber-300 px-3 py-2 text-sm text-amber-800 dark:border-amber-800 dark:text-amber-300">
                <input type="checkbox" checked onChange={() => toggleValue(id, walletIds, setWalletIds)} className="h-4 w-4 accent-sky-600" />
                Unavailable wallet (uncheck to remove)
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <FormField label="Account" htmlFor="budget-wallet">
          <SelectInput id="budget-wallet" required value={incomeAccount} onChange={(event) => setIncomeAccount(event.target.value)}>
            <option value="">Select an account</option>
            <option value={PERSONAL_ACCOUNT}>Personal</option>
            {incomeAccount && incomeAccount !== PERSONAL_ACCOUNT && (walletsLoading || walletError || !availableIds.has(incomeAccount)) && <option value={incomeAccount}>{walletsLoading ? 'Loading wallet…' : walletError ? 'Wallet unavailable to display' : 'Unavailable wallet — select another'}</option>}
            {!walletsLoading && !walletError && wallets.map((wallet) => <option key={wallet.id} value={wallet.id}>{wallet.name}</option>)}
          </SelectInput>
        </FormField>
      )}
      {kind === 'spending_limit' && (
        <fieldset>
          <legend className="text-sm font-medium text-slate-700 dark:text-slate-300">Expense categories <span className="font-normal text-slate-500">(optional)</span></legend>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Leave all categories unchecked to include all expenses in the selected accounts.</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {categoryOptions.map((category) => (
              <label key={category} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:text-slate-200">
                <input type="checkbox" checked={categories.includes(category)} onChange={() => toggleValue(category, categories, setCategories)} className="h-4 w-4 accent-sky-600" />
                {category}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <FormField label="Monthly amount" htmlFor="budget-amount">
        <TextInput id="budget-amount" type="number" min="0.01" step="0.01" required value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="5000.00" />
      </FormField>
      {error && <ErrorAlert message={error} />}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} disabled={saving} className="rounded-md px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-60 dark:text-slate-300 dark:hover:bg-slate-800">Cancel</button>
        <PrimaryButton type="submit" disabled={saving}>{saving ? 'Saving…' : initial ? 'Update budget' : 'Add budget'}</PrimaryButton>
      </div>
    </form>
  )
}
