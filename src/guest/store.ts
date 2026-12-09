/**
 * Guest mode: the whole PayFlow backend, in the browser tab.
 *
 * Guests open the full app on either a realistic sample workspace or an empty one
 * ("Start from zero"), with no account and no network writes. Everything lives in
 * this page's memory only: a reload or closing the tab wipes it.
 *
 * The functions below mirror the database exactly (supabase/migrations):
 * status precedence, invoice numbering, server-side totals (calcInvoice's rules),
 * payment checks, voids, cancellations and the activity log. store.test.ts keeps
 * them honest.
 */
import { addDays, daysBetween, todayIn } from '../lib/dates'
import { calcInvoice, lineAmount } from '../lib/money'
import type {
  Client, ClientInput, Invoice, InvoiceDocumentData, InvoiceDraft, InvoiceEvent, InvoiceItem, InvoiceRow,
  InvoiceStatus, EventKind, Note, NoteDraft, NoteRow, Payment, PaymentMethod, Product, ProductInput, Profile,
  Quote, QuoteRow, QuoteStatus,
} from '../types'
import { fromParty, toParty } from '../components/invoices/document'


interface GuestDb {
  profile: Profile
  clients: Client[]
  invoices: Invoice[]
  items: InvoiceItem[]
  payments: Payment[]
  events: InvoiceEvent[]
  products: Product[]
  quotes: Quote[]
  quoteItems: (Omit<InvoiceItem, 'invoice_id'> & { quote_id: string })[]
  notes: Note[]
  seq: { quote: number; receipt: number; credit: number; debit: number }
  nextEventId: number
}

/* ───────────── in-memory plumbing ───────────── */

/** 'sample' = pre-filled example workspace; 'blank' = starts from zero. */
export type GuestKind = 'sample' | 'blank'

let memo: GuestDb | null = null
let kind: GuestKind | null = null

export function isGuest(): boolean {
  return kind !== null
}

export function guestKind(): GuestKind | null {
  return kind
}

function db(): GuestDb {
  return (memo ??= createWorkspace(kind !== 'blank'))
}

function persist() {
  /* memory only: nothing outlives this page */
}

/** Start (or resume) a guest session. Switching between sample and blank starts that workspace afresh. */
export function startGuest(next: GuestKind = 'sample'): Profile {
  if (kind !== next) memo = null
  kind = next
  return clone(db().profile)
}

/** Throw everything away. */
export function endGuest() {
  kind = null
  memo = null
}

/* ───────────── helpers ───────────── */

const fail = (message: string, code = '22023') => Object.assign(new Error(message), { code })
const uuid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `g-${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`
function token48() {
  const b = new Uint8Array(24)
  crypto.getRandomValues(b)
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
}
const nowIso = () => new Date().toISOString()
const today = (d: GuestDb) => todayIn(d.profile.timezone)
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T

function log(d: GuestDb, invoiceId: string, kind: EventKind, detail: Record<string, unknown> = {}, at = nowIso()) {
  d.events.push({ id: d.nextEventId++, invoice_id: invoiceId, kind, detail, created_at: at })
}

/** pf_recompute_invoice */
function recompute(d: GuestDb, inv: Invoice) {
  const items = d.items.filter((i) => i.invoice_id === inv.id)
  const sub = items.reduce((a, i) => a + i.amount, 0)
  const disc = inv.discount_type === 'percent' ? Math.round((sub * inv.discount_value) / 10000) : inv.discount_type === 'fixed' ? Math.min(inv.discount_value, sub) : 0
  const tax = Math.round(((sub - disc) * inv.tax_rate_bp) / 10000)
  const live = d.payments.filter((p) => p.invoice_id === inv.id && !p.voided_at)
  const paid = live.reduce((a, p) => a + p.amount, 0)
  inv.subtotal = sub
  inv.discount_amount = disc
  inv.tax_amount = tax
  inv.total = sub - disc + tax
  inv.amount_paid = paid
  inv.adjustment = noteAdjustment(d, inv.id)
  const cleared = live.map((p) => p.paid_on).sort().at(-1)
  inv.paid_at = paid >= inv.total + inv.adjustment && paid > 0 && cleared ? `${cleared}T00:00:00.000Z` : null
  inv.updated_at = nowIso()
}

/** Debit notes add to what the client owes; credit notes take it off. Cancelled notes don't count. */
function noteAdjustment(d: GuestDb, invoiceId: string) {
  return d.notes.filter((n) => n.invoice_id === invoiceId && !n.cancelled_at).reduce((a, n) => a + (n.kind === 'debit' ? n.total : -n.total), 0)
}

/** The invoice_overview view. Precedence: cancelled > draft > paid > overdue > partially_paid > viewed > sent */
export function deriveStatus(inv: Pick<Invoice, 'state' | 'amount_paid' | 'total' | 'due_date' | 'adjustment'>, todayIso: string): InvoiceStatus {
  if (inv.state === 'cancelled') return 'cancelled'
  if (inv.state === 'draft') return 'draft'
  if (inv.amount_paid >= inv.total + (inv.adjustment ?? 0)) return 'paid'
  if (inv.due_date < todayIso) return 'overdue'
  if (inv.amount_paid > 0) return 'partially_paid'
  if (inv.state === 'viewed') return 'viewed'
  return 'sent'
}

function row(d: GuestDb, inv: Invoice): InvoiceRow {
  const c = d.clients.find((x) => x.id === inv.client_id)
  const t = today(d)
  return {
    ...clone(inv),
    client_name: c?.name ?? '',
    client_company: c?.company_name ?? '',
    client_email: c?.email ?? '',
    balance_due: inv.total + (inv.adjustment ?? 0) - inv.amount_paid,
    status: deriveStatus(inv, t),
    days_until_due: daysBetween(t, inv.due_date),
  }
}

function nextNumber(d: GuestDb) {
  // never hand out a number that's already used (e.g. after the counter was set back)
  for (;;) {
    const n = d.profile.next_invoice_seq
    d.profile.next_invoice_seq = n + 1
    const num = d.profile.invoice_prefix + String(n).padStart(4, '0')
    if (!d.invoices.some((i) => i.invoice_number === num)) return num
  }
}

type SeqKind = keyof GuestDb['seq']
const PREFIX: Record<SeqKind, [keyof Profile, string]> = {
  quote: ['quote_prefix', 'QUO-'],
  receipt: ['receipt_prefix', 'RCT-'],
  credit: ['credit_note_prefix', 'CN-'],
  debit: ['debit_note_prefix', 'DN-'],
}
function nextDocNumber(d: GuestDb, k: SeqKind) {
  const [field, fallback] = PREFIX[k]
  const prefix = (d.profile[field] as string | undefined) || fallback
  const n = d.seq[k]++
  return prefix + String(n).padStart(4, '0')
}

function getInvoice(d: GuestDb, id: string) {
  const inv = d.invoices.find((i) => i.id === id)
  if (!inv) throw fail('Invoice not found', 'P0002')
  return inv
}

function setItems(d: GuestDb, invoiceId: string, items: { description: string; quantity: number; unit_price: number; hsn_sac?: string }[]) {
  d.items = d.items.filter((i) => i.invoice_id !== invoiceId)
  items.forEach((it, position) =>
    d.items.push({
      id: uuid(),
      invoice_id: invoiceId,
      position,
      description: it.description.trim(),
      quantity: Number(it.quantity),
      unit_price: it.unit_price,
      amount: lineAmount(Math.round(Number(it.quantity) * 1000), it.unit_price),
      hsn_sac: (it.hsn_sac ?? '').trim().slice(0, 12),
    }),
  )
}

const byIssueDesc = (a: Invoice, b: Invoice) => (a.issue_date === b.issue_date ? b.invoice_number.localeCompare(a.invoice_number) : b.issue_date.localeCompare(a.issue_date))

/* ───────────── the services ───────────── */

export const guestProfile = {
  async get(): Promise<Profile> {
    return clone(db().profile)
  },
  async update(_id: string, patch: Partial<Omit<Profile, 'id'>>): Promise<Profile> {
    const d = db()
    Object.assign(d.profile, patch)
    persist()
    return clone(d.profile)
  },
  /** Kept in the tab as a data URL; never uploaded. */
  async uploadLogo(_userId: string, png: Blob): Promise<string> {
    return await new Promise<string>((resolve, reject) => {
      const r = new FileReader()
      r.onload = () => resolve(String(r.result))
      r.onerror = () => reject(fail('The logo could not be read.'))
      r.readAsDataURL(png)
    })
  },
  async removeLogo() {},
}

export const guestClients = {
  async list(): Promise<Client[]> {
    return clone(db().clients).sort((a, b) => a.name.localeCompare(b.name))
  },
  async get(id: string): Promise<Client> {
    const c = db().clients.find((x) => x.id === id)
    if (!c) throw fail('Not found. It may have been removed.', 'P0002')
    return clone(c)
  },
  async create(input: ClientInput): Promise<Client> {
    const d = db()
    const c: Client = { ...input, id: uuid(), user_id: d.profile.id, is_sample: false, archived_at: null, created_at: nowIso(), updated_at: nowIso() }
    d.clients.push(c)
    persist()
    return clone(c)
  },
  async update(id: string, input: Partial<ClientInput>): Promise<Client> {
    const d = db()
    const c = d.clients.find((x) => x.id === id)
    if (!c) throw fail('Not found. It may have been removed.', 'P0002')
    Object.assign(c, input, { updated_at: nowIso() })
    persist()
    return clone(c)
  },
  async setArchived(id: string, archived: boolean) {
    const d = db()
    const c = d.clients.find((x) => x.id === id)
    if (c) c.archived_at = archived ? nowIso() : null
    persist()
  },
  async remove(id: string) {
    const d = db()
    if (d.invoices.some((i) => i.client_id === id)) throw fail('This is still used by an invoice, so it can’t be removed. Archive it instead.')
    d.clients = d.clients.filter((c) => c.id !== id)
    persist()
  },
}

export const guestInvoices = {
  async list(): Promise<InvoiceRow[]> {
    const d = db()
    return [...d.invoices].sort(byIssueDesc).map((i) => row(d, i))
  },
  async listForClient(clientId: string): Promise<InvoiceRow[]> {
    const d = db()
    return d.invoices.filter((i) => i.client_id === clientId).sort(byIssueDesc).map((i) => row(d, i))
  },
  async get(id: string): Promise<InvoiceRow> {
    const d = db()
    return row(d, getInvoice(d, id))
  },
  async items(id: string): Promise<InvoiceItem[]> {
    return clone(db().items.filter((i) => i.invoice_id === id).sort((a, b) => a.position - b.position))
  },
  async events(id: string): Promise<InvoiceEvent[]> {
    return clone(db().events.filter((e) => e.invoice_id === id).sort((a, b) => (a.created_at === b.created_at ? a.id - b.id : a.created_at.localeCompare(b.created_at))))
  },
  /** save_invoice */
  async save(p: InvoiceDraft): Promise<string> {
    const d = db()
    if (!d.clients.some((c) => c.id === p.client_id && !c.archived_at)) throw fail('Choose an active client for this invoice')
    if (!p.items.length) throw fail('Add at least one line item')
    if (p.items.length > 200) throw fail('An invoice can have at most 200 line items')
    const dval = p.discount_type === 'none' ? 0 : p.discount_value
    const fields = {
      client_id: p.client_id,
      issue_date: p.issue_date,
      due_date: p.due_date,
      currency: p.currency,
      discount_type: p.discount_type,
      discount_value: dval,
      tax_label: p.tax_label || 'Tax',
      tax_rate_bp: p.tax_rate_bp || 0,
      payment_terms: p.payment_terms ?? '',
      notes: p.notes ?? '',
      template_id: p.template_id ?? '',
      place_of_supply: p.place_of_supply ?? '',
    }
    let inv: Invoice
    if (!p.id) {
      inv = {
        ...fields,
        id: uuid(),
        user_id: d.profile.id,
        invoice_number: nextNumber(d),
        subtotal: 0,
        discount_amount: 0,
        tax_amount: 0,
        total: 0,
        amount_paid: 0,
        state: 'draft',
        sent_at: null,
        viewed_at: null,
        paid_at: null,
        cancelled_at: null,
        public_token: token48(),
        is_sample: false,
        created_at: nowIso(),
        updated_at: nowIso(),
      }
      d.invoices.push(inv)
      log(d, inv.id, 'created', { number: inv.invoice_number })
    } else {
      inv = getInvoice(d, p.id)
      if (inv.state === 'cancelled') throw fail('Cancelled invoices cannot be edited')
      if (inv.amount_paid > 0) throw fail('This invoice has payments recorded, so it can no longer be edited')
      if (d.notes.some((n) => n.invoice_id === inv.id && !n.cancelled_at)) throw fail('This invoice has credit or debit notes against it, so it can no longer be edited')
      Object.assign(inv, fields)
      if (inv.state !== 'draft') log(d, inv.id, 'edited')
    }
    setItems(d, inv.id, p.items)
    recompute(d, inv)
    if (inv.discount_type === 'fixed' && inv.discount_value > inv.subtotal) throw fail('The discount is larger than the subtotal')
    persist()
    return inv.id
  },
  async markSent(id: string, channel: 'email' | 'manual', to?: string) {
    const d = db()
    const inv = getInvoice(d, id)
    if (inv.state === 'cancelled') throw fail('Cancelled invoices cannot be sent')
    if (inv.total === 0) throw fail('This invoice totals zero. Add an amount before sending.')
    if (inv.state === 'draft') {
      inv.state = 'sent'
      inv.sent_at = nowIso()
      log(d, id, 'sent', { channel, to: to ?? null })
    } else log(d, id, 'resent', { channel, to: to ?? null })
    persist()
  },
  async cancel(id: string, reason: string) {
    const d = db()
    const inv = getInvoice(d, id)
    if (inv.state === 'cancelled') return
    if (inv.state === 'draft') throw fail('Drafts are deleted, not cancelled')
    if (inv.amount_paid > 0) throw fail('Void the recorded payments before cancelling this invoice')
    inv.state = 'cancelled'
    inv.cancelled_at = nowIso()
    log(d, id, 'cancelled', { reason: (reason ?? '').slice(0, 300) })
    persist()
  },
  async deleteDraft(id: string) {
    const d = db()
    const inv = getInvoice(d, id)
    if (inv.state !== 'draft') throw fail('Only drafts can be deleted. Cancel sent invoices instead.')
    d.invoices = d.invoices.filter((i) => i.id !== id)
    d.items = d.items.filter((i) => i.invoice_id !== id)
    d.events = d.events.filter((e) => e.invoice_id !== id)
    persist()
  },
  async duplicate(id: string): Promise<string> {
    const d = db()
    const src = getInvoice(d, id)
    const t = today(d)
    const copy: Invoice = {
      ...clone(src),
      id: uuid(),
      invoice_number: nextNumber(d),
      issue_date: t,
      due_date: addDays(t, daysBetween(src.issue_date, src.due_date)),
      state: 'draft',
      amount_paid: 0,
      sent_at: null,
      viewed_at: null,
      paid_at: null,
      cancelled_at: null,
      public_token: token48(),
      is_sample: false,
      created_at: nowIso(),
      updated_at: nowIso(),
    }
    d.invoices.push(copy)
    setItems(d, copy.id, d.items.filter((i) => i.invoice_id === id).sort((a, b) => a.position - b.position))
    recompute(d, copy)
    log(d, copy.id, 'created', { duplicated_from: src.invoice_number })
    persist()
    return copy.id
  },
  /** get_public_invoice — works for links opened in this same tab. */
  async getPublic(token: string): Promise<InvoiceDocumentData | null> {
    const d = db()
    if (!/^[0-9a-f]{48}$/.test(token)) return null
    const inv = d.invoices.find((i) => i.public_token === token)
    if (!inv || inv.state === 'draft') return null
    if (inv.state === 'sent') {
      inv.state = 'viewed'
      inv.viewed_at = nowIso()
      log(d, inv.id, 'viewed')
      persist()
    }
    const c = d.clients.find((x) => x.id === inv.client_id)!
    return {
      invoice_number: inv.invoice_number,
      issue_date: inv.issue_date,
      due_date: inv.due_date,
      currency: inv.currency,
      discount_type: inv.discount_type,
      discount_value: inv.discount_value,
      tax_label: inv.tax_label,
      tax_rate_bp: inv.tax_rate_bp,
      subtotal: inv.subtotal,
      discount_amount: inv.discount_amount,
      tax_amount: inv.tax_amount,
      total: inv.total,
      amount_paid: inv.amount_paid,
      status: deriveStatus(inv, today(d)),
      payment_terms: inv.payment_terms,
      notes: inv.notes,
      from: fromParty(d.profile),
      to: toParty(c),
      items: d.items.filter((i) => i.invoice_id === inv.id).sort((a, b) => a.position - b.position).map((i) => ({ description: i.description, quantity: i.quantity, unit_price: i.unit_price, amount: i.amount, hsn_sac: i.hsn_sac ?? '' })),
      template_id: inv.template_id || d.profile.default_template_id,
      place_of_supply: inv.place_of_supply ?? '',
      doc_options: d.profile.doc_options,
      adjustment: inv.adjustment ?? 0,
    }
  },
  /** Every invoice line, for reports (HSN summary). */
  async allItems(): Promise<InvoiceItem[]> {
    return clone(db().items)
  },
}

export const guestPayments = {
  async listForInvoice(invoiceId: string): Promise<Payment[]> {
    return clone(db().payments.filter((p) => p.invoice_id === invoiceId).sort((a, b) => (a.paid_on === b.paid_on ? a.created_at.localeCompare(b.created_at) : a.paid_on.localeCompare(b.paid_on))))
  },
  async listAll(): Promise<Payment[]> {
    return clone(db().payments).sort((a, b) => b.paid_on.localeCompare(a.paid_on))
  },
  /** record_payment */
  async record(input: { invoiceId: string; amount: number; paidOn: string; method: PaymentMethod; reference: string; notes: string }) {
    const d = db()
    const inv = getInvoice(d, input.invoiceId)
    if (inv.state === 'draft') throw fail('Send the invoice before recording a payment')
    if (inv.state === 'cancelled') throw fail('Cancelled invoices cannot take payments')
    const balance = inv.total + (inv.adjustment ?? 0) - inv.amount_paid
    if (!input.amount || input.amount <= 0) throw fail('Enter a payment amount above zero')
    if (input.amount > balance) throw fail('The payment is more than the balance due')
    if (!input.paidOn || input.paidOn > today(d)) throw fail('The payment date cannot be in the future')
    const pay: Payment = {
      id: uuid(),
      invoice_id: inv.id,
      amount: input.amount,
      paid_on: input.paidOn,
      method: input.method,
      reference: (input.reference ?? '').slice(0, 120),
      notes: (input.notes ?? '').slice(0, 500),
      voided_at: null,
      void_reason: null,
      created_at: nowIso(),
      receipt_number: nextDocNumber(d, 'receipt'),
    }
    d.payments.push(pay)
    recompute(d, inv)
    log(d, inv.id, 'payment_recorded', { payment_id: pay.id, amount: pay.amount, method: pay.method })
    if (input.amount === balance) log(d, inv.id, 'paid')
    persist()
    return pay.id
  },
  /** void_payment */
  async void(paymentId: string, reason: string) {
    const d = db()
    const pay = d.payments.find((p) => p.id === paymentId)
    if (!pay) throw fail('Payment not found', 'P0002')
    if (pay.voided_at) return
    if (!reason?.trim()) throw fail('Give a reason for voiding this payment')
    pay.voided_at = nowIso()
    pay.void_reason = reason.trim().slice(0, 300)
    recompute(d, getInvoice(d, pay.invoice_id))
    log(d, pay.invoice_id, 'payment_voided', { payment_id: pay.id, amount: pay.amount, reason: pay.void_reason })
    persist()
  },
}

/* ───────────── quotations ───────────── */

function quoteStatus(q: Quote, todayIso: string): QuoteStatus {
  if ((q.state === 'draft' || q.state === 'sent') && q.due_date < todayIso) return 'expired'
  return q.state
}
function quoteRow(d: GuestDb, q: Quote): QuoteRow {
  return { ...clone(q), client_name: d.clients.find((c) => c.id === q.client_id)?.name ?? '', status: quoteStatus(q, today(d)) }
}
function getQuote(d: GuestDb, id: string) {
  const q = d.quotes.find((x) => x.id === id)
  if (!q) throw fail('Quotation not found', 'P0002')
  return q
}
function setQuoteItems(d: GuestDb, quoteId: string, items: { description: string; quantity: number; unit_price: number; hsn_sac?: string }[]) {
  d.quoteItems = d.quoteItems.filter((i) => i.quote_id !== quoteId)
  items.forEach((it, position) =>
    d.quoteItems.push({
      id: uuid(), quote_id: quoteId, position, description: it.description.trim(), quantity: Number(it.quantity), unit_price: it.unit_price,
      amount: lineAmount(Math.round(Number(it.quantity) * 1000), it.unit_price), hsn_sac: (it.hsn_sac ?? '').trim().slice(0, 12),
    }),
  )
}
function recomputeQuote(d: GuestDb, q: Quote) {
  const items = d.quoteItems.filter((i) => i.quote_id === q.id)
  const c = calcInvoice({ items: items.map((i) => ({ quantityMilli: Math.round(i.quantity * 1000), unitPrice: i.unit_price })), discountType: q.discount_type, discountValue: q.discount_value, taxRateBp: q.tax_rate_bp })
  q.subtotal = c.subtotal
  q.discount_amount = c.discount
  q.tax_amount = c.tax
  q.total = c.total
  q.updated_at = nowIso()
}

export const guestQuotes = {
  async list(): Promise<QuoteRow[]> {
    const d = db()
    return [...d.quotes].sort((a, b) => (a.issue_date === b.issue_date ? b.quote_number.localeCompare(a.quote_number) : b.issue_date.localeCompare(a.issue_date))).map((q) => quoteRow(d, q))
  },
  async get(id: string): Promise<QuoteRow> {
    const d = db()
    return quoteRow(d, getQuote(d, id))
  },
  async items(id: string): Promise<InvoiceItem[]> {
    return clone(db().quoteItems.filter((i) => i.quote_id === id).sort((a, b) => a.position - b.position)).map(({ quote_id, ...i }) => ({ ...i, invoice_id: quote_id }))
  },
  async save(p: InvoiceDraft): Promise<string> {
    const d = db()
    if (!d.clients.some((c) => c.id === p.client_id && !c.archived_at)) throw fail('Choose an active client for this quotation')
    if (!p.items.length) throw fail('Add at least one line item')
    if (p.items.length > 200) throw fail('A quotation can have at most 200 line items')
    const fields = {
      client_id: p.client_id, issue_date: p.issue_date, due_date: p.due_date, currency: p.currency,
      discount_type: p.discount_type, discount_value: p.discount_type === 'none' ? 0 : p.discount_value,
      tax_label: p.tax_label || 'Tax', tax_rate_bp: p.tax_rate_bp || 0, payment_terms: p.payment_terms ?? '', notes: p.notes ?? '',
      template_id: p.template_id ?? '', place_of_supply: p.place_of_supply ?? '',
    }
    let q: Quote
    if (!p.id) {
      q = { ...fields, id: uuid(), quote_number: nextDocNumber(d, 'quote'), subtotal: 0, discount_amount: 0, tax_amount: 0, total: 0, state: 'draft', converted_invoice_id: null, is_sample: false, created_at: nowIso(), updated_at: nowIso() }
      d.quotes.push(q)
    } else {
      q = getQuote(d, p.id)
      if (q.state === 'converted') throw fail('This quotation is already an invoice, so it can no longer be edited')
      Object.assign(q, fields)
    }
    setQuoteItems(d, q.id, p.items)
    recomputeQuote(d, q)
    if (q.discount_type === 'fixed' && q.discount_value > q.subtotal) throw fail('The discount is larger than the subtotal')
    persist()
    return q.id
  },
  async setState(id: string, state: 'sent' | 'accepted' | 'declined') {
    const d = db()
    const q = getQuote(d, id)
    if (q.state === 'converted') throw fail('This quotation is already an invoice')
    q.state = state
    q.updated_at = nowIso()
    persist()
  },
  /** Copies the quotation into a new draft invoice and marks it converted. */
  async convert(id: string): Promise<string> {
    const d = db()
    const q = getQuote(d, id)
    if (q.state === 'converted' && q.converted_invoice_id) return q.converted_invoice_id
    if (q.state === 'declined') throw fail('A declined quotation can’t be turned into an invoice. Mark it accepted first.')
    const t = today(d)
    const items = d.quoteItems.filter((i) => i.quote_id === id).sort((a, b) => a.position - b.position)
    const invoiceId = await guestInvoices.save({
      client_id: q.client_id, issue_date: t, due_date: addDays(t, d.profile.default_due_days), currency: q.currency,
      discount_type: q.discount_type, discount_value: q.discount_value, tax_label: q.tax_label, tax_rate_bp: q.tax_rate_bp,
      payment_terms: d.profile.default_payment_terms || q.payment_terms, notes: q.notes, template_id: q.template_id, place_of_supply: q.place_of_supply,
      items: items.map((i) => ({ description: i.description, quantity: i.quantity, unit_price: i.unit_price, hsn_sac: i.hsn_sac })),
    })
    q.state = 'converted'
    q.converted_invoice_id = invoiceId
    const created = d.events.filter((e) => e.invoice_id === invoiceId).at(-1)
    if (created) created.detail = { from_quote: q.quote_number }
    persist()
    return invoiceId
  },
  async duplicate(id: string): Promise<string> {
    const d = db()
    const src = getQuote(d, id)
    const t = today(d)
    const copy: Quote = { ...clone(src), id: uuid(), quote_number: nextDocNumber(d, 'quote'), issue_date: t, due_date: addDays(t, Math.max(1, daysBetween(src.issue_date, src.due_date))), state: 'draft', converted_invoice_id: null, is_sample: false, created_at: nowIso(), updated_at: nowIso() }
    d.quotes.push(copy)
    setQuoteItems(d, copy.id, d.quoteItems.filter((i) => i.quote_id === id).sort((a, b) => a.position - b.position))
    recomputeQuote(d, copy)
    persist()
    return copy.id
  },
  async remove(id: string) {
    const d = db()
    const q = getQuote(d, id)
    if (q.state === 'converted') throw fail('This quotation became an invoice, so it’s kept for your records')
    d.quotes = d.quotes.filter((x) => x.id !== id)
    d.quoteItems = d.quoteItems.filter((i) => i.quote_id !== id)
    persist()
  },
}

/* ───────────── credit & debit notes ───────────── */

function noteRow(d: GuestDb, n: Note): NoteRow {
  return { ...clone(n), client_name: d.clients.find((c) => c.id === n.client_id)?.name ?? '', invoice_number: d.invoices.find((i) => i.id === n.invoice_id)?.invoice_number ?? '' }
}

export const guestNotes = {
  async list(): Promise<NoteRow[]> {
    const d = db()
    return [...d.notes].sort((a, b) => (a.issue_date === b.issue_date ? b.note_number.localeCompare(a.note_number) : b.issue_date.localeCompare(a.issue_date))).map((n) => noteRow(d, n))
  },
  async listForInvoice(invoiceId: string): Promise<NoteRow[]> {
    const d = db()
    return d.notes.filter((n) => n.invoice_id === invoiceId).map((n) => noteRow(d, n))
  },
  async get(id: string): Promise<NoteRow> {
    const d = db()
    const n = d.notes.find((x) => x.id === id)
    if (!n) throw fail('Note not found', 'P0002')
    return noteRow(d, n)
  },
  /** Issues a credit or debit note against an issued invoice. Tax uses the invoice's own rate. */
  async create(p: NoteDraft): Promise<string> {
    const d = db()
    const inv = getInvoice(d, p.invoice_id)
    if (inv.state === 'draft') throw fail('Send the invoice before issuing a note against it. Drafts can simply be edited.')
    if (inv.state === 'cancelled') throw fail('Cancelled invoices can’t take credit or debit notes')
    if (!p.items.length) throw fail('Add at least one line')
    if (!p.reason.trim()) throw fail('Give a reason for this note, e.g. “Returned goods” or “Extra hours”.')
    if (!p.issue_date || p.issue_date < inv.issue_date) throw fail('The note date can’t be before the invoice date')
    const items = p.items.map((it) => ({ description: it.description.trim(), quantity: Number(it.quantity), unit_price: it.unit_price, amount: lineAmount(Math.round(Number(it.quantity) * 1000), it.unit_price), hsn_sac: (it.hsn_sac ?? '').trim() }))
    if (items.some((i) => !i.description)) throw fail('Describe every line')
    const c = calcInvoice({ items: items.map((i) => ({ quantityMilli: Math.round(i.quantity * 1000), unitPrice: i.unit_price })), discountType: 'none', discountValue: 0, taxRateBp: inv.tax_rate_bp })
    if (c.total <= 0) throw fail('The note must be for more than zero')
    if (p.kind === 'credit') {
      const balance = inv.total + (inv.adjustment ?? 0) - inv.amount_paid
      if (c.total > balance) throw fail(`This credit note (${(c.total / 100).toFixed(2)}) is more than the ${(balance / 100).toFixed(2)} still due. Refund anything already paid outside PayFlow, or void a payment first.`)
    }
    const n: Note = {
      id: uuid(), kind: p.kind, note_number: nextDocNumber(d, p.kind), invoice_id: inv.id, client_id: inv.client_id, issue_date: p.issue_date,
      reason: p.reason.trim().slice(0, 300), currency: inv.currency, tax_label: inv.tax_label, tax_rate_bp: inv.tax_rate_bp,
      subtotal: c.subtotal, tax_amount: c.tax, total: c.total, items, cancelled_at: null, is_sample: false, created_at: nowIso(),
    }
    d.notes.push(n)
    recompute(d, inv)
    log(d, inv.id, 'edited', { note: n.note_number, kind: n.kind, amount: n.total })
    persist()
    return n.id
  },
  async cancel(id: string) {
    const d = db()
    const n = d.notes.find((x) => x.id === id)
    if (!n) throw fail('Note not found', 'P0002')
    if (n.cancelled_at) return
    const inv = getInvoice(d, n.invoice_id)
    if (n.kind === 'debit' && inv.amount_paid > inv.total + (inv.adjustment ?? 0) - n.total) throw fail('Payments already cover this debit note. Void a payment first.')
    n.cancelled_at = nowIso()
    recompute(d, inv)
    persist()
  },
}

export const guestActivity = {
  async recent(limit = 25) {
    const d = db()
    return [...d.events]
      .sort((a, b) => (a.created_at === b.created_at ? b.id - a.id : b.created_at.localeCompare(a.created_at)))
      .slice(0, limit)
      .map((e) => {
        const inv = d.invoices.find((i) => i.id === e.invoice_id)
        return { ...clone(e), invoices: inv ? { invoice_number: inv.invoice_number, currency: inv.currency } : null }
      })
  },
}

function checkProduct(p: ProductInput) {
  if (!p.name.trim()) throw fail('Give the product or service a name')
  if (p.name.length > 160) throw fail('Keep the name under 160 characters')
  if (!Number.isInteger(p.unit_price) || p.unit_price < 0) throw fail('Enter a price of zero or more')
}

export const guestProducts = {
  async list(): Promise<Product[]> {
    return clone(db().products).sort((a, b) => a.name.localeCompare(b.name))
  },
  async create(input: ProductInput): Promise<Product> {
    checkProduct(input)
    const d = db()
    const p: Product = { ...input, name: input.name.trim(), description: input.description.trim(), hsn_sac: input.hsn_sac.trim(), unit: input.unit.trim(), id: uuid(), created_at: nowIso() }
    d.products.push(p)
    persist()
    return clone(p)
  },
  async update(id: string, input: ProductInput): Promise<Product> {
    checkProduct(input)
    const d = db()
    const p = d.products.find((x) => x.id === id)
    if (!p) throw fail('Not found. It may have been removed.', 'P0002')
    Object.assign(p, { ...input, name: input.name.trim(), description: input.description.trim(), hsn_sac: input.hsn_sac.trim(), unit: input.unit.trim() })
    persist()
    return clone(p)
  },
  async remove(id: string) {
    const d = db()
    d.products = d.products.filter((p) => p.id !== id)
    persist()
  },
}

export const guestSample = {
  async load() {
    const d = db()
    if (d.clients.some((c) => c.is_sample)) throw fail('Sample data is already loaded')
    seedSample(d)
    persist()
  },
  async remove() {
    const d = db()
    const gone = new Set(d.invoices.filter((i) => i.is_sample).map((i) => i.id))
    d.invoices = d.invoices.filter((i) => !gone.has(i.id))
    d.items = d.items.filter((i) => !gone.has(i.invoice_id))
    d.payments = d.payments.filter((p) => !gone.has(p.invoice_id))
    d.events = d.events.filter((e) => !gone.has(e.invoice_id))
    d.notes = d.notes.filter((n) => !n.is_sample && !gone.has(n.invoice_id))
    const goneQuotes = new Set(d.quotes.filter((q) => q.is_sample).map((q) => q.id))
    d.quotes = d.quotes.filter((q) => !goneQuotes.has(q.id))
    d.quoteItems = d.quoteItems.filter((i) => !goneQuotes.has(i.quote_id))
    d.clients = d.clients.filter((c) => !c.is_sample || d.invoices.some((i) => i.client_id === c.id) || d.quotes.some((q) => q.client_id === c.id))
    persist()
  },
}

/* ───────────── the sample workspace (same as load_sample_data) ───────────── */

export function createWorkspace(withSample = true): GuestDb {
  const profile: Profile = {
    id: 'guest',
    full_name: 'Guest',
    business_name: 'Guest Studio',
    email: 'you@guest-studio.example',
    phone: '',
    address: '',
    city: 'Pune',
    country: 'India',
    website: '',
    tax_id: '',
    logo_path: null,
    payment_instructions: 'UPI: guest-studio@upi · Bank transfer details on request.',
    default_currency: 'INR',
    default_tax_rate_bp: 1800,
    default_tax_label: 'GST',
    default_due_days: 15,
    default_payment_terms: 'Payment due within 15 days of the invoice date.',
    default_notes: 'Thank you for the work together.',
    invoice_prefix: 'INV-',
    next_invoice_seq: 1,
    timezone: 'Asia/Kolkata',
    email_copy_to_self: false,
    onboarded_at: nowIso(),
    state_code: '27',
    bank_account_name: '',
    bank_name: '',
    bank_account_number: '',
    bank_ifsc: '',
    upi_id: '',
    default_template_id: 'modern-green',
    doc_options: {},
    quote_prefix: 'QUO-',
    receipt_prefix: 'RCT-',
    credit_note_prefix: 'CN-',
    debit_note_prefix: 'DN-',
  }
  const d: GuestDb = { profile, clients: [], invoices: [], items: [], payments: [], events: [], products: [], quotes: [], quoteItems: [], notes: [], seq: { quote: 1, receipt: 1, credit: 1, debit: 1 }, nextEventId: 1 }
  if (withSample) {
    // a believable Indian studio, so GST, bank and UPI details show on the sample invoices
    Object.assign(profile, {
      address: 'Office 4, Prabhat Road', tax_id: '27AAPFG1234K1Z5', phone: '+91 90000 00000',
      bank_account_name: 'Guest Studio', bank_name: 'HDFC Bank', bank_account_number: '50200012345678', bank_ifsc: 'HDFC0001234', upi_id: 'gueststudio@okhdfcbank',
      payment_instructions: '',
    })
    seedSample(d)
  }
  return d
}

type SamplePay = { amount: number | 'full'; on: number; method: PaymentMethod; ref: string }

function seedSample(d: GuestDb) {
  const t = today(d)
  const at = (offset: number, hour: number) => `${addDays(t, offset)}T${String(hour).padStart(2, '0')}:00:00.000Z`
  const client = (name: string, company: string, email: string, city: string, notes = '', state = '', gstin = '') => {
    const c: Client = { id: uuid(), user_id: d.profile.id, name, company_name: company, email, phone: '', address: '', city, country: 'India', tax_id: gstin, notes, state_code: state, is_sample: true, archived_at: null, created_at: at(-200, 9), updated_at: at(-200, 9) }
    d.clients.push(c)
    return c.id
  }
  const c1 = client('Acme Studio', 'Acme Studio LLP', 'accounts@acme-studio.example', 'Pune', 'Retainer for product design.', '27', '27AAKFA1234L1Z2')
  const c2 = client('Nova Labs', 'Nova Labs Pvt Ltd', 'finance@novalabs.example', 'Bengaluru', '', '29', '29AACCN5678M1Z9')
  const c3 = client('Northstar Media', '', 'hello@northstar.example', 'Mumbai', '', '27')
  const c4 = client('Orbit Systems', 'Orbit Systems', 'ap@orbit.example', 'Hyderabad', '', '36', '36AAGFO4321P1Z4')
  for (const [name, description, hsn, unit, price] of [
    ['Brand identity', 'Logo, colours and type', '998391', 'project', 6500000],
    ['Product design retainer', 'Monthly design support', '998314', 'month', 7500000],
    ['Website development', 'Design and build', '998314', 'project', 9000000],
    ['Illustration', 'One editorial illustration', '998391', 'piece', 850000],
    ['Hosting setup', 'Domain, hosting and email', '998315', 'one-time', 450000],
  ] as [string, string, string, string, number][]) {
    d.products.push({ id: uuid(), name, description, hsn_sac: hsn, unit, unit_price: price, created_at: at(-200, 9) })
  }

  const invoice = (clientId: string, issue: number, dueDays: number, items: [string, number, number][], state: 'draft' | 'sent' | 'viewed', pays: SamplePay[], disc: { type: 'none' | 'percent'; value: number } = { type: 'none', value: 0 }) => {
    const inv: Invoice = {
      id: uuid(),
      user_id: d.profile.id,
      client_id: clientId,
      invoice_number: nextNumber(d),
      issue_date: addDays(t, issue),
      due_date: addDays(t, issue + dueDays),
      currency: d.profile.default_currency,
      discount_type: disc.type,
      discount_value: disc.value,
      tax_label: d.profile.default_tax_label,
      tax_rate_bp: 1800,
      subtotal: 0,
      discount_amount: 0,
      tax_amount: 0,
      total: 0,
      amount_paid: 0,
      state,
      sent_at: state === 'draft' ? null : at(issue, 10),
      viewed_at: state === 'viewed' ? at(issue + 1, 10) : null,
      paid_at: null,
      cancelled_at: null,
      payment_terms: `Payment due within ${dueDays} days of the invoice date.`,
      notes: 'Thank you for the work together.',
      public_token: token48(),
      is_sample: true,
      created_at: at(issue, 9),
      updated_at: at(issue, 9),
      template_id: '',
      place_of_supply: d.clients.find((c) => c.id === clientId)?.state_code ?? '',
    }
    d.invoices.push(inv)
    setItems(d, inv.id, items.map(([description, quantity, unit_price]) => ({ description, quantity, unit_price, hsn_sac: /illustration|art|brand/i.test(description) ? '998391' : '998314' })))
    recompute(d, inv)
    log(d, inv.id, 'created', {}, at(issue, 9))
    if (state !== 'draft') log(d, inv.id, 'sent', { channel: 'manual' }, at(issue, 10))
    for (const p of pays) {
      const amount = p.amount === 'full' ? inv.total - inv.amount_paid : p.amount
      d.payments.push({ id: uuid(), invoice_id: inv.id, amount, paid_on: addDays(t, p.on), method: p.method, reference: p.ref, notes: '', voided_at: null, void_reason: null, created_at: at(p.on, 12), receipt_number: nextDocNumber(d, 'receipt') })
      recompute(d, inv)
      log(d, inv.id, 'payment_recorded', { amount, method: p.method }, at(p.on, 12))
    }
  }

  invoice(c1, -190, 15, [['Brand identity refresh', 1, 6500000]], 'sent', [{ amount: 'full', on: -178, method: 'bank_transfer', ref: 'NEFT 4471' }])
  invoice(c2, -160, 30, [['Website development — phase 1', 1, 9000000], ['Hosting setup', 1, 450000]], 'sent', [{ amount: 'full', on: -135, method: 'bank_transfer', ref: 'IMPS 99012' }])
  invoice(c3, -128, 15, [['Editorial illustrations', 6, 850000]], 'sent', [{ amount: 'full', on: -117, method: 'upi', ref: 'UPI 6620' }])
  invoice(c1, -98, 15, [['Product design retainer — month 1', 1, 7500000]], 'sent', [{ amount: 'full', on: -86, method: 'bank_transfer', ref: 'NEFT 5120' }])
  invoice(c4, -75, 30, [['API integration', 40, 250000], ['Code review', 6, 250000]], 'sent', [{ amount: 'full', on: -50, method: 'bank_transfer', ref: 'RTGS 220' }], { type: 'percent', value: 500 })
  invoice(c1, -68, 15, [['Product design retainer — month 2', 1, 7500000]], 'sent', [{ amount: 'full', on: -49, method: 'bank_transfer', ref: 'NEFT 5544' }])
  invoice(c2, -45, 60, [['Website development — phase 2', 1, 12000000], ['Content migration', 18, 150000]], 'sent', [{ amount: 4000000, on: -30, method: 'bank_transfer', ref: 'IMPS 10441' }])
  invoice(c1, -38, 15, [['Product design retainer — month 3', 1, 7500000]], 'sent', [])
  invoice(c3, -20, 15, [['Podcast cover art', 3, 1200000], ['Social templates', 1, 1800000]], 'viewed', [{ amount: 'full', on: -6, method: 'upi', ref: 'UPI 7731' }])
  invoice(c4, -9, 14, [['Dashboard UI audit', 1, 3600000]], 'viewed', [])
  invoice(c1, -4, 15, [['Product design retainer — month 4', 1, 7500000]], 'sent', [])
  invoice(c2, 0, 30, [['Maintenance — monthly', 3, 500000]], 'draft', [])

  // quotations: one open, one accepted (ready to convert), one declined, one expired
  const quote = (clientId: string, issue: number, valid: number, items: [string, number, number, string][], state: Quote['state']) => {
    const q: Quote = {
      id: uuid(), quote_number: nextDocNumber(d, 'quote'), client_id: clientId, issue_date: addDays(t, issue), due_date: addDays(t, issue + valid), currency: 'INR',
      discount_type: 'none', discount_value: 0, tax_label: 'GST', tax_rate_bp: 1800, subtotal: 0, discount_amount: 0, tax_amount: 0, total: 0, state,
      payment_terms: '50% advance, balance on delivery.', notes: 'Thank you for considering Guest Studio.', template_id: '', place_of_supply: d.clients.find((c) => c.id === clientId)?.state_code ?? '',
      converted_invoice_id: null, is_sample: true, created_at: at(issue, 9), updated_at: at(issue, 9),
    }
    d.quotes.push(q)
    setQuoteItems(d, q.id, items.map(([description, quantity, unit_price, hsn_sac]) => ({ description, quantity, unit_price, hsn_sac })))
    recomputeQuote(d, q)
  }
  quote(c3, -50, 15, [['Brand video — 60 seconds', 1, 4500000, '998391']], 'declined')
  quote(c4, -40, 15, [['Mobile app design — discovery', 1, 6000000, '998314']], 'sent')
  quote(c2, -6, 30, [['Website redesign — phase 3', 1, 15000000, '998314'], ['SEO setup', 1, 2500000, '998319']], 'accepted')
  quote(c1, -2, 21, [['Packaging design — 3 SKUs', 3, 1800000, '998391']], 'sent')

  // a credit note: Nova Labs got a goodwill discount on phase 2
  const nova = d.invoices.find((i) => i.client_id === c2 && i.state !== 'draft' && i.amount_paid < i.total)
  if (nova) {
    const c = calcInvoice({ items: [{ quantityMilli: 1000, unitPrice: 1000000 }], discountType: 'none', discountValue: 0, taxRateBp: nova.tax_rate_bp })
    d.notes.push({
      id: uuid(), kind: 'credit', note_number: nextDocNumber(d, 'credit'), invoice_id: nova.id, client_id: c2, issue_date: addDays(t, -25),
      reason: 'Goodwill discount for the delayed content handover', currency: 'INR', tax_label: nova.tax_label, tax_rate_bp: nova.tax_rate_bp,
      subtotal: c.subtotal, tax_amount: c.tax, total: c.total, items: [{ description: 'Discount on website development — phase 2', quantity: 1, unit_price: 1000000, amount: c.subtotal, hsn_sac: '998314' }],
      cancelled_at: null, is_sample: true, created_at: at(-25, 11),
    })
    recompute(d, nova)
  }
}
