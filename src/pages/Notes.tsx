import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Ban, Download, FileMinus2, Plus } from 'lucide-react'
import { useProfile } from '../auth/AuthProvider'
import { clientService, invoiceService, noteService, productService } from '../services'
import { useLoad, invalidate } from '../hooks/useLoad'
import { Button, EmptyState, ErrorNotice, Field, Input, PageHeader, Segmented, Select, Skeleton, TableSkeleton, Textarea } from '../components/ui'
import { useToast } from '../components/ui/Toast'
import { InvoiceDocument } from '../components/invoices/InvoiceDocument'
import { LineItemsEditor, newItem, type ItemErrors, type ItemRow } from '../components/invoices/LineItemsEditor'
import { downloadDocPdf, noteDoc } from '../components/invoices/otherDocs'
import { FilterTabs, Pill, td, th } from '../components/docs/shared'
import { calcInvoice, formatMoney, formatRate, parseMoney, parseQuantity, MAX_UNIT_PRICE } from '../lib/money'
import { formatDate, todayIn } from '../lib/dates'
import { OPEN_STATUSES } from '../lib/status'
import { humanError } from '../lib/errors'
import { logoUrl } from '../lib/supabase'
import type { NoteKind } from '../types'

const KIND = {
  credit: { one: 'Credit note', help: 'Reduces what the client owes on an issued invoice: returns, discounts, overbilling.' },
  debit: { one: 'Debit note', help: 'Adds to what the client owes on an issued invoice: extra work, undercharging.' },
}

export function NotesPage() {
  const [params, setParams] = useSearchParams()
  const kind: NoteKind = params.get('kind') === 'debit' ? 'debit' : 'credit'
  const { data, error, reload } = useLoad(() => noteService.list())
  const notes = data ?? []
  const rows = notes.filter((n) => n.kind === kind)

  return (
    <>
      <PageHeader
        title="Credit & debit notes"
        meta={KIND[kind].help}
        actions={<Button variant="primary" to={`/notes/new?kind=${kind}`} icon={<Plus className="size-4" />}>New {KIND[kind].one.toLowerCase()}</Button>}
      />
      <FilterTabs
        id="notes"
        value={kind}
        onChange={(k) => setParams(k === 'credit' ? {} : { kind: k }, { replace: true })}
        tabs={[
          { value: 'credit', label: 'Credit notes', count: data ? notes.filter((n) => n.kind === 'credit').length : undefined },
          { value: 'debit', label: 'Debit notes', count: data ? notes.filter((n) => n.kind === 'debit').length : undefined },
        ]}
      />
      {error && !data ? (
        <ErrorNotice message={error} onRetry={reload} />
      ) : !data ? (
        <TableSkeleton />
      ) : rows.length === 0 ? (
        <EmptyState icon={<FileMinus2 className="size-6" />} title={`No ${KIND[kind].one.toLowerCase()}s yet`} body="Notes are issued against an invoice you have already sent. The invoice’s balance updates straight away." actions={<Button variant="primary" to={`/notes/new?kind=${kind}`}>Choose an invoice</Button>} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-sm">
            <caption className="sr-only">{KIND[kind].one}s</caption>
            <thead>
              <tr className="border-b-2 border-ink text-left">
                <th scope="col" className={th}>Number</th>
                <th scope="col" className={th}>Date</th>
                <th scope="col" className={th}>Client</th>
                <th scope="col" className={th}>Against</th>
                <th scope="col" className={th}>Reason</th>
                <th scope="col" className="py-2 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((n) => (
                <tr key={n.id} className="border-b border-line hover:bg-sunken/60">
                  <td className={td}><Link to={`/notes/${n.id}`} className="font-mono font-medium hover:underline">{n.note_number}</Link>{n.cancelled_at && <Pill tone="muted" strike className="ml-2">Cancelled</Pill>}</td>
                  <td className={`${td} text-ink-2`}>{formatDate(n.issue_date)}</td>
                  <td className={td}>{n.client_name}</td>
                  <td className={td}><Link to={`/invoices/${n.invoice_id}`} className="font-mono text-ink-2 hover:underline">{n.invoice_number}</Link></td>
                  <td className={`${td} max-w-64 truncate text-ink-2`}>{n.reason}</td>
                  <td className={`num py-3 text-right font-medium ${n.cancelled_at ? 'text-muted line-through' : ''}`}>{n.kind === 'credit' ? '−' : '+'}{formatMoney(n.total, n.currency, { cents: true })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

export function NoteEditorPage() {
  const [params] = useSearchParams()
  const profile = useProfile()
  const navigate = useNavigate()
  const toast = useToast()
  const today = todayIn(profile.timezone)
  const invoices = useLoad(() => invoiceService.list())
  const products = useLoad(() => productService.list())

  const [kind, setKind] = useState<NoteKind>(params.get('kind') === 'debit' ? 'debit' : 'credit')
  const [invoiceId, setInvoiceId] = useState(params.get('invoice') ?? '')
  const [date, setDate] = useState(today)
  const [reason, setReason] = useState('')
  const [items, setItems] = useState<ItemRow[]>([newItem({ quantity: '1' })])
  const [submitted, setSubmitted] = useState(false)
  const [saving, setSaving] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)

  // credit notes only make sense on invoices with money still owed; debit notes on any issued invoice
  const eligible = (invoices.data ?? []).filter((i) => (kind === 'credit' ? OPEN_STATUSES.includes(i.status) : i.status !== 'draft' && i.status !== 'cancelled'))
  const inv = (invoices.data ?? []).find((i) => i.id === invoiceId)

  const parsed = useMemo(() => {
    const errs: ItemErrors = {}
    const lines = items.map((it) => {
      const q = parseQuantity(it.quantity)
      const r = parseMoney(it.rate)
      const e: ItemErrors[string] = {}
      if (!it.description.trim()) e.description = 'Describe this line.'
      if (q === null) e.quantity = 'Use a number above 0.'
      if (r === null) e.rate = 'Enter an amount.'
      else if (r > MAX_UNIT_PRICE) e.rate = 'That amount is too large.'
      if (it.hsn.trim() && !/^\d{4,8}$/.test(it.hsn.trim())) e.hsn = 'HSN/SAC codes are 4–8 digits.'
      if (Object.keys(e).length) errs[it.key] = e
      return { q, r, description: it.description.trim(), hsn: it.hsn.trim() }
    })
    const calc = calcInvoice({ items: lines.map((l) => ({ quantityMilli: l.q ?? 0, unitPrice: l.r ?? 0 })), discountType: 'none', discountValue: 0, taxRateBp: inv?.tax_rate_bp ?? 0 })
    const errors = {
      invoice: invoiceId ? null : 'Choose the invoice this note is for.',
      date: !date ? 'Pick a date.' : inv && date < inv.issue_date ? 'The note can’t be dated before its invoice.' : null,
      reason: reason.trim() ? null : 'Say why, e.g. “2 units returned”.',
      over: kind === 'credit' && inv && calc.total > inv.balance_due ? `A credit note can’t be more than the ${formatMoney(inv.balance_due, inv.currency, { cents: true })} still due.` : null,
    }
    return { lines, errs, calc, errors, valid: !Object.values(errors).some(Boolean) && !Object.keys(errs).length && calc.total > 0 }
  }, [items, inv, invoiceId, date, reason, kind])

  async function save() {
    setSubmitted(true)
    setServerError(null)
    if (!parsed.valid) return
    setSaving(true)
    try {
      const id = await noteService.create({
        kind, invoice_id: invoiceId, issue_date: date, reason,
        items: parsed.lines.map((l) => ({ description: l.description, quantity: l.q! / 1000, unit_price: l.r!, hsn_sac: l.hsn })),
      })
      invalidate()
      toast(`${KIND[kind].one} issued. ${inv?.invoice_number}’s balance is updated.`)
      navigate(`/notes/${id}`, { replace: true })
    } catch (e) {
      setServerError(humanError(e))
    } finally {
      setSaving(false)
    }
  }

  if (invoices.error) return <ErrorNotice message={invoices.error} />
  if (!invoices.data) return <Skeleton className="h-96" />
  const show = (e: string | null) => (submitted ? e : null)
  const cur = inv?.currency ?? profile.default_currency
  const m = (v: number) => formatMoney(v, cur, { cents: true })

  return (
    <>
      <PageHeader eyebrow={<Link to="/notes" className="hover:text-ink">Credit & debit notes</Link>} title={`New ${KIND[kind].one.toLowerCase()}`} meta={KIND[kind].help} />
      <form noValidate onSubmit={(e) => { e.preventDefault(); save() }} className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-6">
          {serverError && <ErrorNotice message={serverError} />}
          <Segmented label="Note type" value={kind} onChange={(k) => { setKind(k); setInvoiceId('') }} options={[{ value: 'credit', label: 'Credit note' }, { value: 'debit', label: 'Debit note' }]} />
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_11rem]">
            <Field label="Against invoice" error={show(parsed.errors.invoice)} hint={eligible.length === 0 ? (kind === 'credit' ? 'No invoices with a balance due. Credit notes need money still owed.' : 'Send an invoice first.') : inv ? `${inv.client_name} · total ${formatMoney(inv.total, inv.currency, { cents: true })} · ${formatMoney(inv.balance_due, inv.currency, { cents: true })} due · ${inv.tax_label} ${formatRate(inv.tax_rate_bp)}` : undefined}>
              {({ id, describedBy, invalid }) => (
                <Select id={id} aria-describedby={describedBy} invalid={invalid} value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)}>
                  <option value="">Choose an invoice…</option>
                  {eligible.map((i) => <option key={i.id} value={i.id}>{i.invoice_number} — {i.client_name} ({formatMoney(i.balance_due, i.currency)} due)</option>)}
                </Select>
              )}
            </Field>
            <Field label="Note date" error={show(parsed.errors.date)}>
              {({ id, invalid }) => <Input id={id} type="date" invalid={invalid} value={date} min={inv?.issue_date} onChange={(e) => setDate(e.target.value)} />}
            </Field>
          </div>
          <Field label="Reason" error={show(parsed.errors.reason)}>
            {({ id, invalid }) => <Textarea id={id} invalid={invalid} rows={2} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder={kind === 'credit' ? 'e.g. 2 units returned, or agreed discount' : 'e.g. Extra revision round, billed at the agreed rate'} />}
          </Field>
          <div>
            <p className="label mb-2">Lines</p>
            <LineItemsEditor items={items} onChange={setItems} amounts={parsed.lines.map((l, i) => (l.q === null || l.r === null ? null : parsed.calc.lineAmounts[i]))} currency={cur} errors={submitted ? parsed.errs : {}} products={products.data ?? []} />
            {inv && <p className="mt-2 text-xs text-muted">Tax uses the invoice’s own rate ({inv.tax_label} {formatRate(inv.tax_rate_bp)}), so the note matches the original.</p>}
          </div>
        </div>
        <aside className="lg:sticky lg:top-10 lg:self-start">
          <div className="pf-sheet rounded-[14px] p-5">
            <p className="eyebrow mb-4">{KIND[kind].one}</p>
            <dl className="num space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-ink-2">Subtotal</dt><dd>{m(parsed.calc.subtotal)}</dd></div>
              <div className="flex justify-between"><dt className="text-ink-2">{inv?.tax_label || 'Tax'} ({formatRate(inv?.tax_rate_bp ?? 0)})</dt><dd>{m(parsed.calc.tax)}</dd></div>
              <div className="flex justify-between border-t border-line pt-3 text-md font-semibold"><dt>Total</dt><dd>{m(parsed.calc.total)}</dd></div>
              {inv && <div className="flex justify-between text-muted"><dt>New balance due</dt><dd>{m(inv.balance_due + (kind === 'credit' ? -1 : 1) * parsed.calc.total)}</dd></div>}
            </dl>
            {show(parsed.errors.over) && <p role="alert" className="mt-3 text-sm text-danger">{parsed.errors.over}</p>}
            <Button variant="primary" type="submit" className="mt-6 w-full" loading={saving}>Issue {KIND[kind].one.toLowerCase()}</Button>
          </div>
        </aside>
      </form>
    </>
  )
}

export function NoteDetailPage() {
  const { id = '' } = useParams()
  const profile = useProfile()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const { data, error, reload } = useLoad(async () => {
    const note = await noteService.get(id)
    const inv = await invoiceService.get(note.invoice_id)
    return { note, inv, client: await clientService.get(note.client_id) }
  }, [id])

  if (error && !data) return <ErrorNotice message={error} onRetry={reload} />
  if (!data) return <div className="space-y-6"><Skeleton className="h-9 w-64" /><Skeleton className="h-[560px]" /></div>
  const { note: n, inv, client } = data
  const doc = noteDoc(n, inv, profile, client)
  const logo = logoUrl(profile.logo_path)

  async function cancel() {
    if (!window.confirm(`Cancel ${n.note_number}? ${inv.invoice_number}’s balance goes back to what it was. The note stays listed, marked cancelled.`)) return
    try {
      await noteService.cancel(n.id)
      invalidate()
      toast('Note cancelled.')
    } catch (e) {
      toast(humanError(e), 'error')
    }
  }

  return (
    <>
      <PageHeader
        eyebrow={<Link to={`/notes${n.kind === 'debit' ? '?kind=debit' : ''}`} className="hover:text-ink">{KIND[n.kind].one}s</Link>}
        title={<span className="flex flex-wrap items-center gap-x-4"><span className="font-mono text-[0.8em] tracking-tight">{n.note_number}</span>{n.cancelled_at ? <Pill tone="muted" strike>Cancelled</Pill> : <Pill tone={n.kind === 'credit' ? 'success' : 'warning'}>Issued</Pill>}</span>}
        meta={<>{n.kind === 'credit' ? '−' : '+'}{formatMoney(n.total, n.currency, { cents: true })} on <Link to={`/invoices/${inv.id}`} className="link">{inv.invoice_number}</Link> for {client.name}</>}
        actions={
          <>
            <Button variant="primary" icon={<Download className="size-4" />} loading={busy} onClick={async () => { setBusy(true); try { await downloadDocPdf(doc, logo, `${n.note_number}.pdf`) } catch { toast('The PDF couldn’t be generated.', 'error') } finally { setBusy(false) } }}>Download PDF</Button>
            {!n.cancelled_at && <Button icon={<Ban className="size-4" />} onClick={cancel}>Cancel note</Button>}
          </>
        }
      />
      <div className="max-w-4xl"><InvoiceDocument data={doc} logoUrl={logo} /></div>
    </>
  )
}
