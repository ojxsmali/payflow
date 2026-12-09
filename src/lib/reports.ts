// Reports for a financial year (India: 1 April – 31 March). Pure functions over
// stored totals: GST is split with the same rules as the printed invoice, and
// credit/debit notes are netted in the month they were issued.

import type { Client, InvoiceItem, InvoiceRow, NoteRow, Payment } from '../types'
import { ISSUED_STATUSES, OPEN_STATUSES } from './status'
import { hsnSummary, taxLines } from './gst'
import { daysBetween } from './dates'

export function fyOf(iso: string) {
  const [y, m] = iso.split('-').map(Number)
  return m >= 4 ? y : y - 1
}
export const fyLabel = (start: number) => `FY ${start}-${String((start + 1) % 100).padStart(2, '0')}`
export function fyMonths(start: number) {
  return Array.from({ length: 12 }, (_, i) => {
    const m = ((3 + i) % 12) + 1
    return `${m >= 4 ? start : start + 1}-${String(m).padStart(2, '0')}`
  })
}
export const inFy = (iso: string, start: number) => fyOf(iso) === start

/** `other`: non-GST tax, or GST on an invoice with no place of supply (can't be split). */
export interface TaxSplit { taxable: number; cgst: number; sgst: number; igst: number; other: number }
const zero = (): TaxSplit => ({ taxable: 0, cgst: 0, sgst: 0, igst: 0, other: 0 })
const add = (a: TaxSplit, b: TaxSplit, sign = 1) => {
  a.taxable += sign * b.taxable
  a.cgst += sign * b.cgst
  a.sgst += sign * b.sgst
  a.igst += sign * b.igst
  a.other += sign * b.other
}
export const totalTax = (t: TaxSplit) => t.cgst + t.sgst + t.igst + t.other

function split(o: { taxLabel: string; rateBp: number; tax: number; taxable: number; fromState: string; pos: string }): TaxSplit {
  const s = zero()
  s.taxable = o.taxable
  for (const l of taxLines({ taxLabel: o.taxLabel, rateBp: o.rateBp, tax: o.tax, fromState: o.fromState, placeOfSupply: o.pos })) {
    if (l.label.startsWith('CGST')) s.cgst += l.amount
    else if (l.label.startsWith('SGST')) s.sgst += l.amount
    else if (l.label.startsWith('IGST')) s.igst += l.amount
    else s.other += l.amount
  }
  return s
}

export interface ReportInput {
  invoices: InvoiceRow[]
  payments: Pick<Payment, 'amount' | 'paid_on' | 'invoice_id' | 'voided_at'>[]
  notes: NoteRow[]
  items: Pick<InvoiceItem, 'invoice_id' | 'hsn_sac' | 'amount' | 'quantity'>[]
  clients: Pick<Client, 'id' | 'tax_id' | 'state_code'>[]
  fromState: string
  currency: string
  fy: number
  today: string
}

export interface MonthRow { month: string; invoiced: number; collected: number; tax: TaxSplit }
export interface HsnReportRow { hsn: string; rateBp: number; taxable: number; tax: number; invoices: number }
export interface AgingBucket { label: string; amount: number; count: number }

export function buildReport(r: ReportInput) {
  const issued = r.invoices.filter((i) => i.currency === r.currency && ISSUED_STATUSES.includes(i.status) && inFy(i.issue_date, r.fy))
  const ids = new Set(r.invoices.filter((i) => i.currency === r.currency).map((i) => i.id))
  const pays = r.payments.filter((p) => !p.voided_at && ids.has(p.invoice_id) && inFy(p.paid_on, r.fy))
  const notes = r.notes.filter((n) => !n.cancelled_at && n.currency === r.currency && inFy(n.issue_date, r.fy))
  const clients = new Map(r.clients.map((c) => [c.id, c]))
  const invById = new Map(r.invoices.map((i) => [i.id, i]))
  const pos = (i: InvoiceRow) => i.place_of_supply || clients.get(i.client_id)?.state_code || ''

  const months = fyMonths(r.fy)
  const byMonth = new Map<string, MonthRow>(months.map((m) => [m, { month: m, invoiced: 0, collected: 0, tax: zero() }]))
  const gst = { invoices: zero(), credit: zero(), debit: zero(), net: zero() }
  let b2b = 0
  let b2c = 0

  for (const i of issued) {
    const s = split({ taxLabel: i.tax_label, rateBp: i.tax_rate_bp, tax: i.tax_amount, taxable: i.subtotal - i.discount_amount, fromState: r.fromState, pos: pos(i) })
    const row = byMonth.get(i.issue_date.slice(0, 7))!
    row.invoiced += i.total
    add(row.tax, s)
    add(gst.invoices, s)
    if (clients.get(i.client_id)?.tax_id) b2b++
    else b2c++
  }
  for (const n of notes) {
    const inv = invById.get(n.invoice_id)
    const s = split({ taxLabel: n.tax_label, rateBp: n.tax_rate_bp, tax: n.tax_amount, taxable: n.subtotal, fromState: r.fromState, pos: inv ? pos(inv) : '' })
    const sign = n.kind === 'credit' ? -1 : 1
    add(n.kind === 'credit' ? gst.credit : gst.debit, s)
    const row = byMonth.get(n.issue_date.slice(0, 7))!
    row.invoiced += sign * n.total
    add(row.tax, s, sign)
  }
  for (const p of pays) byMonth.get(p.paid_on.slice(0, 7))!.collected += p.amount
  add(gst.net, gst.invoices)
  add(gst.net, gst.debit)
  add(gst.net, gst.credit, -1)

  // HSN / SAC summary: per invoice, the discount is spread over lines, then grouped by code + rate
  const hsn = new Map<string, HsnReportRow>()
  for (const i of issued) {
    const lines = r.items.filter((x) => x.invoice_id === i.id)
    for (const row of hsnSummary(lines.map((l) => ({ hsn_sac: l.hsn_sac, amount: l.amount })), i.subtotal, i.subtotal - i.discount_amount, i.tax_amount)) {
      const key = `${row.hsn}|${i.tax_rate_bp}`
      const h = hsn.get(key) ?? { hsn: row.hsn, rateBp: i.tax_rate_bp, taxable: 0, tax: 0, invoices: 0 }
      h.taxable += row.taxable
      h.tax += row.tax
      h.invoices++
      hsn.set(key, h)
    }
  }

  // receivables: every open invoice in this currency, whatever its year
  const open = r.invoices.filter((i) => i.currency === r.currency && OPEN_STATUSES.includes(i.status))
  const buckets: AgingBucket[] = [
    { label: 'Not yet due', amount: 0, count: 0 },
    { label: '1–30 days late', amount: 0, count: 0 },
    { label: '31–60 days late', amount: 0, count: 0 },
    { label: '61–90 days late', amount: 0, count: 0 },
    { label: 'Over 90 days late', amount: 0, count: 0 },
  ]
  for (const i of open) {
    const late = daysBetween(i.due_date, r.today)
    const b = buckets[late <= 0 ? 0 : late <= 30 ? 1 : late <= 60 ? 2 : late <= 90 ? 3 : 4]
    b.amount += i.balance_due
    b.count++
  }

  const clientRows = new Map<string, { name: string; count: number; invoiced: number; collected: number; outstanding: number }>()
  for (const i of issued) {
    const c = clientRows.get(i.client_id) ?? { name: i.client_name, count: 0, invoiced: 0, collected: 0, outstanding: 0 }
    c.count++
    c.invoiced += i.total + (i.adjustment ?? 0)
    c.collected += i.amount_paid
    if (OPEN_STATUSES.includes(i.status)) c.outstanding += i.balance_due
    clientRows.set(i.client_id, c)
  }

  const invoiced = issued.reduce((a, i) => a + i.total, 0) + notes.reduce((a, n) => a + (n.kind === 'credit' ? -n.total : n.total), 0)
  return {
    issued,
    invoiced,
    collected: pays.reduce((a, p) => a + p.amount, 0),
    outstanding: open.reduce((a, i) => a + i.balance_due, 0),
    overdue: open.filter((i) => i.status === 'overdue').reduce((a, i) => a + i.balance_due, 0),
    months: [...byMonth.values()],
    gst,
    b2b,
    b2c,
    notesCount: { credit: notes.filter((n) => n.kind === 'credit').length, debit: notes.filter((n) => n.kind === 'debit').length },
    hsn: [...hsn.values()].sort((a, b) => b.taxable - a.taxable),
    aging: buckets,
    overdueList: open.filter((i) => i.status === 'overdue').sort((a, b) => a.due_date.localeCompare(b.due_date)),
    clients: [...clientRows.values()].sort((a, b) => b.invoiced - a.invoiced),
  }
}

/** RFC 4180 CSV, with a BOM so Excel reads ₹ and Hindi names correctly. */
export function toCsv(rows: (string | number)[][]) {
  const cell = (v: string | number) => {
    const s = String(v)
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n')
}

/** Minor units → plain decimal for spreadsheets ("1234.50"). */
export const dec = (minor: number) => (minor / 100).toFixed(2)
