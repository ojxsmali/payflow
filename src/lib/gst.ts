// India GST helpers: state codes, CGST+SGST vs IGST, and the HSN/SAC summary.
// The stored tax amount never changes here — these only split it for display.

export const STATES: { code: string; name: string }[] = [
  { code: '01', name: 'Jammu and Kashmir' }, { code: '02', name: 'Himachal Pradesh' }, { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' }, { code: '05', name: 'Uttarakhand' }, { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi' }, { code: '08', name: 'Rajasthan' }, { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' }, { code: '11', name: 'Sikkim' }, { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' }, { code: '14', name: 'Manipur' }, { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' }, { code: '17', name: 'Meghalaya' }, { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' }, { code: '20', name: 'Jharkhand' }, { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' }, { code: '23', name: 'Madhya Pradesh' }, { code: '24', name: 'Gujarat' },
  { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu' }, { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' }, { code: '30', name: 'Goa' }, { code: '31', name: 'Lakshadweep' },
  { code: '32', name: 'Kerala' }, { code: '33', name: 'Tamil Nadu' }, { code: '34', name: 'Puducherry' },
  { code: '35', name: 'Andaman and Nicobar Islands' }, { code: '36', name: 'Telangana' }, { code: '37', name: 'Andhra Pradesh' },
  { code: '38', name: 'Ladakh' }, { code: '97', name: 'Other Territory' }, { code: '96', name: 'Outside India (export)' },
]

export function stateLabel(code?: string | null) {
  const s = STATES.find((x) => x.code === code)
  return s ? `${s.name} (${s.code})` : ''
}

/** A GSTIN starts with the two-digit state code: 27ABCDE1234F1Z5 → "27". */
export function stateFromGstin(gstin?: string | null) {
  const m = /^(\d{2})[A-Z0-9]{13}$/i.exec((gstin ?? '').trim())
  return m && STATES.some((s) => s.code === m[1]) ? m[1] : ''
}

export const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/

export function isGstLabel(label?: string | null) {
  return /gst/i.test(label ?? '')
}

export interface TaxLine { label: string; amount: number }

const half = (bp: number) => `${Number((bp / 200).toFixed(2))}%`
const full = (bp: number) => `${Number((bp / 100).toFixed(2))}%`

/**
 * Split the invoice's tax for display.
 * GST + seller state = place of supply → CGST + SGST (half each; SGST takes the odd paisa).
 * GST + different states → IGST. Anything else → one line with the invoice's own label.
 */
export function taxLines(opts: { taxLabel: string; rateBp: number; tax: number; fromState?: string; placeOfSupply?: string }): TaxLine[] {
  const { taxLabel, rateBp, tax, fromState, placeOfSupply } = opts
  if (rateBp <= 0) return []
  if (isGstLabel(taxLabel) && fromState && placeOfSupply) {
    if (fromState === placeOfSupply) {
      const cgst = Math.floor(tax / 2)
      return [
        { label: `CGST (${half(rateBp)})`, amount: cgst },
        { label: `SGST (${half(rateBp)})`, amount: tax - cgst },
      ]
    }
    return [{ label: `IGST (${full(rateBp)})`, amount: tax }]
  }
  return [{ label: `${taxLabel || 'Tax'} (${full(rateBp)})`, amount: tax }]
}

export interface HsnRow { hsn: string; taxable: number; tax: number }

/**
 * Taxable value and tax per HSN/SAC code. The invoice discount is spread across
 * lines by their share of the subtotal; the last group takes any rounding so the
 * rows always add up to the invoice's own taxable amount and tax.
 */
export function hsnSummary(items: { hsn_sac?: string; amount: number }[], subtotal: number, taxable: number, tax: number): HsnRow[] {
  const groups = new Map<string, number>()
  for (const it of items) {
    const k = (it.hsn_sac ?? '').trim() || '—'
    groups.set(k, (groups.get(k) ?? 0) + it.amount)
  }
  const rows: HsnRow[] = []
  let usedTaxable = 0
  let usedTax = 0
  const keys = [...groups.keys()]
  keys.forEach((k, i) => {
    const last = i === keys.length - 1
    const share = subtotal > 0 ? groups.get(k)! / subtotal : 0
    const t = last ? taxable - usedTaxable : Math.round(taxable * share)
    const x = last ? tax - usedTax : Math.round(tax * share)
    usedTaxable += t
    usedTax += x
    rows.push({ hsn: k, taxable: t, tax: x })
  })
  return rows
}

/** upi://pay link that any UPI app can scan. Amount in minor units (paise). */
export function upiLink(opts: { vpa: string; payee: string; amount?: number; note?: string }) {
  const p = new URLSearchParams({ pa: opts.vpa.trim(), pn: opts.payee.slice(0, 50), cu: 'INR' })
  if (opts.amount && opts.amount > 0) p.set('am', (opts.amount / 100).toFixed(2))
  if (opts.note) p.set('tn', opts.note.slice(0, 60))
  return `upi://pay?${p.toString().replace(/\+/g, '%20')}`
}

export const UPI_RE = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,64}$/
