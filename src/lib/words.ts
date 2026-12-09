// Amount in words, as printed on Indian invoices: "Rupees Forty One Thousand Three Hundred Only".
// INR uses lakh/crore grouping; other currencies use thousand/million/billion.

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen']
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']

function below100(n: number) {
  return n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ' ' + ONES[n % 10] : ''}`
}
function below1000(n: number) {
  const h = Math.floor(n / 100)
  const r = n % 100
  return [h ? `${ONES[h]} Hundred` : '', r ? below100(r) : ''].filter(Boolean).join(' ')
}

function indian(n: number): string {
  if (n === 0) return 'Zero'
  const parts: string[] = []
  const crore = Math.floor(n / 1e7)
  n %= 1e7
  const lakh = Math.floor(n / 1e5)
  n %= 1e5
  const thousand = Math.floor(n / 1000)
  n %= 1000
  if (crore) parts.push(`${indian(crore)} Crore`)
  if (lakh) parts.push(`${below100(lakh)} Lakh`)
  if (thousand) parts.push(`${below100(thousand)} Thousand`)
  if (n) parts.push(below1000(n))
  return parts.join(' ')
}

function western(n: number): string {
  if (n === 0) return 'Zero'
  const scales = ['', 'Thousand', 'Million', 'Billion', 'Trillion']
  const parts: string[] = []
  let i = 0
  while (n > 0) {
    const chunk = n % 1000
    if (chunk) parts.unshift(`${below1000(chunk)}${scales[i] ? ' ' + scales[i] : ''}`)
    n = Math.floor(n / 1000)
    i++
  }
  return parts.join(' ')
}

const NAMES: Record<string, [string, string]> = {
  INR: ['Rupees', 'Paise'],
  USD: ['US Dollars', 'Cents'],
  EUR: ['Euros', 'Cents'],
  GBP: ['Pounds', 'Pence'],
}

/** 4130000 (minor units) + INR → "Rupees Forty One Thousand Three Hundred Only" */
export function amountInWords(minor: number, currency: string) {
  const [major, sub] = NAMES[currency] ?? [currency, 'Cents']
  const abs = Math.abs(Math.round(minor))
  const whole = Math.floor(abs / 100)
  const frac = abs % 100
  const say = currency === 'INR' ? indian : western
  const main = `${major} ${say(whole)}`
  return `${main}${frac ? ` and ${below100(frac)} ${sub}` : ''} Only`
}
