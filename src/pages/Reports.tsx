import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download } from 'lucide-react'
import { useProfile } from '../auth/AuthProvider'
import { clientService, invoiceService, noteService, paymentService } from '../services'
import { useLoad } from '../hooks/useLoad'
import { Button, EmptyState, ErrorNotice, PageHeader, Section, Select, Skeleton, cx } from '../components/ui'
import { RevenueChart } from '../components/charts/RevenueChart'
import { buildReport, dec, fyLabel, fyOf, toCsv, totalTax, type TaxSplit } from '../lib/reports'
import { formatMoney, formatRate } from '../lib/money'
import { formatDate, monthLabel, todayIn } from '../lib/dates'
import { stateLabel } from '../lib/gst'
import { STATUS_META } from '../lib/status'

function downloadCsv(name: string, rows: (string | number)[][]) {
  const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }))
  Object.assign(document.createElement('a'), { href: url, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function ReportsPage() {
  const profile = useProfile()
  const today = todayIn(profile.timezone)
  const { data, error, reload } = useLoad(async () => {
    const [invoices, payments, notes, items, clients] = await Promise.all([invoiceService.list(), paymentService.listAll(), noteService.list(), invoiceService.allItems(), clientService.list()])
    return { invoices, payments, notes, items, clients }
  })
  const years = useMemo(() => {
    const set = new Set([fyOf(today), ...(data?.invoices ?? []).filter((i) => i.status !== 'draft').map((i) => fyOf(i.issue_date))])
    return [...set].sort((a, b) => b - a)
  }, [data, today])
  const [fy, setFy] = useState(fyOf(today))
  const currency = profile.default_currency

  const r = useMemo(() => data && buildReport({ ...data, fromState: profile.state_code ?? '', currency, fy, today }), [data, profile.state_code, currency, fy, today])
  const otherCurrencies = useMemo(() => [...new Set((data?.invoices ?? []).filter((i) => i.currency !== currency && i.status !== 'draft').map((i) => i.currency))], [data, currency])
  const m = (v: number) => formatMoney(v, currency, { cents: true })
  const m0 = (v: number) => formatMoney(v, currency)

  if (error && !data) return <ErrorNotice message={error} onRetry={reload} />

  const tag = fyLabel(fy).replace('FY ', 'FY')
  function exportInvoices() {
    if (!r || !data) return
    const clients = new Map(data.clients.map((c) => [c.id, c]))
    downloadCsv(`sales-register-${tag}.csv`, [
      ['Invoice no', 'Date', 'Client', 'Client GSTIN', 'Place of supply', 'Taxable value', 'Tax', 'Total', 'Credit/debit notes', 'Paid', 'Balance', 'Status'],
      ...r.issued.map((i) => {
        const c = clients.get(i.client_id)
        const pos = i.place_of_supply || c?.state_code || ''
        return [i.invoice_number, i.issue_date, i.client_name, c?.tax_id ?? '', pos ? stateLabel(pos) : '', dec(i.subtotal - i.discount_amount), dec(i.tax_amount), dec(i.total), dec(i.adjustment ?? 0), dec(i.amount_paid), dec(i.balance_due), STATUS_META[i.status].label]
      }),
    ])
  }
  function exportHsn() {
    if (!r) return
    downloadCsv(`hsn-summary-${tag}.csv`, [['HSN/SAC', 'Rate', 'Taxable value', 'Tax', 'Invoices'], ...r.hsn.map((h) => [h.hsn, formatRate(h.rateBp), dec(h.taxable), dec(h.tax), h.invoices])])
  }
  function exportGst() {
    if (!r) return
    downloadCsv(`gst-by-month-${tag}.csv`, [
      ['Month', 'Taxable value', 'CGST', 'SGST', 'IGST', 'Other tax', 'Total tax'],
      ...r.months.map((mo) => [monthLabel(mo.month, true), dec(mo.tax.taxable), dec(mo.tax.cgst), dec(mo.tax.sgst), dec(mo.tax.igst), dec(mo.tax.other), dec(totalTax(mo.tax))]),
    ])
  }

  const empty = r && r.issued.length === 0 && r.outstanding === 0

  return (
    <>
      <PageHeader
        title="Reports & GST"
        meta={`${fyLabel(fy)} (1 Apr ${fy} – 31 Mar ${fy + 1}). Issued invoices in ${currency}, with credit and debit notes netted in the month they were issued.`}
        actions={
          <>
            <Select aria-label="Financial year" value={fy} onChange={(e) => setFy(Number(e.target.value))} className="w-auto">
              {years.map((y) => <option key={y} value={y}>{fyLabel(y)}</option>)}
            </Select>
            <Button icon={<Download className="size-4" />} onClick={exportInvoices} disabled={!r?.issued.length}>Sales register</Button>
            <Button icon={<Download className="size-4" />} onClick={exportHsn} disabled={!r?.hsn.length}>HSN CSV</Button>
          </>
        }
      />
      {otherCurrencies.length > 0 && <p className="-mt-6 mb-6 text-sm text-muted">Invoices in {otherCurrencies.join(', ')} aren’t included — GST returns are filed in {currency}.</p>}

      {!r ? <Skeleton className="h-96" /> : empty ? (
        <EmptyState title={`Nothing issued in ${fyLabel(fy)}`} body="Send an invoice and the GST summary, HSN summary and receivables appear here." actions={<Button variant="primary" to="/invoices/new">Create invoice</Button>} />
      ) : (
        <>
          <dl className="grid grid-cols-2 border-y border-line md:grid-cols-4">
            {[
              { label: 'Invoiced (net of notes)', v: m0(r.invoiced), sub: `${r.issued.length} invoice${r.issued.length === 1 ? '' : 's'}` },
              { label: 'Received', v: m0(r.collected) },
              { label: 'Outstanding now', v: m0(r.outstanding) },
              { label: 'Overdue now', v: m0(r.overdue), danger: r.overdue > 0 },
            ].map((f, i) => (
              <div key={f.label} className={cx('border-line py-4 pr-3', i % 2 === 1 && 'border-l pl-4', i >= 2 && 'border-t md:border-t-0', 'md:border-l md:pl-5 md:first:border-l-0 md:first:pl-0')}>
                <dt className="label">{f.label}</dt>
                <dd className={cx('num pf-wordmark mt-2 text-lg leading-none sm:text-xl xl:text-2xl', f.danger && 'text-danger')}>{f.v}</dd>
                {f.sub && <dd className="text-xs text-muted">{f.sub}</dd>}
              </div>
            ))}
          </dl>

          <Section className="mt-12" title="Month by month">
            <RevenueChart data={r.months.filter((x) => x.month <= today.slice(0, 7)).map((x) => ({ month: x.month, invoiced: Math.max(0, x.invoiced), collected: x.collected }))} currency={currency} height={240} />
          </Section>

          <div className="mt-12 grid grid-cols-[minmax(0,1fr)] gap-12 lg:grid-cols-2">
            <Section title="GST summary (output tax)">
              <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] whitespace-nowrap text-sm">
                <caption className="sr-only">GST summary</caption>
                <thead>
                  <tr className="border-b border-line text-left text-xs text-muted">
                    <th scope="col" className="py-2 pr-3 font-medium"> </th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Invoices</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Credit notes</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Debit notes</th>
                    <th scope="col" className="py-2 text-right font-medium">Net</th>
                  </tr>
                </thead>
                <tbody className="num">
                  {([['Taxable value', 'taxable'], ['CGST', 'cgst'], ['SGST', 'sgst'], ['IGST', 'igst'], ['Other / unsplit', 'other']] as [string, keyof TaxSplit][]).map(([label, k]) => (
                    (k !== 'other' || r.gst.net.other !== 0) && (
                      <tr key={k} className="border-b border-line">
                        <th scope="row" className="py-2 pr-3 text-left font-normal text-ink-2">{label}</th>
                        <td className="py-2 pr-3 text-right">{m(r.gst.invoices[k])}</td>
                        <td className="py-2 pr-3 text-right text-ink-2">{r.gst.credit[k] ? `−${m(r.gst.credit[k])}` : '—'}</td>
                        <td className="py-2 pr-3 text-right text-ink-2">{r.gst.debit[k] ? `+${m(r.gst.debit[k])}` : '—'}</td>
                        <td className="py-2 text-right font-medium">{m(r.gst.net[k])}</td>
                      </tr>
                    )
                  ))}
                  <tr className="border-b-2 border-ink font-semibold">
                    <th scope="row" className="py-2 pr-3 text-left">Total tax</th>
                    <td className="py-2 pr-3 text-right">{m(totalTax(r.gst.invoices))}</td>
                    <td className="py-2 pr-3 text-right">{totalTax(r.gst.credit) ? `−${m(totalTax(r.gst.credit))}` : '—'}</td>
                    <td className="py-2 pr-3 text-right">{totalTax(r.gst.debit) ? `+${m(totalTax(r.gst.debit))}` : '—'}</td>
                    <td className="py-2 text-right">{m(totalTax(r.gst.net))}</td>
                  </tr>
                </tbody>
              </table>
              </div>
              <p className="mt-3 text-sm text-ink-2">{r.issued.length} tax invoice{r.issued.length === 1 ? '' : 's'} ({r.b2b} B2B · {r.b2c} B2C) · {r.notesCount.credit} credit note{r.notesCount.credit === 1 ? '' : 's'} · {r.notesCount.debit} debit note{r.notesCount.debit === 1 ? '' : 's'}</p>
              <p className="mt-2 text-xs leading-relaxed text-muted">For reference while filing. Same state as you ({profile.state_code ? stateLabel(profile.state_code) : 'set it in Settings'}) → CGST + SGST; another state → IGST. Check with your accountant before filing GSTR-1 / GSTR-3B.</p>
            </Section>

            <Section title="GST by month" action={<Button size="sm" variant="ghost" icon={<Download className="size-3.5" />} onClick={exportGst}>CSV</Button>}>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[460px] whitespace-nowrap text-sm">
                  <caption className="sr-only">GST by month</caption>
                  <thead>
                    <tr className="border-b border-line text-left text-xs text-muted">
                      <th scope="col" className="py-2 pr-3 font-medium">Month</th>
                      <th scope="col" className="py-2 pr-3 text-right font-medium">Taxable</th>
                      <th scope="col" className="py-2 pr-3 text-right font-medium">CGST + SGST</th>
                      <th scope="col" className="py-2 pr-3 text-right font-medium">IGST</th>
                      <th scope="col" className="py-2 text-right font-medium">Total tax</th>
                    </tr>
                  </thead>
                  <tbody className="num">
                    {r.months.map((mo) => (
                      <tr key={mo.month} className={cx('border-b border-line', !mo.tax.taxable && 'text-muted')}>
                        <th scope="row" className="py-2 pr-3 text-left font-normal">{monthLabel(mo.month, true)}</th>
                        <td className="py-2 pr-3 text-right">{m0(mo.tax.taxable)}</td>
                        <td className="py-2 pr-3 text-right">{m0(mo.tax.cgst + mo.tax.sgst)}</td>
                        <td className="py-2 pr-3 text-right">{m0(mo.tax.igst)}</td>
                        <td className="py-2 text-right font-medium">{m0(totalTax(mo.tax))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>
          </div>

          <div className="mt-12 grid grid-cols-[minmax(0,1fr)] gap-12 lg:grid-cols-2">
            <Section title="HSN / SAC summary">
              {r.hsn.length === 0 ? <p className="text-sm text-muted">No taxed lines in this year.</p> : (
                <table className="w-full text-sm">
                  <caption className="sr-only">HSN and SAC summary</caption>
                  <thead>
                    <tr className="border-b border-line text-left text-xs text-muted">
                      <th scope="col" className="py-2 pr-3 font-medium">HSN/SAC</th>
                      <th scope="col" className="py-2 pr-3 text-right font-medium">Rate</th>
                      <th scope="col" className="py-2 pr-3 text-right font-medium">Taxable</th>
                      <th scope="col" className="py-2 text-right font-medium">Tax</th>
                    </tr>
                  </thead>
                  <tbody className="num">
                    {r.hsn.map((h) => (
                      <tr key={`${h.hsn}${h.rateBp}`} className="border-b border-line">
                        <th scope="row" className="py-2 pr-3 text-left font-mono font-normal">{h.hsn === '—' ? <span className="font-sans text-muted">No code</span> : h.hsn}</th>
                        <td className="py-2 pr-3 text-right">{formatRate(h.rateBp)}</td>
                        <td className="py-2 pr-3 text-right">{m(h.taxable)}</td>
                        <td className="py-2 text-right">{m(h.tax)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Section>

            <Section title="Receivables by age">
              <ul className="space-y-2.5">
                {r.aging.map((b, i) => {
                  const max = Math.max(1, ...r.aging.map((x) => x.amount))
                  return (
                    <li key={b.label} className="text-sm">
                      <div className="flex justify-between gap-3"><span className="text-ink-2">{b.label} <span className="text-muted">· {b.count}</span></span><span className="num font-medium">{m0(b.amount)}</span></div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-sunken"><div className={cx('h-full rounded-full', i === 0 ? 'bg-accent' : i === 1 ? 'bg-warning' : 'bg-danger')} style={{ width: `${(b.amount / max) * 100}%` }} /></div>
                    </li>
                  )
                })}
              </ul>
              {r.overdueList.length > 0 && (
                <table className="mt-6 w-full text-sm">
                  <caption className="mb-2 text-left text-xs font-semibold text-muted">Overdue invoices</caption>
                  <tbody>
                    {r.overdueList.map((i) => (
                      <tr key={i.id} className="border-b border-line">
                        <td className="py-2 pr-3"><Link to={`/invoices/${i.id}`} className="font-mono hover:underline">{i.invoice_number}</Link></td>
                        <td className="max-w-36 truncate py-2 pr-3 text-ink-2">{i.client_name}</td>
                        <td className="py-2 pr-3 text-xs text-danger">Due {formatDate(i.due_date)}</td>
                        <td className="num py-2 text-right font-medium">{m0(i.balance_due)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Section>
          </div>

          <Section className="mt-12" title="Client-wise">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs text-muted">
                    <th scope="col" className="py-2 pr-3 font-medium">Client</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Invoices</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Invoiced</th>
                    <th scope="col" className="py-2 pr-3 text-right font-medium">Received</th>
                    <th scope="col" className="py-2 text-right font-medium">Outstanding</th>
                  </tr>
                </thead>
                <tbody className="num">
                  {r.clients.map((c) => (
                    <tr key={c.name} className="border-b border-line">
                      <th scope="row" className="py-2 pr-3 text-left font-sans font-normal">{c.name}</th>
                      <td className="py-2 pr-3 text-right">{c.count}</td>
                      <td className="py-2 pr-3 text-right">{m0(c.invoiced)}</td>
                      <td className="py-2 pr-3 text-right">{m0(c.collected)}</td>
                      <td className="py-2 text-right font-medium">{m0(c.outstanding)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        </>
      )}
    </>
  )
}
