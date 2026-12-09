import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDown, ArrowUp, Package, Plus, Trash2 } from 'lucide-react'
import { Button, Input, cx } from '../ui'
import { formatMoney, minorToInput } from '../../lib/money'
import type { Product } from '../../types'

export interface ItemRow {
  key: string
  description: string
  quantity: string
  rate: string
  hsn: string
}
export type ItemErrors = Record<string, Partial<Record<'description' | 'quantity' | 'rate' | 'hsn', string>>>

let seq = 0
export const newItem = (p: Partial<ItemRow> = {}): ItemRow => ({ key: `i${++seq}`, description: '', quantity: '1', rate: '', hsn: '', ...p })

/**
 * Line items. Desktop: a compact grid with column headers. Phone: each item is
 * a stacked block with full-width inputs — no sideways scrolling.
 */
export function LineItemsEditor({ items, onChange, amounts, currency, errors, products = [] }: {
  items: ItemRow[]
  onChange: (items: ItemRow[]) => void
  amounts: (number | null)[]
  currency: string
  errors: ItemErrors
  products?: Product[]
}) {
  const listRef = useRef<HTMLOListElement>(null)
  const update = (key: string, patch: Partial<ItemRow>) => onChange(items.map((i) => (i.key === key ? { ...i, ...patch } : i)))
  const remove = (key: string) => onChange(items.filter((i) => i.key !== key))
  const move = (idx: number, dir: -1 | 1) => {
    const next = [...items]
    ;[next[idx], next[idx + dir]] = [next[idx + dir], next[idx]]
    onChange(next)
  }
  const focusKey = useRef<string | null>(null)
  useEffect(() => {
    if (!focusKey.current) return
    document.getElementById(`${focusKey.current}-d`)?.focus()
    focusKey.current = null
  }, [items])
  const add = () => {
    const item = newItem()
    focusKey.current = item.key
    onChange([...items, item])
  }
  /** Fills the empty first row, or adds a new one. */
  const addProduct = (p: Product) => {
    const row = newItem({ description: p.description ? `${p.name} — ${p.description}` : p.name, rate: minorToInput(p.unit_price), hsn: p.hsn_sac })
    const blank = items.length === 1 && !items[0].description.trim() && !items[0].rate.trim()
    onChange(blank ? [row] : [...items, row])
  }
  const cols = '@2xl:grid-cols-[1fr_5.5rem_4.5rem_8rem_8rem_4.5rem]'

  return (
    <div className="@container">
      <div className={cx('hidden gap-3 border-b border-line pb-2 text-xs font-medium text-muted @2xl:grid', cols)} aria-hidden>
        <span>Description</span><span>HSN/SAC</span><span className="text-right">Qty</span><span className="text-right">Rate</span><span className="text-right">Amount</span><span />
      </div>
      <ol ref={listRef} className="divide-y divide-line" aria-label="Line items">
        {items.map((it, idx) => {
          const e = errors[it.key] ?? {}
          const n = idx + 1
          return (
            <li key={it.key} className={cx('grid grid-cols-2 gap-x-3 gap-y-2 py-3 @2xl:items-start', cols)}>
              <div className="col-span-2 @2xl:col-span-1">
                <label htmlFor={`${it.key}-d`} className="label mb-1 block @2xl:sr-only">Item {n} description</label>
                <textarea
                  id={`${it.key}-d`}
                  data-desc
                  rows={1}
                  value={it.description}
                  placeholder="What you did or delivered"
                  aria-invalid={!!e.description || undefined}
                  aria-describedby={e.description ? `${it.key}-de` : undefined}
                  onChange={(ev) => {
                    update(it.key, { description: ev.target.value })
                    ev.target.style.height = 'auto'
                    ev.target.style.height = `${ev.target.scrollHeight + 2}px`
                  }}
                  className="min-h-9.5 w-full resize-none rounded-md border border-line-strong bg-surface px-3 py-2 text-base leading-snug placeholder:text-muted/70 hover:border-ink-2/40 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/15 aria-[invalid=true]:border-danger"
                />
                {e.description && <p id={`${it.key}-de`} className="mt-1 text-xs text-danger">{e.description}</p>}
              </div>
              <div className="col-span-2 @2xl:col-span-1">
                <label htmlFor={`${it.key}-h`} className="label mb-1 block @2xl:sr-only">Item {n} HSN/SAC code</label>
                <Input id={`${it.key}-h`} inputMode="numeric" maxLength={12} placeholder="—" value={it.hsn} invalid={!!e.hsn} aria-describedby={e.hsn ? `${it.key}-he` : undefined} onChange={(ev) => update(it.key, { hsn: ev.target.value })} className="num" />
                {e.hsn && <p id={`${it.key}-he`} className="mt-1 text-xs text-danger">{e.hsn}</p>}
              </div>
              <div>
                <label htmlFor={`${it.key}-q`} className="label mb-1 block @2xl:sr-only">Item {n} quantity</label>
                <Input id={`${it.key}-q`} inputMode="decimal" value={it.quantity} invalid={!!e.quantity} aria-describedby={e.quantity ? `${it.key}-qe` : undefined} onChange={(ev) => update(it.key, { quantity: ev.target.value })} className="num text-right" />
                {e.quantity && <p id={`${it.key}-qe`} className="mt-1 text-xs text-danger">{e.quantity}</p>}
              </div>
              <div>
                <label htmlFor={`${it.key}-r`} className="label mb-1 block @2xl:sr-only">Item {n} rate</label>
                <Input id={`${it.key}-r`} inputMode="decimal" placeholder="0.00" value={it.rate} invalid={!!e.rate} aria-describedby={e.rate ? `${it.key}-re` : undefined} onChange={(ev) => update(it.key, { rate: ev.target.value })} className="num text-right" />
                {e.rate && <p id={`${it.key}-re`} className="mt-1 text-xs text-danger">{e.rate}</p>}
              </div>
              <div className="num flex h-9.5 items-center text-sm text-muted @2xl:justify-end @2xl:text-base @2xl:text-ink">
                <span className="@2xl:hidden">Amount&nbsp;</span>
                <output aria-label={`Item ${n} amount`} className={cx(amounts[idx] === null && 'text-muted')}>{amounts[idx] === null ? '—' : formatMoney(amounts[idx]!, currency, { cents: true })}</output>
              </div>
              <div className="flex h-9.5 items-center justify-end gap-0.5">
                <IconBtn label={`Move item ${n} up`} disabled={idx === 0} onClick={() => move(idx, -1)}><ArrowUp className="size-3.5" /></IconBtn>
                <IconBtn label={`Move item ${n} down`} disabled={idx === items.length - 1} onClick={() => move(idx, 1)}><ArrowDown className="size-3.5" /></IconBtn>
                <IconBtn label={`Remove item ${n}`} disabled={items.length === 1} onClick={() => remove(it.key)} danger><Trash2 className="size-3.5" /></IconBtn>
              </div>
            </li>
          )
        })}
      </ol>
      <div className="mt-1 -ml-2 flex flex-wrap items-center gap-1">
        <Button type="button" variant="ghost" size="sm" icon={<Plus className="size-4" />} onClick={add} disabled={items.length >= 200}>
          Add line item
        </Button>
        <CatalogPicker products={products} onPick={addProduct} disabled={items.length >= 200} />
      </div>
    </div>
  )
}

function IconBtn({ label, onClick, disabled, danger, children }: { label: string; onClick: () => void; disabled?: boolean; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={cx('rounded p-1.5 text-muted transition-colors hover:bg-sunken disabled:opacity-30 disabled:hover:bg-transparent', danger ? 'hover:text-danger' : 'hover:text-ink')}
    >
      {children}
    </button>
  )
}

/** "Add from catalog": saved products and services, one click to add. */
function CatalogPicker({ products, onPick, disabled }: { products: Product[]; onPick: (p: Product) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])
  return (
    <div ref={ref} className="relative">
      <Button type="button" variant="ghost" size="sm" icon={<Package className="size-4" />} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)} disabled={disabled}>
        Add from catalog
      </Button>
      {open && (
        <div role="menu" className="absolute left-0 z-20 mt-1 max-h-72 w-80 animate-rise overflow-auto rounded-md border border-line bg-surface p-1 shadow-[var(--shadow-pop)]">
          {products.length === 0 ? (
            <p className="px-3 py-3 text-sm text-muted">No saved products yet. Add them under <Link to="/products" className="link">Products &amp; services</Link>.</p>
          ) : (
            products.map((p) => (
              <button key={p.id} type="button" role="menuitem" onClick={() => { onPick(p); setOpen(false) }} className="flex w-full items-baseline justify-between gap-3 rounded px-2.5 py-2 text-left text-sm hover:bg-sunken focus:bg-sunken focus:outline-none">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{p.name}</span>
                  <span className="block truncate text-xs text-muted">{[p.hsn_sac && `HSN/SAC ${p.hsn_sac}`, p.unit && `per ${p.unit}`].filter(Boolean).join(' · ') || p.description}</span>
                </span>
                <span className="num shrink-0 text-ink-2">{formatMoney(p.unit_price, 'INR')}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}
