// A real, text-based PDF (selectable, searchable) built with @react-pdf/renderer —
// not a screenshot. It draws the invoice's template from lib/templates.ts with
// the same content and order as the HTML sheet (both read docModel). Rows never
// split across pages, the totals block stays together, and every page carries
// the sender and invoice number.
import { Circle, Defs, Document, Font, Image, LinearGradient, Page, Path, Rect, Stop, Svg, Text, View } from '@react-pdf/renderer'
import type { Style } from '@react-pdf/types'
import type { InvoiceDocumentData } from '../../../types'
import type { DocOptions, InvoiceTemplate } from '../../../lib/templates'
import { buildDocModel, type DocModel } from '../docModel'

export interface PdfFontSources {
  sans400: string; sans500: string; sans600: string
  sansExt400: string; sansExt600: string
  mono400: string
  serif400: string
}

let registered = false
export function registerPdfFonts(src: PdfFontSources) {
  if (registered) return
  registered = true
  Font.register({ family: 'Plex', fonts: [{ src: src.sans400 }, { src: src.sans500, fontWeight: 500 }, { src: src.sans600, fontWeight: 600 }, { src: src.sans600, fontWeight: 700 }, { src: src.sans600, fontWeight: 800 }] })
  // latin-ext subset carries ₹ and other currency signs; used as a glyph fallback
  Font.register({ family: 'PlexExt', fonts: [{ src: src.sansExt400 }, { src: src.sansExt400, fontWeight: 500 }, { src: src.sansExt600, fontWeight: 600 }, { src: src.sansExt600, fontWeight: 700 }, { src: src.sansExt600, fontWeight: 800 }] })
  // single-weight families: heavier weights reuse the one file
  Font.register({ family: 'PlexMono', fonts: [400, 500, 600, 700, 800].map((w) => ({ src: src.mono400, fontWeight: w })) })
  Font.register({ family: 'Newsreader', fonts: [400, 500, 600, 700, 800].map((w) => ({ src: src.serif400, fontWeight: w })) })
  Font.registerHyphenationCallback((word) => [word])
}

const FAMILY = {
  sans: ['Plex', 'PlexExt'],
  serif: ['Newsreader', 'PlexExt'],
  mono: ['PlexMono', 'PlexExt'],
} as unknown as Record<InvoiceTemplate['font'], string>

const PAD = 40
const W = 595.28 // A4 in points

export function InvoicePdfDocument({ data, logoUrl, qrUrl, templateId, options }: { data: InvoiceDocumentData; logoUrl?: string | null; qrUrl?: string | null; templateId?: string | null; options?: Partial<DocOptions> }) {
  const d = buildDocModel(data, templateId, options)
  const { t } = d
  const label: Style = { fontSize: 7, fontWeight: 600, letterSpacing: 1, textTransform: 'uppercase', color: t.accent === '#111111' || t.accent === '#1A1A1A' ? t.muted : t.accent, marginBottom: 3 }

  return (
    <Document title={`${d.title} ${d.number}`} author={d.sender} subject={`${d.title} for ${d.toName}`} creator="PayFlow" producer="PayFlow">
      <Page size="A4" style={{ paddingTop: PAD, paddingBottom: 56, paddingHorizontal: PAD, fontFamily: 'Plex', fontSize: 8.5, color: t.ink, lineHeight: 1.45, backgroundColor: t.paper }}>
        <Decoration t={t} />
        {/* glyph fallback (₹ etc.) on the content only: react-pdf drops render-prop text under a font array */}
        <View style={{ fontFamily: FAMILY[t.font] }}>
          <Header d={d} logoUrl={logoUrl} />

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 22 }}>
            <View style={{ flex: 1, paddingRight: 24 }}>
              <Text style={label}>{d.toLabel}</Text>
              <Text style={{ fontSize: 10, fontWeight: 600 }}>{d.toName}</Text>
              {d.toLines.map((l, i) => <Text key={i} style={{ color: t.muted }}>{l}</Text>)}
            </View>
            <View>
              {d.meta.map(([k, v]) => (
                <View key={k} style={{ flexDirection: 'row', paddingVertical: 1 }}>
                  <Text style={{ color: t.muted, width: 80 }}>{k}</Text>
                  <Text style={{ fontWeight: 500, width: 120, textAlign: 'right' }}>{v}</Text>
                </View>
              ))}
            </View>
          </View>

          <Items d={d} />

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 }} wrap={false}>
            <View style={{ flex: 1, paddingRight: 20 }}>
              {(d.bank.length > 0 || (d.upi && qrUrl)) && (
                <View style={{ flexDirection: 'row' }}>
                  {d.bank.length > 0 && (
                    <View style={{ flex: 1, paddingRight: 12 }}>
                      <Text style={label}>Payment details</Text>
                      {d.bank.map((b, i) => <Text key={i} style={{ color: t.muted, fontSize: 7.5 }}>{b}</Text>)}
                    </View>
                  )}
                  {d.upi && qrUrl && (
                    <View style={{ alignItems: 'center' }}>
                      <Image src={qrUrl} style={{ width: 62, height: 62, padding: 3, borderWidth: 0.75, borderColor: t.line, borderRadius: 4, backgroundColor: '#ffffff' }} />
                      <Text style={{ fontSize: 6.5, color: t.muted, marginTop: 2 }}>Scan to pay (UPI)</Text>
                    </View>
                  )}
                </View>
              )}
              {d.words && (
                <View style={{ marginTop: d.bank.length || d.upi ? 10 : 0 }}>
                  <Text style={label}>Amount in words</Text>
                  <Text style={{ fontWeight: 500 }}>{d.words}</Text>
                </View>
              )}
            </View>
            <Totals d={d} />
          </View>

          {d.hsnRows && <Hsn d={d} />}

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 20 }} wrap={false}>
            <View style={{ flex: 1, paddingRight: 24 }}>
              {d.notes ? (
                <View>
                  <Text style={label}>Notes</Text>
                  <Text style={{ color: t.muted }}>{d.notes}</Text>
                </View>
              ) : null}
              {d.terms ? (
                <View style={{ marginTop: d.notes ? 10 : 0 }}>
                  <Text style={label}>Terms & conditions</Text>
                  <Text style={{ color: t.muted, fontSize: 7.5 }}>{d.terms}</Text>
                </View>
              ) : null}
            </View>
            {d.o.signature && (
              <View style={{ width: 140, alignSelf: 'flex-end', alignItems: 'center' }}>
                <View style={{ height: 30 }} />
                <Text style={{ borderTopWidth: 0.75, borderColor: t.ink, paddingTop: 4, width: 140, textAlign: 'center', fontWeight: 600, fontSize: 7.5 }}>Authorised Signatory</Text>
                <Text style={{ fontSize: 7, color: t.muted }}>For {d.sender}</Text>
              </View>
            )}
          </View>
        </View>

        {d.stamp && (
          <View style={{ position: 'absolute', right: 56, top: 230, transform: 'rotate(-12deg)', borderWidth: 2, borderColor: d.stamp === 'PAID' ? '#15803D' : '#B91C1C', borderRadius: 4, paddingHorizontal: 10, paddingVertical: 4, alignItems: 'center' }}>
            <Text style={{ fontSize: 22, fontWeight: 600, letterSpacing: 2, color: d.stamp === 'PAID' ? '#15803D' : '#B91C1C' }}>{d.stamp}</Text>
            <Text style={{ fontSize: 6, letterSpacing: 1.5, color: d.stamp === 'PAID' ? '#15803D' : '#B91C1C' }}>{d.stamp === 'PAID' ? 'IN FULL' : 'CANCELLED'}</Text>
          </View>
        )}

        <Text style={{ fontFamily: 'Plex', position: 'absolute', bottom: 24, left: PAD, right: PAD, fontSize: 7, color: t.muted }} fixed>{`${d.sender}  ·  ${d.number}`}</Text>
      </Page>
    </Document>
  )
}

function Monogram({ d, logoUrl, onDark }: { d: DocModel; logoUrl?: string | null; onDark?: boolean }) {
  const { t } = d
  if (logoUrl) return <Image src={logoUrl} style={{ maxHeight: 34, maxWidth: 120, objectFit: 'contain' }} />
  return (
    <View style={{ width: 30, height: 30, borderRadius: t.font === 'serif' ? 15 : 6, backgroundColor: onDark ? 'rgba(255,255,255,0.16)' : t.accent, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: onDark ? (t.bandText ?? '#ffffff') : '#ffffff', fontSize: 13, fontWeight: 600 }}>{(d.sender.trim()[0] ?? 'P').toUpperCase()}</Text>
    </View>
  )
}

function Pill({ d, onDark }: { d: DocModel; onDark?: boolean }) {
  const { t } = d
  return (
    <Text style={{ alignSelf: 'flex-end', paddingHorizontal: 7, paddingVertical: 1.5, borderRadius: 8, fontSize: 8, fontWeight: 600, fontFamily: 'PlexMono', backgroundColor: onDark ? 'rgba(255,255,255,0.16)' : t.soft, color: onDark ? (t.bandText ?? '#ffffff') : t.accent }}>
      {d.number}
    </Text>
  )
}

function Header({ d, logoUrl }: { d: DocModel; logoUrl?: string | null }) {
  const { t } = d
  const title = d.title.toUpperCase()
  const titleStyle: Style = { fontSize: t.spacedTitle ? 16 : 19, fontWeight: 700, letterSpacing: t.spacedTitle ? 4 : 0.2, color: t.accent, lineHeight: 1.25, marginBottom: 4 }
  const sender = (onDark?: boolean, align: 'left' | 'right' | 'center' = 'left') => (
    <View style={{ maxWidth: 260 }}>
      <Text style={{ fontSize: 11, fontWeight: 600, textAlign: align, color: onDark ? (t.bandText ?? '#ffffff') : t.ink }}>{d.sender}</Text>
      {d.tagline ? <Text style={{ fontSize: 7.5, textAlign: align, color: onDark ? '#ffffffbf' : t.muted }}>{d.tagline}</Text> : null}
      <View style={{ marginTop: 3 }}>{d.fromLines.map((l, i) => <Text key={i} style={{ fontSize: 7.5, textAlign: align, color: onDark ? '#ffffffd1' : t.muted }}>{l}</Text>)}</View>
    </View>
  )

  if (t.header === 'band') {
    return (
      <View style={{ marginTop: -PAD, marginHorizontal: -PAD, paddingTop: 26, paddingBottom: 20, paddingHorizontal: PAD, backgroundColor: t.accent, flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row' }}>
          <Monogram d={d} logoUrl={logoUrl} onDark />
          <View style={{ marginLeft: 9 }}>{sender(true)}</View>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ ...titleStyle, color: t.bandText ?? '#ffffff' }}>{title}</Text>
          <Pill d={d} onDark />
        </View>
      </View>
    )
  }
  if (t.header === 'centered') {
    return (
      <View style={{ alignItems: 'center' }}>
        <Monogram d={d} logoUrl={logoUrl} />
        <View style={{ marginTop: 6 }}>{sender(false, 'center')}</View>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 12, width: '100%' }}>
          <View style={{ flex: 1, height: 0.75, backgroundColor: t.accent2 ?? t.line }} />
          <Text style={{ ...titleStyle, marginHorizontal: 10 }}>{title}</Text>
          <View style={{ flex: 1, height: 0.75, backgroundColor: t.accent2 ?? t.line }} />
        </View>
        <Text style={{ paddingHorizontal: 7, paddingVertical: 1.5, borderRadius: 8, fontSize: 8, fontWeight: 600, fontFamily: 'PlexMono', backgroundColor: t.soft, color: t.accent }}>{d.number}</Text>
      </View>
    )
  }
  if (t.header === 'title-left') {
    const hl = t.id === 'ultraviolet-press' && t.accent2
    return (
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <View>
          <Text style={{ ...titleStyle, fontSize: 25, fontWeight: 800, color: hl ? t.ink : t.accent, backgroundColor: hl ? t.accent2 : undefined, paddingHorizontal: hl ? 3 : 0 }}>{title}</Text>
          <Text style={{ alignSelf: 'flex-start', paddingHorizontal: 7, paddingVertical: 1.5, borderRadius: 8, fontSize: 8, fontWeight: 600, fontFamily: 'PlexMono', backgroundColor: t.soft, color: t.accent }}>{d.number}</Text>
        </View>
        <View style={{ flexDirection: 'row' }}>
          <View style={{ marginRight: 9 }}>{sender(false, 'right')}</View>
          <Monogram d={d} logoUrl={logoUrl} />
        </View>
      </View>
    )
  }
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <View style={{ flexDirection: 'row' }}>
        <Monogram d={d} logoUrl={logoUrl} />
        <View style={{ marginLeft: 9 }}>{sender()}</View>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={titleStyle}>{title}</Text>
        <Pill d={d} />
      </View>
    </View>
  )
}

function Items({ d }: { d: DocModel }) {
  const { t } = d
  const head: Style =
    t.tableHead === 'solid' ? { backgroundColor: t.accent, color: '#ffffff' }
    : t.tableHead === 'dark' ? { backgroundColor: t.ink, color: '#ffffff' }
    : t.tableHead === 'soft' ? { backgroundColor: t.soft, color: t.accent }
    : { borderTopWidth: 1, borderBottomWidth: 1, borderColor: t.ink, color: t.ink }
  const py = t.dense ? 3.5 : 6
  const cols = { n: 20, hsn: 60, qty: 34, rate: 72, gst: 40, amt: 80 }
  const hc: Style = { fontSize: 6.5, fontWeight: 600, letterSpacing: 0.6, textTransform: 'uppercase' }
  return (
    <View style={{ marginTop: 18 }}>
      <View style={{ ...head, flexDirection: 'row', paddingVertical: 5, paddingHorizontal: 6 }}>
        <Text style={{ ...hc, width: cols.n }}>#</Text>
        <Text style={{ ...hc, flex: 1 }}>Description</Text>
        {d.showHsn && <Text style={{ ...hc, width: cols.hsn }}>HSN/SAC</Text>}
        <Text style={{ ...hc, width: cols.qty, textAlign: 'right' }}>Qty</Text>
        <Text style={{ ...hc, width: cols.rate, textAlign: 'right' }}>Rate</Text>
        {t.dense && <Text style={{ ...hc, width: cols.gst, textAlign: 'right' }}>GST %</Text>}
        <Text style={{ ...hc, width: cols.amt, textAlign: 'right' }}>Amount</Text>
      </View>
      {d.items.map((it, i) => (
        <View key={it.n} wrap={false} style={{ flexDirection: 'row', paddingVertical: py, paddingHorizontal: 6, borderBottomWidth: 0.75, borderColor: t.line, backgroundColor: t.id === 'retail' && i % 2 ? t.soft : undefined }}>
          <Text style={{ width: cols.n, color: t.muted }}>{it.n}</Text>
          <Text style={{ flex: 1, paddingRight: 8 }}>{it.description}</Text>
          {d.showHsn && <Text style={{ width: cols.hsn, color: t.muted }}>{it.hsn}</Text>}
          <Text style={{ width: cols.qty, textAlign: 'right' }}>{it.qty}</Text>
          <Text style={{ width: cols.rate, textAlign: 'right' }}>{it.rate}</Text>
          {t.dense && <Text style={{ width: cols.gst, textAlign: 'right', color: t.muted }}>{d.rateLabel}</Text>}
          <Text style={{ width: cols.amt, textAlign: 'right', fontWeight: 500 }}>{it.amount}</Text>
        </View>
      ))}
    </View>
  )
}

function Totals({ d }: { d: DocModel }) {
  const { t } = d
  const row = (k: string, v: string, strong?: boolean) => (
    <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 1.5 }}>
      <Text style={{ color: strong ? t.ink : t.muted, fontWeight: strong ? 600 : 400 }}>{k}</Text>
      <Text style={{ fontWeight: strong ? 600 : 400 }}>{v}</Text>
    </View>
  )
  const uv = t.id === 'ultraviolet-press' && t.accent2
  const box: Style =
    t.totalBox === 'solid' ? { backgroundColor: uv ? t.accent2 : t.accent, color: uv ? t.ink : '#ffffff', borderRadius: 4, paddingHorizontal: 8, paddingVertical: 6 }
    : t.totalBox === 'soft' ? { backgroundColor: t.soft, color: t.accent, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 6 }
    : { borderTopWidth: 1, borderBottomWidth: 1, borderColor: t.ink, paddingVertical: 5 }
  return (
    <View style={{ width: 190 }}>
      {row('Subtotal', d.subtotal)}
      {d.discount && row(d.discount.label, d.discount.value)}
      {d.taxes.map((x) => row(x.label, x.value))}
      <View style={{ ...box, flexDirection: 'row', justifyContent: 'space-between', marginTop: 4, fontSize: 10.5, fontWeight: 700 }}>
        <Text>{d.totalLabel}</Text>
        <Text>{d.total}</Text>
      </View>
      {d.after.length > 0 && (
        <View style={{ marginTop: 4 }}>
          {d.after.map((r) => <View key={r.label}>{row(r.label, r.value, r.strong)}</View>)}
        </View>
      )}
    </View>
  )
}

function Hsn({ d }: { d: DocModel }) {
  const { t } = d
  const intra = d.taxes.length === 2
  const heads = ['HSN/SAC', 'Rate', 'Taxable value', ...(intra ? ['CGST', 'SGST'] : ['IGST']), 'Total tax']
  const cell = (c: string, i: number, bold?: boolean) => (
    <Text key={i} style={{ flex: i === 0 ? 1.4 : 1, textAlign: i === 0 ? 'left' : 'right', fontWeight: bold ? 600 : 400 }}>{c}</Text>
  )
  return (
    <View style={{ marginTop: 16, fontSize: 7.5 }} wrap={false}>
      <View style={{ flexDirection: 'row', backgroundColor: t.soft, paddingVertical: 4, paddingHorizontal: 6 }}>{heads.map((h, i) => cell(h, i, true))}</View>
      {d.hsnRows!.map((r) => {
        const c = Math.floor(r.tax / 2)
        const vals = [r.hsn, d.rateLabel, r.taxableText, ...(intra ? [d.m(c), d.m(r.tax - c)] : [r.taxText]), r.taxText]
        return <View key={r.hsn} style={{ flexDirection: 'row', paddingVertical: 3, paddingHorizontal: 6, borderBottomWidth: 0.75, borderColor: t.line }}>{vals.map((v, i) => cell(v, i))}</View>
      })}
    </View>
  )
}

function Decoration({ t }: { t: InvoiceTemplate }) {
  const H = 841.89
  const fixedAbs = (s: Style): Style => ({ position: 'absolute', ...s })
  switch (t.deco) {
    case 'wave':
      return (
        <View fixed style={fixedAbs({ top: 0, left: 0 })}>
          <Svg width={W} height={H}>
            <Path d={`M${W - 300} 0 H${W} V52 C${W - 52} 30 ${W - 105} 8 ${W - 300} 0Z`} fill={t.soft} />
            <Path d={`M${W - 160} 0 H${W} V30 C${W - 45} 16 ${W - 82} 4 ${W - 160} 0Z`} fill={t.accent} />
            <Path d={`M0 ${H} V${H - 46} C70 ${H - 20} 150 ${H - 6} 270 ${H}Z`} fill={t.soft} />
          </Svg>
        </View>
      )
    case 'leaf':
      return (
        <View fixed style={fixedAbs({ bottom: 18, right: 18 })}>
          <Svg width={80} height={80} viewBox="0 0 120 120">
            <Path d="M100 110 C100 60 70 30 20 20 C30 70 60 100 100 110Z" fill={t.soft} />
            <Path d="M110 100 C112 70 100 50 80 40 C82 70 92 88 110 100Z" fill={t.accent} />
          </Svg>
        </View>
      )
    case 'stripes':
      return (
        <View fixed style={fixedAbs({ bottom: 0, left: 0 })}>
          <Svg width={W} height={10}>
            {Array.from({ length: 64 }, (_, i) => <Path key={i} d={`M${i * 14} 10 L${i * 14 + 7} 0 L${i * 14 + 14} 0 L${i * 14 + 7} 10Z`} fill={t.accent} />)}
          </Svg>
        </View>
      )
    case 'corner':
      return (
        <View fixed style={fixedAbs({ top: 0, left: 0 })}>
          <Svg width={W} height={H}>
            <Circle cx={W} cy={0} r={78} fill={t.accent} />
            <Circle cx={0} cy={H} r={56} fill={t.soft} />
          </Svg>
        </View>
      )
    case 'top-bar':
      return <View fixed style={fixedAbs({ top: 0, left: 0, right: 0, height: 6, backgroundColor: t.accent })} />
    case 'gradient-bar':
      return (
        <View fixed style={fixedAbs({ top: 0, left: 0 })}>
          <Svg width={W} height={H}>
            <Defs><LinearGradient id="gb" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={t.accent} /><Stop offset="1" stopColor={t.accent2 ?? t.soft} /></LinearGradient></Defs>
            <Rect x="0" y="0" width={W} height={6} fill="url(#gb)" />
            <Rect x="0" y={H - 6} width={W} height={6} fill="url(#gb)" />
          </Svg>
        </View>
      )
    case 'frame':
      return (
        <>
          <View fixed style={fixedAbs({ top: 10, left: 10, right: 10, bottom: 10, borderWidth: 1.2, borderColor: t.accent2 ?? t.accent })} />
          <View fixed style={fixedAbs({ top: 14, left: 14, right: 14, bottom: 14, borderWidth: 0.4, borderColor: t.accent2 ?? t.accent })} />
        </>
      )
    case 'ribbon':
      return (
        <View fixed style={fixedAbs({ top: 0, right: 0 })}>
          <Svg width={100} height={100} viewBox="0 0 140 140">
            <Path d="M40 0 H70 L140 70 V100Z" fill={t.accent} />
            <Path d="M80 0 H100 L140 40 V60Z" fill={t.accent2 ?? t.soft} />
          </Svg>
        </View>
      )
    case 'grid':
      return (
        <View fixed style={fixedAbs({ top: 0, left: 0 })}>
          <Svg width={W} height={H}>
            {Array.from({ length: Math.ceil(W / 18) }, (_, i) => <Rect key={`v${i}`} x={i * 18} y={0} width={0.4} height={H} fill={t.line} />)}
            {Array.from({ length: Math.ceil(H / 18) }, (_, i) => <Rect key={`h${i}`} x={0} y={i * 18} width={W} height={0.4} fill={t.line} />)}
          </Svg>
        </View>
      )
    case 'side-bar':
      return <View fixed style={fixedAbs({ top: 0, left: 0, bottom: 0, width: 7, backgroundColor: t.accent })} />
    default:
      return null
  }
}
