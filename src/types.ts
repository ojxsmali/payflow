import type { CurrencyCode, DiscountType } from './lib/money'
import type { DocOptions } from './lib/templates'

export type InvoiceState = 'draft' | 'sent' | 'viewed' | 'cancelled'
export type InvoiceStatus = 'draft' | 'sent' | 'viewed' | 'partially_paid' | 'paid' | 'overdue' | 'cancelled'
export type PaymentMethod = 'bank_transfer' | 'upi' | 'cash' | 'card' | 'paypal' | 'cheque' | 'other'

export interface Profile {
  id: string
  full_name: string
  business_name: string
  email: string
  phone: string
  address: string
  city: string
  country: string
  website: string
  tax_id: string
  logo_path: string | null
  payment_instructions: string
  default_currency: CurrencyCode
  default_tax_rate_bp: number
  default_tax_label: string
  default_due_days: number
  default_payment_terms: string
  default_notes: string
  invoice_prefix: string
  next_invoice_seq: number
  timezone: string
  email_copy_to_self: boolean
  onboarded_at: string | null
  // India GST, bank & UPI, and document design (optional: older rows don't have them)
  state_code?: string
  bank_account_name?: string
  bank_name?: string
  bank_account_number?: string
  bank_ifsc?: string
  upi_id?: string
  default_template_id?: string
  doc_options?: Partial<DocOptions>
  quote_prefix?: string
  receipt_prefix?: string
  credit_note_prefix?: string
  debit_note_prefix?: string
}

/** A saved product or service, picked into invoices. */
export interface Product {
  id: string
  name: string
  description: string
  hsn_sac: string
  unit: string
  unit_price: number
  created_at: string
}
export type ProductInput = Pick<Product, 'name' | 'description' | 'hsn_sac' | 'unit' | 'unit_price'>

export interface Client {
  id: string
  user_id: string
  name: string
  company_name: string
  email: string
  phone: string
  address: string
  city: string
  country: string
  tax_id: string
  notes: string
  /** GST state code, e.g. "27" */
  state_code?: string
  is_sample: boolean
  archived_at: string | null
  created_at: string
  updated_at: string
}
export type ClientInput = Pick<Client, 'name' | 'company_name' | 'email' | 'phone' | 'address' | 'city' | 'country' | 'tax_id' | 'notes'> & { state_code?: string }

export interface Invoice {
  id: string
  user_id: string
  client_id: string
  invoice_number: string
  issue_date: string
  due_date: string
  currency: CurrencyCode
  discount_type: DiscountType
  discount_value: number
  tax_label: string
  tax_rate_bp: number
  subtotal: number
  discount_amount: number
  tax_amount: number
  total: number
  amount_paid: number
  state: InvoiceState
  sent_at: string | null
  viewed_at: string | null
  paid_at: string | null
  cancelled_at: string | null
  payment_terms: string
  notes: string
  public_token: string
  is_sample: boolean
  created_at: string
  updated_at: string
  template_id?: string
  /** GST place of supply (state code) */
  place_of_supply?: string
  /** Net of issued debit notes (+) and credit notes (−) against this invoice. */
  adjustment?: number
}

/** Row of the invoice_overview view: invoice + client + derived fields */
export interface InvoiceRow extends Invoice {
  client_name: string
  client_company: string
  client_email: string
  balance_due: number
  status: InvoiceStatus
  days_until_due: number
}

export interface InvoiceItem {
  id: string
  invoice_id: string
  position: number
  description: string
  quantity: number
  unit_price: number
  amount: number
  hsn_sac?: string
}

export interface Payment {
  id: string
  invoice_id: string
  amount: number
  paid_on: string
  method: PaymentMethod
  reference: string
  notes: string
  voided_at: string | null
  void_reason: string | null
  created_at: string
  /** Every recorded payment gets a payment receipt number. */
  receipt_number?: string
}

export type EventKind =
  | 'created' | 'edited' | 'sent' | 'resent' | 'viewed'
  | 'payment_recorded' | 'payment_voided' | 'paid' | 'cancelled'

export interface InvoiceEvent {
  id: number
  invoice_id: string
  kind: EventKind
  detail: Record<string, unknown>
  created_at: string
}

/** What the editor submits; the database computes every amount from it. */
export interface InvoiceDraft {
  id?: string
  client_id: string
  issue_date: string
  due_date: string
  currency: CurrencyCode
  discount_type: DiscountType
  discount_value: number
  tax_label: string
  tax_rate_bp: number
  payment_terms: string
  notes: string
  template_id?: string
  place_of_supply?: string
  items: { description: string; quantity: number; unit_price: number; hsn_sac?: string }[]
}

/** Shape returned by get_public_invoice() and used by the document/PDF renderers. */
export interface InvoiceDocumentData {
  invoice_number: string
  issue_date: string
  due_date: string
  currency: CurrencyCode
  discount_type: DiscountType
  discount_value: number
  tax_label: string
  tax_rate_bp: number
  subtotal: number
  discount_amount: number
  tax_amount: number
  total: number
  amount_paid: number
  status: InvoiceStatus
  payment_terms: string
  notes: string
  from: {
    name: string
    business_name: string
    email: string
    phone: string
    address: string
    city: string
    country: string
    website: string
    tax_id: string
    logo_path: string | null
    payment_instructions: string
    state_code?: string
    bank_account_name?: string
    bank_name?: string
    bank_account_number?: string
    bank_ifsc?: string
    upi_id?: string
  }
  to: { name: string; company_name: string; email: string; address: string; city: string; country: string; tax_id: string; state_code?: string }
  items: { description: string; quantity: number; unit_price: number; amount: number; hsn_sac?: string }[]
  template_id?: string
  place_of_supply?: string
  doc_options?: Partial<DocOptions>
  /** What kind of document this is; invoice when missing. */
  kind?: DocKind
  /** Extra rows for the date/meta block (e.g. "Against invoice"). */
  meta_extra?: [string, string][]
  /** Net credit/debit notes against an invoice. */
  adjustment?: number
}

export type DocKind = 'invoice' | 'quotation' | 'receipt' | 'credit_note' | 'debit_note'

// ── quotations ─────────────────────────────────────────────────────────────
export type QuoteState = 'draft' | 'sent' | 'accepted' | 'declined' | 'converted'
export type QuoteStatus = QuoteState | 'expired'

/** A price quote. Same shape as an invoice; due_date is "valid until". */
export interface Quote {
  id: string
  quote_number: string
  client_id: string
  issue_date: string
  due_date: string
  currency: CurrencyCode
  discount_type: DiscountType
  discount_value: number
  tax_label: string
  tax_rate_bp: number
  subtotal: number
  discount_amount: number
  tax_amount: number
  total: number
  state: QuoteState
  payment_terms: string
  notes: string
  template_id?: string
  place_of_supply?: string
  converted_invoice_id: string | null
  is_sample: boolean
  created_at: string
  updated_at: string
}
export interface QuoteRow extends Quote {
  client_name: string
  status: QuoteStatus
}

// ── credit & debit notes ───────────────────────────────────────────────────
export type NoteKind = 'credit' | 'debit'
export interface Note {
  id: string
  kind: NoteKind
  note_number: string
  invoice_id: string
  client_id: string
  issue_date: string
  reason: string
  currency: CurrencyCode
  tax_label: string
  tax_rate_bp: number
  subtotal: number
  tax_amount: number
  total: number
  items: { description: string; quantity: number; unit_price: number; amount: number; hsn_sac?: string }[]
  cancelled_at: string | null
  is_sample: boolean
  created_at: string
}
export interface NoteRow extends Note {
  client_name: string
  invoice_number: string
}
export interface NoteDraft {
  kind: NoteKind
  invoice_id: string
  issue_date: string
  reason: string
  items: { description: string; quantity: number; unit_price: number; hsn_sac?: string }[]
}
