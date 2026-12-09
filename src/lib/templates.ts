// Invoice templates. A template only changes the look of the document —
// never the amounts, tax or numbers. Each one is a small set of design
// choices that both renderers (HTML in InvoiceSheet, PDF in InvoicePdf) read.

export type TemplateCategory = 'Minimal' | 'Modern' | 'Corporate' | 'Luxury' | 'Creative Studio' | 'Freelancer' | 'Agency' | 'Professional' | 'Compact GST' | 'Retail'

export type HeaderStyle =
  | 'standard' // logo + business left, title right
  | 'band' // full-width coloured header, white text
  | 'centered' // centred business block, title under it
  | 'title-left' // big coloured title top-left, business on the right

export type Decoration = 'none' | 'wave' | 'leaf' | 'stripes' | 'corner' | 'top-bar' | 'gradient-bar' | 'frame' | 'ribbon' | 'grid' | 'side-bar'

export interface InvoiceTemplate {
  id: string
  name: string
  category: TemplateCategory
  tags: string[]
  description: string
  /** main brand colour */
  accent: string
  /** light tint of the accent, for soft fills */
  soft: string
  /** body text colour */
  ink: string
  /** secondary text */
  muted: string
  /** hairlines */
  line: string
  /** page colour */
  paper: string
  /** second colour for gradients, gold foil etc. */
  accent2?: string
  /** text on the band header when it isn't white */
  bandText?: string
  font: 'sans' | 'serif' | 'mono'
  header: HeaderStyle
  deco: Decoration
  tableHead: 'solid' | 'soft' | 'line' | 'dark'
  totalBox: 'solid' | 'soft' | 'line'
  /** uppercase, letter-spaced title */
  spacedTitle?: boolean
  /** extra columns (GST %, tax) and tighter rows */
  dense?: boolean
  /** shows the HSN/SAC summary table by default */
  hsnSummary?: boolean
  /** new in PayFlow (not one of the 13 classics) */
  fresh?: boolean
  popular?: boolean
}

export const TEMPLATES: InvoiceTemplate[] = [
  // ── the classic thirteen ──────────────────────────────────────────────
  {
    id: 'modern-green', name: 'Modern Green', category: 'Modern', tags: ['Modern', 'Popular', 'GST Ready'], popular: true,
    description: 'Clean layout with a forest-green accent and soft wave edges. Suits agencies, creators and small businesses.',
    accent: '#176B50', soft: '#E6F2EC', ink: '#202923', muted: '#66706A', line: '#E3E7E4', paper: '#FFFFFF',
    font: 'sans', header: 'standard', deco: 'wave', tableHead: 'solid', totalBox: 'soft',
  },
  {
    id: 'minimal', name: 'Minimal', category: 'Minimal', tags: ['Minimal', 'Clean', 'Professional'], popular: true,
    description: 'Black on white, generous space and nothing extra. Lets the work speak.',
    accent: '#111111', soft: '#F4F4F4', ink: '#111111', muted: '#6B6B6B', line: '#DADADA', paper: '#FFFFFF',
    font: 'sans', header: 'standard', deco: 'none', tableHead: 'line', totalBox: 'line', spacedTitle: true,
  },
  {
    id: 'creative-studio', name: 'Creative Studio', category: 'Creative Studio', tags: ['Creative', 'Modern'],
    description: 'A deep-green header band with a leaf flourish. Made for studios and makers.',
    accent: '#1F4D3A', soft: '#EAF3EE', ink: '#202923', muted: '#66706A', line: '#E3E7E4', paper: '#FFFFFF',
    font: 'sans', header: 'band', deco: 'leaf', tableHead: 'soft', totalBox: 'solid',
  },
  {
    id: 'elegant', name: 'Elegant', category: 'Luxury', tags: ['Luxury', 'Premium', 'Serif'],
    description: 'Serif type, a centred header and a warm copper frame. For premium services.',
    accent: '#8A5A2B', soft: '#FAF4EC', ink: '#2B2118', muted: '#7A6A5C', line: '#E8DCCD', paper: '#FFFFFF', accent2: '#B98A5A',
    font: 'serif', header: 'centered', deco: 'frame', tableHead: 'line', totalBox: 'line',
  },
  {
    id: 'corporate', name: 'Corporate', category: 'Corporate', tags: ['Business', 'Professional'],
    description: 'Slate header band and a striped footer. Calm, formal and easy to scan.',
    accent: '#1E293B', soft: '#EEF2F7', ink: '#0F172A', muted: '#64748B', line: '#CBD5E1', paper: '#FFFFFF',
    font: 'sans', header: 'band', deco: 'stripes', tableHead: 'dark', totalBox: 'solid',
  },
  {
    id: 'modern-purple', name: 'Modern Purple', category: 'Freelancer', tags: ['Freelancer', 'Modern'],
    description: 'Violet accents with a gradient bar. Friendly for freelancers and creators.',
    accent: '#5B3FD9', soft: '#F0ECFF', ink: '#1D1838', muted: '#6B6785', line: '#E4E0F5', paper: '#FFFFFF', accent2: '#A78BFA',
    font: 'sans', header: 'standard', deco: 'gradient-bar', tableHead: 'solid', totalBox: 'soft',
  },
  {
    id: 'agency-bold', name: 'Agency Bold', category: 'Agency', tags: ['Agency', 'Bold'],
    description: 'A loud orange title and a corner shape. For agencies that want to be remembered.',
    accent: '#E4572E', soft: '#FFF1EC', ink: '#141414', muted: '#6E6E6E', line: '#EDE3DF', paper: '#FFFFFF',
    font: 'sans', header: 'title-left', deco: 'corner', tableHead: 'solid', totalBox: 'solid',
  },
  {
    id: 'professional-classic', name: 'Professional Classic', category: 'Professional', tags: ['Professional', 'Traditional', 'GST Ready'],
    description: 'Navy, centred and boxed, with the HSN/SAC tax summary built in. The traditional GST bill.',
    accent: '#0F3D5E', soft: '#EAF2F7', ink: '#13232F', muted: '#5A6B78', line: '#B8C7D3', paper: '#FFFFFF',
    font: 'sans', header: 'centered', deco: 'none', tableHead: 'solid', totalBox: 'solid', hsnSummary: true,
  },
  {
    id: 'compact-gst', name: 'Compact GST', category: 'Compact GST', tags: ['GST Ready', 'Dense'],
    description: 'Fits long item lists on one page, with GST rate and tax on every line.',
    accent: '#176B50', soft: '#E6F2EC', ink: '#202923', muted: '#66706A', line: '#E3E7E4', paper: '#FFFFFF',
    font: 'sans', header: 'standard', deco: 'top-bar', tableHead: 'solid', totalBox: 'soft', dense: true, hsnSummary: true,
  },
  {
    id: 'retail', name: 'Retail', category: 'Retail', tags: ['Retail', 'Shop'],
    description: 'Warm amber with a striped item table. Works for shops and counters.',
    accent: '#B45309', soft: '#FEF3C7', ink: '#1C1917', muted: '#78716C', line: '#EADFCF', paper: '#FFFFFF',
    font: 'sans', header: 'standard', deco: 'top-bar', tableHead: 'solid', totalBox: 'solid',
  },
  {
    id: 'mono-studio', name: 'Mono Studio', category: 'Creative Studio', tags: ['Creative', 'Monochrome'],
    description: 'Monospaced type and hard black rules. A designer’s invoice.',
    accent: '#111111', soft: '#F2F2EE', ink: '#111111', muted: '#707070', line: '#E2E2DE', paper: '#FFFFFF',
    font: 'mono', header: 'standard', deco: 'none', tableHead: 'dark', totalBox: 'line', spacedTitle: true,
  },
  {
    id: 'luxe-noir', name: 'Luxe Noir', category: 'Luxury', tags: ['Luxury', 'Premium', 'Dark header'],
    description: 'A black header with gold lettering and a fine gold frame.',
    accent: '#1A1A1A', soft: '#F7F3EA', ink: '#1A1A1A', muted: '#6F675A', line: '#E5DCCB', paper: '#FFFFFF', accent2: '#B8975A', bandText: '#E9D7B0',
    font: 'serif', header: 'band', deco: 'frame', tableHead: 'line', totalBox: 'line', spacedTitle: true,
  },
  {
    id: 'freelancer-fresh', name: 'Freelancer Fresh', category: 'Freelancer', tags: ['Freelancer', 'Fresh', 'Simple'],
    description: 'Teal and airy, with a side stripe. Simple for one-person businesses.',
    accent: '#0F766E', soft: '#E6F6F4', ink: '#132A28', muted: '#5D7472', line: '#D7E7E5', paper: '#FFFFFF',
    font: 'sans', header: 'standard', deco: 'side-bar', tableHead: 'solid', totalBox: 'soft',
  },

  // ── new in PayFlow ──────────────────────────────────────────────────────
  {
    id: 'ultraviolet-press', name: 'Ultraviolet Press', category: 'Modern', tags: ['PayFlow', 'Bold', 'Modern'], fresh: true, popular: true,
    description: 'PayFlow’s own look: ink black, electric violet and a lime highlighter on the total.',
    accent: '#5B3DF5', soft: '#EFEBFF', ink: '#0B0B0F', muted: '#5E5C66', line: '#E3E1EA', paper: '#FFFFFF', accent2: '#D4FF3A',
    font: 'sans', header: 'title-left', deco: 'top-bar', tableHead: 'dark', totalBox: 'solid',
  },
  {
    id: 'saffron', name: 'Saffron', category: 'Retail', tags: ['Festive', 'Warm', 'GST Ready'], fresh: true,
    description: 'Saffron and deep maroon with a ribbon corner. Warm and festive.',
    accent: '#C2410C', soft: '#FFF4E6', ink: '#3B1A0E', muted: '#8A5A44', line: '#F3D9C2', paper: '#FFFFFF', accent2: '#F59E0B',
    font: 'sans', header: 'standard', deco: 'ribbon', tableHead: 'solid', totalBox: 'solid',
  },
  {
    id: 'indigo-ledger', name: 'Indigo Ledger', category: 'Professional', tags: ['Ledger', 'Professional', 'GST Ready'], fresh: true,
    description: 'Ruled like an accounts book, indigo ink and monospaced figures.',
    accent: '#3730A3', soft: '#EEF0FF', ink: '#1E1B4B', muted: '#5B5F86', line: '#D9DCF2', paper: '#FFFFFF',
    font: 'mono', header: 'standard', deco: 'grid', tableHead: 'line', totalBox: 'soft', hsnSummary: true,
  },
  {
    id: 'rose-studio', name: 'Rose Studio', category: 'Creative Studio', tags: ['Creative', 'Soft'], fresh: true,
    description: 'Rose pink with a soft wave. For photographers, artists and beauty studios.',
    accent: '#BE185D', soft: '#FDF2F8', ink: '#3A1028', muted: '#86566F', line: '#F3D7E5', paper: '#FFFFFF',
    font: 'serif', header: 'standard', deco: 'wave', tableHead: 'soft', totalBox: 'soft',
  },
  {
    id: 'ocean-breeze', name: 'Ocean Breeze', category: 'Modern', tags: ['Modern', 'Calm'], fresh: true,
    description: 'Sky-blue header band and clean lines. Fresh and trustworthy.',
    accent: '#0369A1', soft: '#E8F4FB', ink: '#0C2738', muted: '#557286', line: '#D3E5F0', paper: '#FFFFFF', accent2: '#38BDF8',
    font: 'sans', header: 'band', deco: 'gradient-bar', tableHead: 'soft', totalBox: 'solid',
  },
  {
    id: 'charcoal-grid', name: 'Charcoal Grid', category: 'Minimal', tags: ['Minimal', 'Grid'], fresh: true,
    description: 'A faint grid and charcoal type. Architects and engineers like this one.',
    accent: '#374151', soft: '#F3F4F6', ink: '#111827', muted: '#6B7280', line: '#E5E7EB', paper: '#FFFFFF',
    font: 'sans', header: 'standard', deco: 'grid', tableHead: 'line', totalBox: 'line', spacedTitle: true,
  },
  {
    id: 'emerald-royal', name: 'Emerald Royal', category: 'Luxury', tags: ['Luxury', 'Gold', 'Serif'], fresh: true,
    description: 'Emerald and gold in a framed, centred layout. For jewellers and premium brands.',
    accent: '#065F46', soft: '#ECF7F2', ink: '#06261D', muted: '#4D6B60', line: '#D6E7DF', paper: '#FFFFFF', accent2: '#C9A227',
    font: 'serif', header: 'centered', deco: 'frame', tableHead: 'solid', totalBox: 'solid',
  },
  {
    id: 'sunset-gradient', name: 'Sunset', category: 'Agency', tags: ['Agency', 'Gradient', 'Bold'], fresh: true,
    description: 'An orange-to-pink gradient header. Loud, young and confident.',
    accent: '#EA580C', soft: '#FFF1EB', ink: '#1F1013', muted: '#7C5C60', line: '#F4DCD6', paper: '#FFFFFF', accent2: '#DB2777',
    font: 'sans', header: 'band', deco: 'gradient-bar', tableHead: 'solid', totalBox: 'solid',
  },
  {
    id: 'kraft-paper', name: 'Kraft Paper', category: 'Retail', tags: ['Handmade', 'Warm', 'Serif'], fresh: true,
    description: 'Warm kraft-paper tone and brown ink. For bakers, potters and handmade goods.',
    accent: '#7C4A1E', soft: '#EFE2CD', ink: '#3A2614', muted: '#7D6550', line: '#DCC9AE', paper: '#F7EEDF',
    font: 'serif', header: 'standard', deco: 'none', tableHead: 'line', totalBox: 'soft',
  },
]

export const DEFAULT_TEMPLATE_ID = 'modern-green'

export function getTemplate(id?: string | null): InvoiceTemplate {
  return TEMPLATES.find((t) => t.id === id) ?? TEMPLATES.find((t) => t.id === DEFAULT_TEMPLATE_ID)!
}

export const CATEGORIES: TemplateCategory[] = ['Minimal', 'Corporate', 'Modern', 'Luxury', 'Creative Studio', 'Freelancer', 'Agency', 'Professional', 'Compact GST', 'Retail']

/** What to print on the invoice. Stored on the business profile. */
export interface DocOptions {
  gst: boolean
  payment: boolean
  upiQr: boolean
  words: boolean
  terms: boolean
  notes: boolean
  signature: boolean
  hsnSummary: boolean | null // null = follow the template
}

export const DEFAULT_DOC_OPTIONS: DocOptions = { gst: true, payment: true, upiQr: true, words: true, terms: true, notes: true, signature: true, hsnSummary: null }

export function docOptions(o?: Partial<DocOptions> | null): DocOptions {
  return { ...DEFAULT_DOC_OPTIONS, ...(o ?? {}) }
}

export const DOC_OPTION_LABELS: { key: Exclude<keyof DocOptions, 'hsnSummary'>; label: string; hint: string }[] = [
  { key: 'gst', label: 'GST details', hint: 'GSTINs, place of supply and HSN/SAC codes.' },
  { key: 'payment', label: 'Payment details', hint: 'Bank account and UPI ID.' },
  { key: 'upiQr', label: 'UPI QR code', hint: 'Clients scan to pay the exact amount.' },
  { key: 'words', label: 'Amount in words', hint: '“Rupees Forty One Thousand Only”.' },
  { key: 'terms', label: 'Terms & conditions', hint: 'Your payment terms.' },
  { key: 'notes', label: 'Notes', hint: 'Notes to the client.' },
  { key: 'signature', label: 'Signature line', hint: '“Authorised signatory, for …”.' },
]
