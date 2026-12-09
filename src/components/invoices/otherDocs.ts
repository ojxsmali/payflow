// Quotations, payment receipts and credit/debit notes print with the same
// templates as invoices: each is turned into InvoiceDocumentData with a `kind`.
import type { Client, InvoiceDocumentData, InvoiceItem, InvoiceRow, NoteRow, Payment, Profile, QuoteRow } from '../../types'
import { formatDate } from '../../lib/dates'
import { formatMoney } from '../../lib/money'
import { PAYMENT_METHODS } from '../../lib/status'
import { fromParty, toDocumentData, toParty } from './document'

export function quoteDoc(q: QuoteRow, items: Pick<InvoiceItem, 'description' | 'quantity' | 'unit_price' | 'amount' | 'hsn_sac'>[], profile: Profile, client: Client): InvoiceDocumentData {
  const asInvoice = { ...q, invoice_number: q.quote_number, amount_paid: 0, status: 'draft' } as unknown as InvoiceRow
  return { ...toDocumentData(asInvoice, items, profile, client), kind: 'quotation', adjustment: 0 }
}

export function receiptDoc(p: Payment, inv: InvoiceRow, profile: Profile, client: Client): InvoiceDocumentData {
  const extra: [string, string][] = [
    ['Against invoice', inv.invoice_number],
    ['Payment method', PAYMENT_METHODS[p.method]],
  ]
  if (p.reference) extra.push(['Reference', p.reference])
  return {
    kind: 'receipt',
    invoice_number: p.receipt_number || 'Receipt',
    issue_date: p.paid_on,
    due_date: p.paid_on,
    currency: inv.currency,
    discount_type: 'none', discount_value: 0, tax_label: '', tax_rate_bp: 0,
    subtotal: p.amount, discount_amount: 0, tax_amount: 0, total: p.amount, amount_paid: p.amount,
    status: p.voided_at ? 'cancelled' : 'paid',
    payment_terms: '',
    notes: p.voided_at ? `This payment was voided: ${p.void_reason ?? ''}` : p.notes || `Thank you. Received against ${inv.invoice_number} dated ${formatDate(inv.issue_date)} (invoice total ${formatMoney(inv.total, inv.currency, { cents: true })}).`,
    from: fromParty(profile),
    to: toParty(client),
    items: [{ description: `Payment received against invoice ${inv.invoice_number}`, quantity: 1, unit_price: p.amount, amount: p.amount }],
    template_id: inv.template_id || profile.default_template_id,
    place_of_supply: '',
    doc_options: { ...profile.doc_options, hsnSummary: false, payment: false },
    meta_extra: extra,
  }
}

export function noteDoc(n: NoteRow, inv: InvoiceRow, profile: Profile, client: Client): InvoiceDocumentData {
  return {
    kind: n.kind === 'credit' ? 'credit_note' : 'debit_note',
    invoice_number: n.note_number,
    issue_date: n.issue_date,
    due_date: n.issue_date,
    currency: n.currency,
    discount_type: 'none', discount_value: 0, tax_label: n.tax_label, tax_rate_bp: n.tax_rate_bp,
    subtotal: n.subtotal, discount_amount: 0, tax_amount: n.tax_amount, total: n.total, amount_paid: 0,
    status: n.cancelled_at ? 'cancelled' : 'sent',
    payment_terms: '',
    notes: `Reason: ${n.reason}`,
    from: fromParty(profile),
    to: toParty(client),
    items: n.items.map((i) => ({ description: i.description, quantity: i.quantity, unit_price: i.unit_price, amount: i.amount, hsn_sac: i.hsn_sac ?? '' })),
    template_id: inv.template_id || profile.default_template_id,
    place_of_supply: inv.place_of_supply ?? '',
    // a credit note asks for no money, so no bank details; a debit note does
    doc_options: { ...profile.doc_options, upiQr: false, ...(n.kind === 'credit' ? { payment: false } : {}) },
    meta_extra: [['Against invoice', inv.invoice_number], ['Invoice date', formatDate(inv.issue_date)]],
  }
}

/** Renders any document to PDF and downloads it. */
export async function downloadDocPdf(data: InvoiceDocumentData, logo: string | null, filename: string) {
  const { renderInvoicePdf } = await import('./pdf')
  const url = URL.createObjectURL(await renderInvoicePdf(data, logo))
  Object.assign(document.createElement('a'), { href: url, download: filename }).click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
