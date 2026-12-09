import { useMemo, useState } from 'react'
import { Check, FilePlus2, Star } from 'lucide-react'
import { useAuth, useProfile } from '../auth/AuthProvider'
import { profileService } from '../services'
import { Button, PageHeader, cx } from '../components/ui'
import { useToast } from '../components/ui/Toast'
import { InvoiceSheet, ScaledSheet } from '../components/invoices/InvoiceSheet'
import { fromParty } from '../components/invoices/document'
import { CATEGORIES, DOC_OPTION_LABELS, TEMPLATES, docOptions, getTemplate, type DocOptions, type TemplateCategory } from '../lib/templates'
import { calcInvoice } from '../lib/money'
import { addDays, todayIn } from '../lib/dates'
import { humanError } from '../lib/errors'
import { logoUrl } from '../lib/supabase'
import type { InvoiceDocumentData, Profile } from '../types'

type Filter = 'all' | 'new' | 'gst' | TemplateCategory

/** A realistic example invoice for previews: your business (or a demo one) billing a demo client. */
function exampleInvoice(profile: Profile, mine: boolean): InvoiceDocumentData {
  const items = [
    { description: 'Brand identity refresh\nLogo, colours and type system', quantity: 1, unit_price: 2500000, hsn_sac: '998391' },
    { description: 'Website design — 5 pages', quantity: 5, unit_price: 600000, hsn_sac: '998314' },
    { description: 'Social media templates', quantity: 1, unit_price: 500000, hsn_sac: '998391' },
  ]
  const c = calcInvoice({ items: items.map((i) => ({ quantityMilli: i.quantity * 1000, unitPrice: i.unit_price })), discountType: 'none', discountValue: 0, taxRateBp: 1800 })
  const today = todayIn(profile.timezone)
  const from = mine
    ? fromParty(profile)
    : {
        name: 'Ojas Mali', business_name: 'Ojas Studio', email: 'hello@ojasstudio.example', phone: '+91 90000 00000', address: 'Office 4, Prabhat Road',
        city: 'Pune', country: 'India', website: 'ojasstudio.example', tax_id: '27AAPFO1234K1Z5', logo_path: null, payment_instructions: '',
        state_code: '27', bank_account_name: 'Ojas Studio', bank_name: 'HDFC Bank', bank_account_number: '50200012345678', bank_ifsc: 'HDFC0001234', upi_id: 'ojasstudio@okhdfcbank',
      }
  return {
    invoice_number: `${profile.invoice_prefix}${String(profile.next_invoice_seq).padStart(4, '0')}`,
    issue_date: today, due_date: addDays(today, 14), currency: 'INR',
    discount_type: 'none', discount_value: 0, tax_label: 'GST', tax_rate_bp: 1800,
    subtotal: c.subtotal, discount_amount: 0, tax_amount: c.tax, total: c.total, amount_paid: 0, status: 'sent',
    payment_terms: profile.default_payment_terms || 'Payment due within 14 days of the invoice date.',
    notes: profile.default_notes || 'Thank you for your business.',
    from,
    to: { name: 'Acme Media Pvt. Ltd.', company_name: '', email: 'accounts@acme.example', address: 'DLF Cyber City, Phase 2', city: 'Gurugram', country: 'India', tax_id: '06AABCA1234E1ZD', state_code: '06' },
    items: items.map((i, idx) => ({ ...i, amount: c.lineAmounts[idx] })),
    place_of_supply: '06',
    doc_options: profile.doc_options,
  }
}

export function TemplatesPage() {
  const profile = useProfile()
  const { setProfile } = useAuth()
  const toast = useToast()
  const defaultId = getTemplate(profile.default_template_id).id
  const [filter, setFilter] = useState<Filter>('all')
  const [selected, setSelected] = useState(defaultId)
  const [mine, setMine] = useState(!!(profile.business_name || profile.full_name) && profile.full_name !== 'Guest')
  const [busy, setBusy] = useState(false)
  const opts = docOptions(profile.doc_options)

  const sample = useMemo(() => exampleInvoice(profile, mine), [profile, mine])
  const logo = mine ? logoUrl(profile.logo_path) : null
  const list = TEMPLATES.filter((t) => filter === 'all' || (filter === 'new' ? t.fresh : filter === 'gst' ? t.tags.includes('GST Ready') : t.category === filter))
  const tpl = getTemplate(selected)

  async function save(patch: Partial<Profile>, msg: string) {
    setBusy(true)
    try {
      setProfile(await profileService.update(profile.id, patch))
      toast(msg)
    } catch (e) {
      toast(humanError(e), 'error')
    } finally {
      setBusy(false)
    }
  }
  const setOption = (k: keyof DocOptions, v: boolean) => save({ doc_options: { ...opts, [k]: v } }, 'Layout updated on all invoices.')

  const chips: { id: Filter; label: string; n: number }[] = [
    { id: 'all', label: 'All templates', n: TEMPLATES.length },
    { id: 'new', label: 'New in PayFlow', n: TEMPLATES.filter((t) => t.fresh).length },
    { id: 'gst', label: 'GST Ready', n: TEMPLATES.filter((t) => t.tags.includes('GST Ready')).length },
    ...CATEGORIES.map((c) => ({ id: c as Filter, label: c, n: TEMPLATES.filter((t) => t.category === c).length })).filter((c) => c.n > 0),
  ]

  return (
    <>
      <PageHeader
        title="Templates"
        meta={`${TEMPLATES.length} invoice designs. A template changes only the look — never your amounts, tax or numbers.`}
        actions={<Button variant="primary" icon={<FilePlus2 className="size-4" />} to={`/invoices/new?template=${tpl.id}`}>New invoice with {tpl.name}</Button>}
      />

      <div className="mb-6 flex flex-wrap items-center gap-2" role="group" aria-label="Filter templates">
        {chips.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={filter === c.id}
            onClick={() => setFilter(c.id)}
            className={cx('pf-press rounded-full border-2 px-3 py-1 text-sm font-semibold transition-colors', filter === c.id ? 'border-ink bg-ink text-white' : 'border-line bg-surface hover:border-ink')}
          >
            {c.label} <span className={cx('font-mono text-xs', filter === c.id ? 'text-lime' : 'text-muted')}>{c.n}</span>
          </button>
        ))}
        <label className="ml-auto flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" className="size-4 accent-[var(--color-accent)]" checked={mine} onChange={(e) => setMine(e.target.checked)} />
          Preview with my business
        </label>
      </div>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_400px]">
        <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-2 2xl:grid-cols-3" aria-label="Templates">
          {list.map((t) => {
            const on = t.id === selected
            return (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => setSelected(t.id)}
                  aria-pressed={on}
                  className={cx('pf-press group block w-full rounded-[14px] border-2 bg-surface p-2.5 text-left transition-[border-color,transform] duration-300 hover:-translate-y-0.5', on ? 'border-ink shadow-[4px_4px_0_var(--color-ink)]' : 'border-line hover:border-ink')}
                >
                  <div className="pointer-events-none overflow-hidden rounded-md border border-line" aria-hidden>
                    <ScaledSheet><InvoiceSheet data={sample} logoUrl={logo} templateId={t.id} /></ScaledSheet>
                  </div>
                  <div className="mt-3 flex items-start justify-between gap-2 px-1">
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-md font-extrabold tracking-[-0.01em]">
                        {t.name}
                        {t.id === defaultId && <Star className="size-4 fill-lime text-ink" aria-label="Your default" />}
                      </p>
                      <p className="mt-1 flex flex-wrap gap-1">
                        {t.fresh && <span className="rounded-full bg-lime px-2 py-0.5 text-2xs font-bold text-ink">New</span>}
                        {t.tags.slice(0, 3).map((g) => <span key={g} className="rounded-full bg-sunken px-2 py-0.5 text-2xs font-semibold text-ink-2">{g}</span>)}
                      </p>
                    </div>
                    <span aria-hidden className="mt-1 flex h-5 w-10 shrink-0 overflow-hidden rounded-full border border-ink/15">
                      <span className="flex-1" style={{ background: t.accent }} />
                      <span className="flex-1" style={{ background: t.accent2 ?? t.soft }} />
                    </span>
                  </div>
                </button>
              </li>
            )
          })}
        </ul>

        <aside className="xl:sticky xl:top-10 xl:self-start" aria-label={`${tpl.name} details`}>
          <div className="pf-sheet rounded-[14px] p-4">
            <ScaledSheet className="overflow-hidden rounded-md border border-line"><InvoiceSheet data={sample} logoUrl={logo} templateId={tpl.id} /></ScaledSheet>
            <h2 className="mt-4 text-lg font-extrabold tracking-[-0.02em]">{tpl.name}</h2>
            <p className="mt-1 text-sm text-ink-2">{tpl.description}</p>
            <dl className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
              <div className="flex items-center gap-2">
                <dt className="text-muted">Colours</dt>
                <dd className="flex gap-1">
                  {[tpl.accent, tpl.accent2, tpl.soft, tpl.ink].filter(Boolean).map((c) => <span key={c} title={c} className="size-5 rounded-full border border-ink/15" style={{ background: c }} />)}
                </dd>
              </div>
              <div className="flex items-center gap-2"><dt className="text-muted">Type</dt><dd className="font-semibold">{tpl.font === 'serif' ? 'Newsreader serif' : tpl.font === 'mono' ? 'Plex Mono' : 'Plex Sans'}</dd></div>
            </dl>
            <div className="mt-4 flex flex-col gap-2">
              {tpl.id === defaultId ? (
                <p className="flex h-10 items-center justify-center gap-2 rounded-full bg-lime text-sm font-bold text-ink"><Check className="size-4" /> Your default template</p>
              ) : (
                <Button variant="primary" loading={busy} onClick={() => save({ default_template_id: tpl.id }, `${tpl.name} is now your default.`)}>Use for all new invoices</Button>
              )}
              <Button to={`/invoices/new?template=${tpl.id}`} icon={<FilePlus2 className="size-4" />}>New invoice with this</Button>
            </div>
          </div>

          <section className="mt-6" aria-labelledby="layout-h">
            <h2 id="layout-h" className="border-b-2 border-ink pb-2 text-md font-extrabold">Layout options</h2>
            <p className="mt-2 text-xs text-muted">What every invoice prints, in any template.</p>
            <ul className="mt-2 divide-y divide-line">
              {DOC_OPTION_LABELS.map((o) => (
                <li key={o.key}>
                  <label className="flex cursor-pointer items-center justify-between gap-3 py-2.5">
                    <span>
                      <span className="block text-sm font-semibold">{o.label}</span>
                      <span className="block text-xs text-muted">{o.hint}</span>
                    </span>
                    <Toggle checked={opts[o.key]} disabled={busy} onChange={(v) => setOption(o.key, v)} />
                  </label>
                </li>
              ))}
              <li>
                <label className="flex cursor-pointer items-center justify-between gap-3 py-2.5">
                  <span>
                    <span className="block text-sm font-semibold">HSN/SAC tax summary</span>
                    <span className="block text-xs text-muted">{opts.hsnSummary === null ? `Following the template (${tpl.hsnSummary ? 'on' : 'off'} for ${tpl.name}).` : 'Tax per HSN/SAC code under the totals.'}</span>
                  </span>
                  <Toggle checked={opts.hsnSummary ?? !!tpl.hsnSummary} disabled={busy} onChange={(v) => setOption('hsnSummary', v)} />
                </label>
              </li>
            </ul>
          </section>
        </aside>
      </div>
    </>
  )
}

function Toggle({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <span className="relative inline-flex shrink-0">
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span aria-hidden className={cx('h-6 w-11 rounded-full border-2 border-ink transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-accent', checked ? 'bg-accent' : 'bg-sunken')} />
      <span aria-hidden className={cx('absolute top-1 size-4 rounded-full border-2 border-ink bg-white transition-transform duration-300 ease-[var(--ease-spring)]', checked ? 'translate-x-6' : 'translate-x-1')} />
    </span>
  )
}
