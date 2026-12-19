import { useState } from "react";
import { FormField, SelectInput, TextInput } from "./FormField";
import { SecondaryButton } from "./PageHeader";

export interface RecordFilterState {
  search: string;
  group: string;
  extra: string;
  start: string;
  end: string;
}

export const emptyRecordFilters: RecordFilterState = {
  search: "",
  group: "",
  extra: "",
  start: "",
  end: "",
};

export function hasActiveFilters(f: RecordFilterState): boolean {
  return Object.values(f).some((v) => v !== "");
}

interface SelectConfig {
  label: string;
  allLabel: string;
  options: { value: string; label: string }[];
}

interface RecordFiltersProps {
  idPrefix: string;
  value: RecordFilterState;
  onChange: (next: RecordFilterState) => void;
  searchPlaceholder: string;
  group: SelectConfig;
  extra?: SelectConfig;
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
    onChange({ ...value, ...patch });
  }

  const [open, setOpen] = useState(false);
  const activeCount = [value.group, value.extra, value.start, value.end].filter(
    Boolean,
  ).length;
  const compact = "mt-0.5 !py-1.5";

  return (
    <div className="mb-4 rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <div className="flex items-center gap-2">
        <TextInput
          id={`${idPrefix}-search`}
          type="search"
          aria-label="Search"
          value={value.search}
          placeholder={searchPlaceholder}
          className="!mt-0 !py-1.5"
          onChange={(e) => set({ search: e.target.value })}
        />
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="shrink-0 rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          Filters{activeCount > 0 ? ` (${activeCount})` : ""}
        </button>
      </div>
      {open && (
        <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
          <FormField label={group.label} htmlFor={`${idPrefix}-group`}>
            <SelectInput
              id={`${idPrefix}-group`}
              className={compact}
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
                className={compact}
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
              className={compact}
              value={value.start}
              max={value.end || undefined}
              onChange={(e) => set({ start: e.target.value })}
            />
          </FormField>
          <FormField label="To" htmlFor={`${idPrefix}-end`}>
            <TextInput
              id={`${idPrefix}-end`}
              type="date"
              className={compact}
              value={value.end}
              min={value.start || undefined}
              onChange={(e) => set({ end: e.target.value })}
            />
          </FormField>
          {hasActiveFilters(value) && (
            <div className="col-span-2 lg:col-span-4">
              <SecondaryButton onClick={() => onChange(emptyRecordFilters)}>
                Clear filters
              </SecondaryButton>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
