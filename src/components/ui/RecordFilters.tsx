import { FormField, SelectInput, TextInput } from './FormField'
import { SecondaryButton } from './PageHeader'

export interface RecordFilterState {
  search: string
  group: string
  extra: string
  start: string
  end: string
}

export const emptyRecordFilters: RecordFilterState = {
  search: '',
  group: '',
  extra: '',
  start: '',
  end: '',
}

export function hasActiveFilters(f: RecordFilterState): boolean {
  return Object.values(f).some((v) => v !== '')
}

interface SelectConfig {
  label: string
  allLabel: string
  options: { value: string; label: string }[]
}

interface RecordFiltersProps {
  idPrefix: string
  value: RecordFilterState
  onChange: (next: RecordFilterState) => void
  searchPlaceholder: string
  group: SelectConfig
  extra?: SelectConfig
}

export function RecordFilters({
  idPrefix,
  value,
  onChange,
  searchPlaceholder,
  group,
  extra,
}: RecordFiltersProps) {
  function set(patch: Partial<RecordFilterState>) {
    onChange({ ...value, ...patch })
  }

  return (
    <div className="mb-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <FormField label="Search" htmlFor={`${idPrefix}-search`}>
          <TextInput
            id={`${idPrefix}-search`}
            type="search"
            value={value.search}
            placeholder={searchPlaceholder}
            onChange={(e) => set({ search: e.target.value })}
          />
        </FormField>
        <FormField label={group.label} htmlFor={`${idPrefix}-group`}>
          <SelectInput
            id={`${idPrefix}-group`}
            value={value.group}
            onChange={(e) => set({ group: e.target.value })}
          >
            <option value="">{group.allLabel}</option>
            {group.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </SelectInput>
        </FormField>
        {extra && (
          <FormField label={extra.label} htmlFor={`${idPrefix}-extra`}>
            <SelectInput
              id={`${idPrefix}-extra`}
              value={value.extra}
              onChange={(e) => set({ extra: e.target.value })}
            >
              <option value="">{extra.allLabel}</option>
              {extra.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </SelectInput>
          </FormField>
        )}
        <FormField label="From" htmlFor={`${idPrefix}-start`}>
          <TextInput
            id={`${idPrefix}-start`}
            type="date"
            value={value.start}
            max={value.end || undefined}
            onChange={(e) => set({ start: e.target.value })}
          />
        </FormField>
        <FormField label="To" htmlFor={`${idPrefix}-end`}>
          <TextInput
            id={`${idPrefix}-end`}
            type="date"
            value={value.end}
            min={value.start || undefined}
            onChange={(e) => set({ end: e.target.value })}
          />
        </FormField>
      </div>
      {hasActiveFilters(value) && (
        <div className="mt-3">
          <SecondaryButton onClick={() => onChange(emptyRecordFilters)}>
            Clear filters
          </SecondaryButton>
        </div>
      )}
    </div>
  )
}
