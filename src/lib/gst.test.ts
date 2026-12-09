import { describe, expect, it } from 'vitest'
import { hsnSummary, stateFromGstin, taxLines, upiLink } from './gst'
import { amountInWords } from './words'

describe('taxLines', () => {
  it('splits GST into CGST + SGST within the same state', () => {
    expect(taxLines({ taxLabel: 'GST', rateBp: 1800, tax: 630001, fromState: '27', placeOfSupply: '27' })).toEqual([
      { label: 'CGST (9%)', amount: 315000 },
      { label: 'SGST (9%)', amount: 315001 },
    ])
  })
  it('uses IGST across states', () => {
    expect(taxLines({ taxLabel: 'GST', rateBp: 1800, tax: 630000, fromState: '27', placeOfSupply: '29' })).toEqual([{ label: 'IGST (18%)', amount: 630000 }])
  })
  it('keeps a single line for non-GST tax or missing states', () => {
    expect(taxLines({ taxLabel: 'VAT', rateBp: 2000, tax: 100, fromState: '27', placeOfSupply: '27' })).toEqual([{ label: 'VAT (20%)', amount: 100 }])
    expect(taxLines({ taxLabel: 'GST', rateBp: 1800, tax: 100 })).toEqual([{ label: 'GST (18%)', amount: 100 }])
    expect(taxLines({ taxLabel: 'GST', rateBp: 0, tax: 0 })).toEqual([])
  })
})

describe('hsnSummary', () => {
  it('always adds up to the invoice totals', () => {
    const rows = hsnSummary([{ hsn_sac: '998314', amount: 333 }, { hsn_sac: '998361', amount: 333 }, { hsn_sac: '998314', amount: 334 }], 1000, 901, 162)
    expect(rows.map((r) => r.hsn)).toEqual(['998314', '998361'])
    expect(rows.reduce((a, r) => a + r.taxable, 0)).toBe(901)
    expect(rows.reduce((a, r) => a + r.tax, 0)).toBe(162)
  })
})

describe('helpers', () => {
  it('reads the state from a GSTIN', () => {
    expect(stateFromGstin('27ABCDE1234F1Z5')).toBe('27')
    expect(stateFromGstin('nope')).toBe('')
  })
  it('builds a UPI link', () => {
    expect(upiLink({ vpa: 'ojas@upi', payee: 'Ojas Studio', amount: 4130000, note: 'INV-0001' })).toBe('upi://pay?pa=ojas%40upi&pn=Ojas%20Studio&cu=INR&am=41300.00&tn=INV-0001')
  })
})

describe('amountInWords', () => {
  it('uses lakh and crore for rupees', () => {
    expect(amountInWords(4130000, 'INR')).toBe('Rupees Forty One Thousand Three Hundred Only')
    expect(amountInWords(1234567800, 'INR')).toBe('Rupees One Crore Twenty Three Lakh Forty Five Thousand Six Hundred Seventy Eight Only')
    expect(amountInWords(10050, 'INR')).toBe('Rupees One Hundred and Fifty Paise Only')
    expect(amountInWords(0, 'INR')).toBe('Rupees Zero Only')
  })
  it('uses millions elsewhere', () => {
    expect(amountInWords(123456700, 'USD')).toBe('US Dollars One Million Two Hundred Thirty Four Thousand Five Hundred Sixty Seven Only')
  })
})
