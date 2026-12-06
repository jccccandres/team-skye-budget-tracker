import { ScanBarcode } from 'lucide-react'

export function BarcodeScanButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-slate-300/80 bg-gradient-to-b from-slate-900 to-slate-800 px-4 text-sm font-semibold text-white shadow-[0_8px_24px_rgba(15,23,42,0.18)] transition hover:-translate-y-0.5 hover:from-slate-800 hover:to-slate-700 active:translate-y-0 active:scale-[0.99] dark:border-slate-600 dark:from-slate-100 dark:to-slate-200 dark:text-slate-900 dark:hover:from-white dark:hover:to-slate-100"
    >
      <ScanBarcode className="h-4 w-4" />
      <span>Scan</span>
    </button>
  )
}
