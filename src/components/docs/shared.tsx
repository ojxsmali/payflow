import { motion } from 'motion/react'
import { cx } from '../ui'

type Tone = 'muted' | 'accent' | 'success' | 'warning' | 'danger'
const TONE: Record<Tone, string> = {
  muted: 'bg-sunken text-muted',
  accent: 'bg-accent-soft text-accent',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
}

/** A status pill for quotations, notes and receipts (invoices keep StatusBadge). */
export function Pill({ tone, children, strike, className }: { tone: Tone; children: React.ReactNode; strike?: boolean; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold', TONE[tone], className)}>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      <span className={strike ? 'line-through decoration-muted/50' : undefined}>{children}</span>
    </span>
  )
}

/** The lime pill tabs used on the invoice list, for any filter. */
export function FilterTabs<T extends string>({ id, value, onChange, tabs }: { id: string; value: T; onChange: (v: T) => void; tabs: { value: T; label: string; count?: number }[] }) {
  return (
    <div role="tablist" className="-mx-4 mb-5 flex gap-1 overflow-x-auto overflow-y-hidden px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:px-1">
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={cx('pf-press relative isolate flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition-colors', value === t.value ? 'text-ink' : 'text-muted hover:bg-sunken hover:text-ink')}
        >
          {value === t.value && <motion.span layoutId={`pf-tab-${id}`} transition={{ type: 'spring', stiffness: 500, damping: 36 }} aria-hidden className="absolute inset-0 -z-10 rounded-full bg-lime ring-2 ring-ink" />}
          {t.label}
          {t.count !== undefined && <span className={cx('num rounded-full px-1.5 font-mono text-2xs', value === t.value ? 'bg-ink text-lime' : 'bg-sunken text-muted')}>{t.count}</span>}
        </button>
      ))}
    </div>
  )
}

export const th = 'py-2 pr-4 font-semibold'
export const td = 'py-3 pr-4'
