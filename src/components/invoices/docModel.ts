// Everything a template needs to draw an invoice, worked out once so the HTML
// sheet and the PDF always print the same words and numbers.
import type { InvoiceDocumentData } from '../../types'
import { formatMoney, formatQuantity, formatRate } from '../../lib/money'
import { formatDate } from '../../lib/dates'
import { docOptions, getTemplate, type DocOptions, type InvoiceTemplate } from '../../lib/templates'
import { hsnSummary, isGstLabel, stateLabel, taxLines, upiLink, type HsnRow, type TaxLine } from '../../lib/gst'
import { amountInWords } from '../../lib/words'
import { discountLabel } from './document'

export interface DocModel {
  t: InvoiceTemplate
  o: DocOptions
  m: (v: number) => string
  title: string
  number: string
  sender: string
  tagline: string
  fromLines: string[]
  toName: string
  toLines: string[]
  meta: [string, string][]
  showHsn: boolean
  items: { n: number; description: string; hsn: string; qty: string; rate: string; amount: string }[]
  rateLabel: string
  subtotal: string
  discount: { label: string; value: string } | null
  taxes: (TaxLine & { value: string })[]
  total: string
  /** Rows under the total: paid, credit/debit notes, balance due. */
  after: { label: string; value: string; strong?: boolean }[]
  toLabel: string
  totalLabel: string
  words: string | null
  hsnRows: (HsnRow & { taxableText: string; taxText: string })[] | null
  bank: string[]
  upi: { link: string; id: string } | null
  terms: string
  notes: string
  stamp: 'PAID' | 'VOID' | null
}

export function buildDocModel(d: InvoiceDocumentData, templateId?: string | null, optionOverride?: Partial<DocOptions>): DocModel {
  const t = getTemplate(templateId ?? d.template_id)
  const o = docOptions({ ...(d.doc_options ?? {}), ...(optionOverride ?? {}) })
  const m = (v: number) => formatMoney(v, d.currency, { cents: true })
  const f = d.from
  const gst = o.gst && isGstLabel(d.tax_label)
  const sender = f.business_name || f.name
  const fromState = f.state_code || ''
  const pos = d.place_of_supply || d.to.state_code || ''
  const kind = d.kind ?? 'invoice'
  const isInvoice = kind === 'invoice'
  const adj = isInvoice ? d.adjustment ?? 0 : 0
  const balance = d.total + adj - d.amount_paid

  const fromLines = [
    f.address,
    [f.city, gst && fromState ? stateLabel(fromState) : '', f.country].filter(Boolean).join(', '),
    gst && f.tax_id ? `GSTIN: ${f.tax_id}` : f.tax_id ? `Tax ID: ${f.tax_id}` : '',
    [f.phone, f.email].filter(Boolean).join(' · '),
    f.website,
  ].filter(Boolean) as string[]

  const to = d.to
  const toLines = [
    to.company_name && to.company_name !== to.name ? to.company_name : '',
    to.address,
    [to.city, gst && to.state_code ? stateLabel(to.state_code) : '', to.country].filter(Boolean).join(', '),
    gst && to.tax_id ? `GSTIN: ${to.tax_id}` : to.tax_id ? `Tax ID: ${to.tax_id}` : '',
    to.email,
  ].filter(Boolean) as string[]

  const DATE_LABEL = { invoice: 'Invoice date', quotation: 'Quote date', receipt: 'Receipt date', credit_note: 'Note date', debit_note: 'Note date' } as const
  const meta: [string, string][] = [[DATE_LABEL[kind], formatDate(d.issue_date)]]
  if (isInvoice) meta.push(['Due date', formatDate(d.due_date)])
  if (kind === 'quotation') meta.push(['Valid until', formatDate(d.due_date)])
  meta.push(...(d.meta_extra ?? []))
  if (gst && pos && kind !== 'receipt') meta.push(['Place of supply', stateLabel(pos)])
  if (gst && kind !== 'receipt') meta.push(['Reverse charge', 'No'])

  const showHsn = gst && d.items.some((i) => (i.hsn_sac ?? '').trim())
  const taxable = d.subtotal - d.discount_amount
  const hsnOn = (o.hsnSummary ?? !!t.hsnSummary) && gst && d.tax_rate_bp > 0

  const bank = o.payment
    ? ([
        f.bank_account_name && `A/c name: ${f.bank_account_name}`,
        f.bank_name && `Bank: ${f.bank_name}`,
        f.bank_account_number && `A/c no: ${f.bank_account_number}`,
        f.bank_ifsc && `IFSC: ${f.bank_ifsc}`,
        f.upi_id && `UPI: ${f.upi_id}`,
      ].filter(Boolean) as string[])
    : []
  // older profiles only have free-text payment instructions
  if (o.payment && !bank.length && f.payment_instructions) bank.push(...f.payment_instructions.split('\n').filter(Boolean))

  const upiOk = isInvoice && o.payment && o.upiQr && !!f.upi_id && d.currency === 'INR' && d.status !== 'cancelled' && d.status !== 'paid' && balance > 0

  const after: DocModel['after'] = []
  if (isInvoice && (d.amount_paid > 0 || adj !== 0)) {
    if (adj < 0) after.push({ label: 'Credit notes', value: `−${m(-adj)}` })
    if (adj > 0) after.push({ label: 'Debit notes', value: `+${m(adj)}` })
    if (d.amount_paid > 0) after.push({ label: 'Paid', value: `−${m(d.amount_paid)}` })
    after.push({ label: 'Balance due', value: m(balance), strong: true })
  }
  const TITLES = { quotation: 'Quotation', receipt: 'Payment Receipt', credit_note: 'Credit Note', debit_note: 'Debit Note' } as const

  return {
    t, o, m,
    title: isInvoice ? (gst && f.tax_id ? 'Tax Invoice' : 'Invoice') : TITLES[kind],
    number: d.invoice_number,
    sender,
    tagline: f.business_name && f.name && f.business_name !== f.name ? f.name : '',
    fromLines,
    toName: to.name,
    toLines,
    meta,
    showHsn,
    items: d.items.map((it, i) => ({
      n: i + 1,
      description: it.description,
      hsn: it.hsn_sac ?? '',
      qty: formatQuantity(it.quantity),
      rate: m(it.unit_price),
      amount: m(it.amount),
    })),
    rateLabel: d.tax_rate_bp > 0 ? formatRate(d.tax_rate_bp) : '—',
    subtotal: m(d.subtotal),
    discount: d.discount_amount > 0 ? { label: discountLabel(d), value: `−${m(d.discount_amount)}` } : null,
    taxes: (gst ? taxLines({ taxLabel: d.tax_label, rateBp: d.tax_rate_bp, tax: d.tax_amount, fromState, placeOfSupply: pos }) : taxLines({ taxLabel: d.tax_label === 'GST' && !o.gst ? 'Tax' : d.tax_label, rateBp: d.tax_rate_bp, tax: d.tax_amount })).map((l) => ({ ...l, value: m(l.amount) })),
    total: m(d.total),
    after,
    toLabel: kind === 'quotation' ? 'Quotation for' : kind === 'receipt' ? 'Received from' : 'Bill to',
    totalLabel: kind === 'receipt' ? 'Amount received' : kind === 'credit_note' ? 'Total credit' : kind === 'debit_note' ? 'Total debit' : 'Total',
    words: o.words ? amountInWords(d.total, d.currency) : null,
    hsnRows: hsnOn && kind !== 'receipt' ? hsnSummary(d.items, d.subtotal, taxable, d.tax_amount).map((r) => ({ ...r, taxableText: m(r.taxable), taxText: m(r.tax) })) : null,
    bank,
    upi: upiOk ? { link: upiLink({ vpa: f.upi_id!, payee: sender, amount: balance, note: d.invoice_number }), id: f.upi_id! } : null,
    terms: o.terms ? d.payment_terms : '',
    notes: o.notes ? d.notes : '',
    stamp: d.status === 'cancelled' ? 'VOID' : isInvoice && d.status === 'paid' ? 'PAID' : null,
  }
}
