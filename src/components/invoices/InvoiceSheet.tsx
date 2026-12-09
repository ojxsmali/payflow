// The invoice as an A4 sheet, drawn in any of the templates in lib/templates.ts.
// Same content and order as the PDF (pdf/InvoicePdf.tsx); both read docModel.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import '@fontsource/ibm-plex-sans/400.css'
import '@fontsource/ibm-plex-sans/500.css'
import '@fontsource/ibm-plex-sans/600.css'
import '@fontsource/newsreader/400.css'
import '@fontsource/newsreader/600.css'
import type { InvoiceDocumentData } from '../../types'
import type { DocOptions, InvoiceTemplate } from '../../lib/templates'
import { buildDocModel, type DocModel } from './docModel'

export const A4_W = 794
export const A4_H = 1123

const FONTS = {
  sans: "'IBM Plex Sans', system-ui, sans-serif",
  serif: "'Newsreader', 'IBM Plex Sans', Georgia, serif",
  mono: "'IBM Plex Mono', 'IBM Plex Sans', ui-monospace, monospace",
}

/** Turns a UPI link into a QR image (data URL). The QR library loads on first use. */
export function useQr(text: string | null | undefined) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    if (!text) {
      setUrl(null)
      return
    }
    import('qrcode').then((q) => q.toDataURL(text, { margin: 0, width: 220, errorCorrectionLevel: 'M' })).then((u) => live && setUrl(u)).catch(() => live && setUrl(null))
    return () => {
      live = false
    }
  }, [text])
  return url
}

export function InvoiceSheet({ data, logoUrl, templateId, options }: { data: InvoiceDocumentData; logoUrl?: string | null; templateId?: string | null; options?: Partial<DocOptions> }) {
  const d = buildDocModel(data, templateId, options)
  const qr = useQr(d.upi?.link)
  return <Sheet d={d} logoUrl={logoUrl} qr={qr} />
}

function Sheet({ d, logoUrl, qr }: { d: DocModel; logoUrl?: string | null; qr: string | null }) {
  const { t } = d
  const font = FONTS[t.font]
  const pad = 52
  const label: CSSProperties = { fontSize: 9, fontWeight: 600, letterSpacing: '0.12em', textTransform: 'uppercase', color: t.accent === '#111111' || t.accent === '#1A1A1A' ? t.muted : t.accent }
  const titleText = t.spacedTitle ? d.title.toUpperCase() : d.title.toUpperCase()

  return (
    <article
      aria-label={`${d.title} ${d.number}`}
      style={{ position: 'relative', width: A4_W, minHeight: A4_H, background: t.paper, color: t.ink, fontFamily: font, fontSize: 11, lineHeight: 1.5, padding: `${pad}px ${pad}px 64px`, boxSizing: 'border-box', overflow: 'hidden' }}
    >
      <Decoration t={t} />

      <div style={{ position: 'relative' }}>
        <Header d={d} logoUrl={logoUrl} pad={pad} titleText={titleText} />

        {/* bill to + meta */}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 32, marginTop: 30 }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <p style={label}>{d.toLabel}</p>
            <p style={{ marginTop: 6, fontSize: 13, fontWeight: 600 }}>{d.toName}</p>
            {d.toLines.map((l, i) => <p key={i} style={{ color: t.muted, overflowWrap: 'anywhere' }}>{l}</p>)}
          </div>
          <table style={{ borderCollapse: 'collapse', alignSelf: 'flex-start', fontSize: 10.5 }}>
            <tbody>
              {d.meta.map(([k, v]) => (
                <tr key={k}>
                  <td style={{ color: t.muted, padding: '2px 18px 2px 0' }}>{k}</td>
                  <td style={{ textAlign: 'right', fontWeight: 500, padding: '2px 0' }}>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <ItemsTable d={d} />

        {/* payment + totals */}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 28, marginTop: 22, breakInside: 'avoid' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            {(d.bank.length > 0 || d.upi) && (
              <div style={{ display: 'flex', gap: 18, alignItems: 'flex-start' }}>
                {d.bank.length > 0 && (
                  <div style={{ minWidth: 0 }}>
                    <p style={label}>Payment details</p>
                    <div style={{ marginTop: 6, fontSize: 10, color: t.muted }}>{d.bank.map((b, i) => <p key={i}>{b}</p>)}</div>
                  </div>
                )}
                {d.upi && qr && (
                  <div style={{ textAlign: 'center', flexShrink: 0 }}>
                    <img src={qr} alt={`UPI QR code to pay ${d.upi.id}`} style={{ width: 84, height: 84, display: 'block', padding: 5, background: '#fff', border: `1px solid ${t.line}`, borderRadius: 6 }} />
                    <p style={{ marginTop: 4, fontSize: 8.5, color: t.muted }}>Scan to pay (UPI)</p>
                  </div>
                )}
              </div>
            )}
            {d.words && (
              <div style={{ marginTop: d.bank.length || d.upi ? 16 : 0 }}>
                <p style={label}>Amount in words</p>
                <p style={{ marginTop: 4, fontSize: 10.5, fontWeight: 500 }}>{d.words}</p>
              </div>
            )}
          </div>
          <Totals d={d} />
        </div>

        {d.hsnRows && <HsnTable d={d} />}

        {/* notes, terms, signature */}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 28, marginTop: 28, breakInside: 'avoid' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            {d.notes && (
              <div>
                <p style={label}>Notes</p>
                <p style={{ marginTop: 4, color: t.muted, whiteSpace: 'pre-line' }}>{d.notes}</p>
              </div>
            )}
            {d.terms && (
              <div style={{ marginTop: d.notes ? 14 : 0 }}>
                <p style={label}>Terms &amp; conditions</p>
                <p style={{ marginTop: 4, color: t.muted, whiteSpace: 'pre-line', fontSize: 10 }}>{d.terms}</p>
              </div>
            )}
          </div>
          {d.o.signature && (
            <div style={{ width: 190, alignSelf: 'flex-end', textAlign: 'center' }}>
              <div style={{ height: 40 }} />
              <div style={{ borderTop: `1px solid ${t.ink}`, paddingTop: 6, fontSize: 10, fontWeight: 600 }}>Authorised Signatory</div>
              <p style={{ fontSize: 9, color: t.muted }}>For {d.sender}</p>
            </div>
          )}
        </div>
      </div>

      {d.stamp && (
        <div
          aria-label={d.stamp === 'PAID' ? 'Paid' : 'Cancelled'}
          style={{ position: 'absolute', right: 70, top: 300, transform: 'rotate(-12deg)', border: `3px solid ${d.stamp === 'PAID' ? '#15803D' : '#B91C1C'}`, color: d.stamp === 'PAID' ? '#15803D' : '#B91C1C', padding: '6px 14px', borderRadius: 6, textAlign: 'center', opacity: 0.85, fontFamily: FONTS.sans }}
        >
          <span style={{ display: 'block', fontSize: 30, fontWeight: 600, letterSpacing: '0.08em', lineHeight: 1 }}>{d.stamp}</span>
          <span style={{ display: 'block', fontSize: 8, letterSpacing: '0.18em' }}>{d.stamp === 'PAID' ? 'IN FULL' : 'CANCELLED'}</span>
        </div>
      )}

      <p style={{ position: 'absolute', left: pad, right: pad, bottom: 26, display: 'flex', justifyContent: 'space-between', fontSize: 8.5, color: t.muted }}>
        <span>Thank you for your business.</span>
        <span>{d.sender} · {d.number}</span>
      </p>
    </article>
  )
}

function Monogram({ d, logoUrl, onDark }: { d: DocModel; logoUrl?: string | null; onDark?: boolean }) {
  if (logoUrl) return <img src={logoUrl} alt={d.sender} style={{ maxHeight: 44, maxWidth: 150, objectFit: 'contain', display: 'block' }} />
  const { t } = d
  return (
    <span aria-hidden style={{ display: 'grid', placeItems: 'center', width: 40, height: 40, borderRadius: t.font === 'serif' ? 999 : 8, background: onDark ? 'rgba(255,255,255,0.16)' : t.accent, color: onDark ? (t.bandText ?? '#fff') : '#fff', fontWeight: 600, fontSize: 18, flexShrink: 0 }}>
      {(d.sender.trim()[0] ?? 'P').toUpperCase()}
    </span>
  )
}

function NumberPill({ d, onDark }: { d: DocModel; onDark?: boolean }) {
  const { t } = d
  return (
    <span style={{ display: 'inline-block', marginTop: 6, padding: '2px 10px', borderRadius: 999, fontSize: 10.5, fontWeight: 600, fontFamily: FONTS.mono, background: onDark ? 'rgba(255,255,255,0.16)' : t.soft, color: onDark ? (t.bandText ?? '#fff') : t.accent }}>
      {d.number}
    </span>
  )
}

function Header({ d, logoUrl, pad, titleText }: { d: DocModel; logoUrl?: string | null; pad: number; titleText: string }) {
  const { t } = d
  const titleStyle: CSSProperties = { fontSize: t.spacedTitle ? 22 : 26, fontWeight: t.font === 'serif' ? 600 : 700, letterSpacing: t.spacedTitle ? '0.3em' : '0.01em', lineHeight: 1.1, color: t.accent }
  const senderBlock = (onDark?: boolean, align: 'left' | 'right' | 'center' = 'left') => (
    <div style={{ minWidth: 0, textAlign: align }}>
      <p style={{ fontSize: 15, fontWeight: 600, color: onDark ? (t.bandText ?? '#fff') : t.ink }}>{d.sender}</p>
      {d.tagline && <p style={{ fontSize: 10, color: onDark ? 'rgba(255,255,255,0.75)' : t.muted }}>{d.tagline}</p>}
      <div style={{ marginTop: 4, fontSize: 9.5, color: onDark ? 'rgba(255,255,255,0.82)' : t.muted }}>{d.fromLines.map((l, i) => <p key={i}>{l}</p>)}</div>
    </div>
  )

  if (t.header === 'band') {
    const bg = t.deco === 'gradient-bar' && t.accent2 ? `linear-gradient(110deg, ${t.accent}, ${t.accent2})` : t.accent
    return (
      <div style={{ margin: `-${pad}px -${pad}px 0`, padding: `34px ${pad}px 28px`, background: bg, display: 'flex', justifyContent: 'space-between', gap: 24, alignItems: 'flex-start' }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', minWidth: 0 }}>
          <Monogram d={d} logoUrl={logoUrl} onDark />
          {senderBlock(true)}
        </div>
        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <p style={{ ...titleStyle, color: t.bandText ?? '#fff' }}>{titleText}</p>
          <NumberPill d={d} onDark />
        </div>
      </div>
    )
  }
  if (t.header === 'centered') {
    return (
      <div style={{ textAlign: 'center' }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 8 }}><Monogram d={d} logoUrl={logoUrl} /></div>
        {senderBlock(false, 'center')}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 18 }}>
          <span style={{ flex: 1, height: 1, background: t.accent2 ?? t.line }} />
          <p style={titleStyle}>{titleText}</p>
          <span style={{ flex: 1, height: 1, background: t.accent2 ?? t.line }} />
        </div>
        <NumberPill d={d} />
      </div>
    )
  }
  if (t.header === 'title-left') {
    return (
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 24, alignItems: 'flex-start' }}>
        <div>
          <p style={{ ...titleStyle, fontSize: 34, fontWeight: 800 }}>
            {t.accent2 && t.id === 'ultraviolet-press' ? <span style={{ background: `linear-gradient(transparent 55%, ${t.accent2} 55%)`, color: t.ink }}>{titleText}</span> : titleText}
          </p>
          <NumberPill d={d} />
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', minWidth: 0 }}>
          {senderBlock(false, 'right')}
          <Monogram d={d} logoUrl={logoUrl} />
        </div>
      </div>
    )
  }
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 24, alignItems: 'flex-start' }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', minWidth: 0 }}>
        <Monogram d={d} logoUrl={logoUrl} />
        {senderBlock()}
      </div>
      <div style={{ textAlign: 'right', flexShrink: 0 }}>
        <p style={titleStyle}>{titleText}</p>
        <NumberPill d={d} />
      </div>
    </div>
  )
}

function ItemsTable({ d }: { d: DocModel }) {
  const { t } = d
  const head: CSSProperties =
    t.tableHead === 'solid' ? { background: t.accent, color: '#fff' }
    : t.tableHead === 'dark' ? { background: t.ink, color: '#fff' }
    : t.tableHead === 'soft' ? { background: t.soft, color: t.accent }
    : { borderTop: `1.5px solid ${t.ink}`, borderBottom: `1.5px solid ${t.ink}`, color: t.ink }
  const cell = d.t.dense ? '5px 8px' : '9px 10px'
  const th = (c: ReactNode, right?: boolean, w?: number) => (
    <th style={{ padding: cell, textAlign: right ? 'right' : 'left', fontSize: 9, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', width: w }}>{c}</th>
  )
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 26, fontSize: d.t.dense ? 10 : 10.5 }}>
      <thead>
        <tr style={head}>
          {th('#', false, 30)}
          {th('Description')}
          {d.showHsn && th('HSN/SAC', false, 80)}
          {th('Qty', true, 50)}
          {th('Rate', true, 96)}
          {d.t.dense && th('GST %', true, 56)}
          {th('Amount', true, 104)}
        </tr>
      </thead>
      <tbody>
        {d.items.map((it, i) => (
          <tr key={it.n} style={{ borderBottom: `1px solid ${t.line}`, background: t.id === 'retail' && i % 2 ? t.soft : undefined, breakInside: 'avoid' }}>
            <td style={{ padding: cell, color: t.muted, verticalAlign: 'top' }}>{it.n}</td>
            <td style={{ padding: cell, whiteSpace: 'pre-line', overflowWrap: 'anywhere', verticalAlign: 'top' }}>{it.description}</td>
            {d.showHsn && <td style={{ padding: cell, color: t.muted, verticalAlign: 'top' }}>{it.hsn}</td>}
            <td style={{ padding: cell, textAlign: 'right', verticalAlign: 'top' }}>{it.qty}</td>
            <td style={{ padding: cell, textAlign: 'right', verticalAlign: 'top' }}>{it.rate}</td>
            {d.t.dense && <td style={{ padding: cell, textAlign: 'right', color: t.muted, verticalAlign: 'top' }}>{d.rateLabel}</td>}
            <td style={{ padding: cell, textAlign: 'right', fontWeight: 500, verticalAlign: 'top' }}>{it.amount}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Totals({ d }: { d: DocModel }) {
  const { t } = d
  const row = (k: ReactNode, v: ReactNode, strong?: boolean) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '3px 0', fontWeight: strong ? 600 : 400 }}>
      <span style={{ color: strong ? undefined : t.muted }}>{k}</span>
      <span>{v}</span>
    </div>
  )
  const totalStyle: CSSProperties =
    t.totalBox === 'solid' ? { background: t.id === 'ultraviolet-press' && t.accent2 ? t.accent2 : t.accent, color: t.id === 'ultraviolet-press' ? t.ink : '#fff', borderRadius: 6, padding: '9px 12px' }
    : t.totalBox === 'soft' ? { background: t.soft, color: t.accent, borderRadius: 6, padding: '9px 12px' }
    : { borderTop: `1.5px solid ${t.ink}`, borderBottom: `1.5px solid ${t.ink}`, padding: '8px 0' }
  return (
    <div style={{ width: 260, flexShrink: 0, fontSize: 11 }}>
      {row('Subtotal', d.subtotal)}
      {d.discount && row(d.discount.label, d.discount.value)}
      {d.taxes.map((x) => <div key={x.label}>{row(x.label, x.value)}</div>)}
      <div style={{ ...totalStyle, display: 'flex', justifyContent: 'space-between', marginTop: 6, fontSize: 13.5, fontWeight: 700 }}>
        <span>{d.totalLabel}</span>
        <span>{d.total}</span>
      </div>
      {d.after.length > 0 && (
        <div style={{ marginTop: 6 }}>
          {d.after.map((r) => <div key={r.label}>{row(r.label, r.value, r.strong)}</div>)}
        </div>
      )}
    </div>
  )
}

function HsnTable({ d }: { d: DocModel }) {
  const { t } = d
  const intra = d.taxes.length === 2
  const td = (c: ReactNode, right?: boolean): ReactNode => <td style={{ padding: '4px 8px', textAlign: right ? 'right' : 'left', borderBottom: `1px solid ${t.line}` }}>{c}</td>
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 22, fontSize: 9.5, breakInside: 'avoid' }}>
      <thead>
        <tr style={{ background: t.soft, color: t.ink }}>
          {['HSN/SAC', 'Rate', 'Taxable value', ...(intra ? ['CGST', 'SGST'] : ['IGST']), 'Total tax'].map((h, i) => (
            <th key={h} style={{ padding: '5px 8px', textAlign: i === 0 ? 'left' : 'right', fontWeight: 600 }}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {d.hsnRows!.map((r) => {
          const c = Math.floor(r.tax / 2)
          return (
            <tr key={r.hsn}>
              {td(r.hsn)}
              {td(d.rateLabel, true)}
              {td(r.taxableText, true)}
              {intra ? <>{td(d.m(c), true)}{td(d.m(r.tax - c), true)}</> : td(r.taxText, true)}
              {td(r.taxText, true)}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function Decoration({ t }: { t: InvoiceTemplate }) {
  const abs: CSSProperties = { position: 'absolute', pointerEvents: 'none' }
  switch (t.deco) {
    case 'wave':
      return (
        <>
          <svg aria-hidden viewBox="0 0 400 120" style={{ ...abs, top: 0, right: 0, width: 420 }} preserveAspectRatio="none">
            <path d="M120 0 H400 V70 C330 40 260 10 120 0Z" fill={t.soft} />
            <path d="M200 0 H400 V40 C340 22 290 6 200 0Z" fill={t.accent} />
          </svg>
          <svg aria-hidden viewBox="0 0 400 80" style={{ ...abs, bottom: 0, left: 0, width: 360 }} preserveAspectRatio="none">
            <path d="M0 80 V20 C90 50 200 70 400 80Z" fill={t.soft} />
          </svg>
        </>
      )
    case 'leaf':
      return (
        <svg aria-hidden viewBox="0 0 120 120" style={{ ...abs, bottom: 20, right: 20, width: 110 }}>
          <path d="M100 110 C100 60 70 30 20 20 C30 70 60 100 100 110Z" fill={t.soft} />
          <path d="M100 110 C80 80 55 55 30 35" stroke={t.accent} strokeWidth="2" fill="none" />
          <path d="M110 100 C112 70 100 50 80 40 C82 70 92 88 110 100Z" fill={t.accent} opacity="0.85" />
        </svg>
      )
    case 'stripes':
      return <div aria-hidden style={{ ...abs, left: 0, right: 0, bottom: 0, height: 14, background: `repeating-linear-gradient(135deg, ${t.accent} 0 10px, transparent 10px 20px)`, opacity: 0.9 }} />
    case 'corner':
      return (
        <>
          <div aria-hidden style={{ ...abs, top: -70, right: -70, width: 160, height: 160, borderRadius: '50%', background: t.accent }} />
          <div aria-hidden style={{ ...abs, bottom: -50, left: -50, width: 110, height: 110, borderRadius: '50%', background: t.soft }} />
        </>
      )
    case 'top-bar':
      return <div aria-hidden style={{ ...abs, left: 0, right: 0, top: 0, height: 8, background: t.accent }} />
    case 'gradient-bar': {
      const g = `linear-gradient(90deg, ${t.accent}, ${t.accent2 ?? t.soft})`
      return (
        <>
          <div aria-hidden style={{ ...abs, left: 0, right: 0, top: 0, height: 8, background: g }} />
          <div aria-hidden style={{ ...abs, left: 0, right: 0, bottom: 0, height: 8, background: g }} />
        </>
      )
    }
    case 'frame':
      return (
        <>
          <div aria-hidden style={{ ...abs, inset: 14, border: `1.5px solid ${t.accent2 ?? t.accent}` }} />
          <div aria-hidden style={{ ...abs, inset: 19, border: `0.5px solid ${t.accent2 ?? t.accent}`, opacity: 0.6 }} />
        </>
      )
    case 'ribbon':
      return (
        <svg aria-hidden viewBox="0 0 140 140" style={{ ...abs, top: 0, right: 0, width: 140 }}>
          <path d="M40 0 H70 L140 70 V100Z" fill={t.accent} />
          <path d="M80 0 H100 L140 40 V60Z" fill={t.accent2 ?? t.soft} />
        </svg>
      )
    case 'grid':
      return <div aria-hidden style={{ ...abs, inset: 0, backgroundImage: `linear-gradient(${t.line} 1px, transparent 1px), linear-gradient(90deg, ${t.line} 1px, transparent 1px)`, backgroundSize: '24px 24px', opacity: 0.45 }} />
    case 'side-bar':
      return <div aria-hidden style={{ ...abs, left: 0, top: 0, bottom: 0, width: 10, background: t.accent }} />
    default:
      return null
  }
}

/** Fits the A4 sheet to its container's width (never larger than 100%). */
/** Readable size on phones when zoomed: about 600 px wide, scrolled sideways. */
const ZOOM_SCALE = 0.76

export function ScaledSheet({ children, className, max = 1, zoomable = false }: { children: ReactNode; className?: string; max?: number; zoomable?: boolean }) {
  const outer = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState({ scale: 0, h: 0 })
  const [zoom, setZoom] = useState(false)
  useLayoutEffect(() => {
    const o = outer.current
    const i = inner.current
    if (!o || !i) return
    const measure = () => setFit({ scale: Math.min(max, o.clientWidth / A4_W), h: i.offsetHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(o)
    ro.observe(i)
    return () => ro.disconnect()
  }, [max])
  // only worth offering where the fitted sheet is too small to read (phones)
  const canZoom = zoomable && fit.scale > 0 && fit.scale < 0.62
  const scale = canZoom && zoom ? ZOOM_SCALE : fit.scale
  return (
    <div className="relative">
      {canZoom && (
        <button
          type="button"
          onClick={() => setZoom((z) => !z)}
          aria-pressed={zoom}
          className="no-print pf-press mb-2 ml-auto flex items-center gap-1.5 rounded-full border-2 border-ink bg-surface px-3 py-1 text-xs font-bold"
        >
          {zoom ? 'Fit to screen' : 'Zoom to read'}
        </button>
      )}
      <div ref={outer} className={className} style={{ position: 'relative', overflowX: zoom && canZoom ? 'auto' : 'hidden', overflowY: 'hidden' }}>
        <div style={{ width: A4_W * scale || undefined, height: fit.h * scale || undefined }}>
          <div ref={inner} style={{ width: A4_W, transform: `scale(${scale})`, transformOrigin: 'top left', visibility: scale ? 'visible' : 'hidden' }}>
            {children}
          </div>
        </div>
      </div>
    </div>
  )
}
