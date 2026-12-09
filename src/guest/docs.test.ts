import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { addDays, todayIn } from '../lib/dates'
import { endGuest, guestClients, guestInvoices, guestNotes, guestPayments, guestProfile, guestQuotes, startGuest } from './store'
import { buildReport, fyOf, fyMonths, toCsv } from '../lib/reports'

const today = todayIn('Asia/Kolkata')
const item = { description: 'Design', quantity: 2, unit_price: 1_000_000, hsn_sac: '998391' }

describe('quotations, notes and receipts', () => {
  beforeEach(() => {
    endGuest()
    startGuest()
  })
  afterEach(() => endGuest())

  it('seeds sample quotes and a credit note that lowers the balance', async () => {
    const quotes = await guestQuotes.list()
    expect(quotes.map((q) => q.status).sort()).toEqual(['accepted', 'declined', 'expired', 'sent'])
    const [note] = await guestNotes.list()
    const inv = await guestInvoices.get(note.invoice_id)
    expect(inv.adjustment).toBe(-note.total)
    expect(inv.balance_due).toBe(inv.total - note.total - inv.amount_paid)
  })

  it('converts an accepted quote into a matching draft invoice, once', async () => {
    const q = (await guestQuotes.list()).find((x) => x.status === 'accepted')!
    const id = await guestQuotes.convert(q.id)
    const inv = await guestInvoices.get(id)
    expect(inv.status).toBe('draft')
    expect(inv.total).toBe(q.total)
    expect((await guestInvoices.items(id)).map((i) => i.hsn_sac)).toEqual((await guestQuotes.items(q.id)).map((i) => i.hsn_sac))
    expect((await guestQuotes.get(q.id)).status).toBe('converted')
    expect(await guestQuotes.convert(q.id)).toBe(id)
    await expect(guestQuotes.save({ ...q, id: q.id, items: [item] })).rejects.toThrow('already an invoice')
    const declined = (await guestQuotes.list()).find((x) => x.status === 'declined')!
    await expect(guestQuotes.convert(declined.id)).rejects.toThrow('declined')
  })

  it('applies credit and debit notes to the balance and status', async () => {
    const [client] = await guestClients.list()
    const id = await guestInvoices.save({ client_id: client.id, issue_date: today, due_date: addDays(today, 15), currency: 'INR', discount_type: 'none', discount_value: 0, tax_label: 'GST', tax_rate_bp: 1800, payment_terms: '', notes: '', items: [item] })
    const draft = { kind: 'credit' as const, invoice_id: id, issue_date: today, reason: 'Returned', items: [{ description: 'Return', quantity: 1, unit_price: 500_000 }] }
    await expect(guestNotes.create(draft)).rejects.toThrow('Send the invoice')
    await guestInvoices.markSent(id, 'manual')
    await expect(guestNotes.create({ ...draft, items: [{ description: 'Too much', quantity: 5, unit_price: 1_000_000 }] })).rejects.toThrow('more than')
    const cn = await guestNotes.create(draft) // 5,000 + 18% = 5,900
    let inv = await guestInvoices.get(id)
    expect(inv.balance_due).toBe(2_360_000 - 590_000)
    await expect(guestInvoices.save({ ...inv, id, items: [item] })).rejects.toThrow('credit or debit notes')

    await guestPayments.record({ invoiceId: id, amount: inv.balance_due, paidOn: today, method: 'upi', reference: '', notes: '' })
    inv = await guestInvoices.get(id)
    expect(inv.status).toBe('paid')

    const dn = await guestNotes.create({ ...draft, kind: 'debit', reason: 'Extra hours', items: [{ description: 'Extra', quantity: 1, unit_price: 100_000 }] })
    inv = await guestInvoices.get(id)
    expect(inv.status).not.toBe('paid')
    expect(inv.balance_due).toBe(118_000)
    await guestNotes.cancel(dn)
    expect((await guestInvoices.get(id)).status).toBe('paid')
    await expect(guestNotes.cancel(cn)).resolves.toBeUndefined() // allowed: client now owes the 5,900 back
    expect((await guestInvoices.get(id)).balance_due).toBe(590_000)
  })

  it('numbers every payment receipt and never reuses an invoice number', async () => {
    const pays = await guestPayments.listAll()
    expect(pays.every((p) => /^RCT-\d{4}$/.test(p.receipt_number ?? ''))).toBe(true)
    expect(new Set(pays.map((p) => p.receipt_number)).size).toBe(pays.length)
    const profile = await guestProfile.get()
    await guestProfile.update(profile.id, { next_invoice_seq: 5 })
    const [client] = await guestClients.list()
    const id = await guestInvoices.save({ client_id: client.id, issue_date: today, due_date: today, currency: 'INR', discount_type: 'none', discount_value: 0, tax_label: 'GST', tax_rate_bp: 0, payment_terms: '', notes: '', items: [item] })
    expect((await guestInvoices.get(id)).invoice_number).toBe('INV-0013')
  })
})

describe('reports', () => {
  it('uses the Indian financial year', () => {
    expect(fyOf('2026-03-31')).toBe(2025)
    expect(fyOf('2026-04-01')).toBe(2026)
    expect(fyMonths(2026)[0]).toBe('2026-04')
    expect(fyMonths(2026)[11]).toBe('2027-03')
  })

  it('splits GST like the invoice and nets notes', async () => {
    endGuest()
    startGuest()
    const [invoices, payments, notes, items, clients, profile] = await Promise.all([guestInvoices.list(), guestPayments.listAll(), guestNotes.list(), guestInvoices.allItems(), guestClients.list(), guestProfile.get()])
    const fy = fyOf(today)
    const r = buildReport({ invoices, payments, notes, items, clients, fromState: profile.state_code ?? '', currency: 'INR', fy, today })
    const net = r.gst.net
    // tax in the net column = invoice tax − credit-note tax + debit-note tax, split into parts with no paisa lost
    expect(net.cgst + net.sgst + net.igst + net.other).toBe(r.gst.invoices.cgst + r.gst.invoices.sgst + r.gst.invoices.igst + r.gst.invoices.other - (r.gst.credit.cgst + r.gst.credit.sgst + r.gst.credit.igst + r.gst.credit.other) + (r.gst.debit.cgst + r.gst.debit.sgst + r.gst.debit.igst + r.gst.debit.other))
    // HSN rows add up to the invoices' taxable value and tax
    expect(r.hsn.reduce((a, h) => a + h.taxable, 0)).toBe(r.gst.invoices.taxable)
    expect(r.hsn.reduce((a, h) => a + h.tax, 0)).toBe(r.issued.reduce((a, i) => a + i.tax_amount, 0))
    expect(r.aging.reduce((a, b) => a + b.amount, 0)).toBe(r.outstanding)
    endGuest()
  })

  it('writes CSV Excel can open', () => {
    expect(toCsv([['a', 'b,c'], ['say "hi"', 1]])).toBe('﻿a,"b,c"\r\n"say ""hi""",1')
  })
})
