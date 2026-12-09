import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Download, ReceiptText } from 'lucide-react'
import { useProfile } from '../auth/AuthProvider'
import { clientService, invoiceService, paymentService } from '../services'
import { useLoad } from '../hooks/useLoad'
import { Button, EmptyState, ErrorNotice, PageHeader, Skeleton, TableSkeleton } from '../components/ui'
import { useToast } from '../components/ui/Toast'
import { InvoiceDocument } from '../components/invoices/InvoiceDocument'
import { downloadDocPdf, receiptDoc } from '../components/invoices/otherDocs'
import { Pill, td, th } from '../components/docs/shared'
import { formatMoney } from '../lib/money'
import { formatDate } from '../lib/dates'
import { PAYMENT_METHODS } from '../lib/status'
import { logoUrl } from '../lib/supabase'

/** Every recorded payment is a numbered receipt; voided ones stay listed, marked void. */
export function ReceiptsPage() {
  const { data, error, reload } = useLoad(async () => {
    const [payments, invoices] = await Promise.all([paymentService.listAll(), invoiceService.list()])
    const byId = new Map(invoices.map((i) => [i.id, i]))
    return payments
      .filter((p) => byId.has(p.invoice_id))
      .map((p) => ({ p, inv: byId.get(p.invoice_id)! }))
      .sort((a, b) => b.p.paid_on.localeCompare(a.p.paid_on) || (b.p.receipt_number ?? '').localeCompare(a.p.receipt_number ?? ''))
  })

  return (
    <>
      <PageHeader title="Payment receipts" meta="A numbered receipt for every payment you record against an invoice. Download one to send the client proof of payment." />
      {error && !data ? (
        <ErrorNotice message={error} onRetry={reload} />
      ) : !data ? (
        <TableSkeleton />
      ) : data.length === 0 ? (
        <EmptyState icon={<ReceiptText className="size-6" />} title="No payment receipts yet" body="Record a payment on an invoice and its receipt appears here automatically." actions={<Button to="/invoices?status=open">Open unpaid invoices</Button>} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-sm">
            <caption className="sr-only">Payment receipts</caption>
            <thead>
              <tr className="border-b-2 border-ink text-left">
                <th scope="col" className={th}>Receipt</th>
                <th scope="col" className={th}>Date</th>
                <th scope="col" className={th}>Client</th>
                <th scope="col" className={th}>Invoice</th>
                <th scope="col" className={th}>Method</th>
                <th scope="col" className="py-2 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody>
              {data.map(({ p, inv }) => (
                <tr key={p.id} className="border-b border-line hover:bg-sunken/60">
                  <td className={td}>
                    <Link to={`/receipts/${p.id}`} className="font-mono font-medium hover:underline">{p.receipt_number || '—'}</Link>
                    {p.voided_at && <Pill tone="danger" className="ml-2">Void</Pill>}
                  </td>
                  <td className={`${td} text-ink-2`}>{formatDate(p.paid_on)}</td>
                  <td className={td}>{inv.client_name}</td>
                  <td className={td}><Link to={`/invoices/${inv.id}`} className="font-mono text-ink-2 hover:underline">{inv.invoice_number}</Link></td>
                  <td className={`${td} text-ink-2`}>{PAYMENT_METHODS[p.method]}</td>
                  <td className={`num py-3 text-right font-medium ${p.voided_at ? 'text-muted line-through' : ''}`}>{formatMoney(p.amount, inv.currency, { cents: true })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

export function ReceiptDetailPage() {
  const { id = '' } = useParams()
  const profile = useProfile()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const { data, error, reload } = useLoad(async () => {
    const p = (await paymentService.listAll()).find((x) => x.id === id)
    if (!p) throw new Error('Receipt not found')
    const inv = await invoiceService.get(p.invoice_id)
    return { p, inv, client: await clientService.get(inv.client_id) }
  }, [id])

  if (error && !data) return <ErrorNotice message={error} onRetry={reload} />
  if (!data) return <div className="space-y-6"><Skeleton className="h-9 w-64" /><Skeleton className="h-[560px]" /></div>
  const { p, inv, client } = data
  const doc = receiptDoc(p, inv, profile, client)
  const logo = logoUrl(profile.logo_path)

  async function pdf() {
    setBusy(true)
    try {
      await downloadDocPdf(doc, logo, `${p.receipt_number || 'receipt'}.pdf`)
    } catch {
      toast('The PDF couldn’t be generated. Try again.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        eyebrow={<Link to="/receipts" className="hover:text-ink">Payment receipts</Link>}
        title={<span className="flex flex-wrap items-center gap-x-4"><span className="font-mono text-[0.8em] tracking-tight">{p.receipt_number}</span>{p.voided_at ? <Pill tone="danger">Void</Pill> : <Pill tone="success">Received</Pill>}</span>}
        meta={<>{formatMoney(p.amount, inv.currency, { cents: true })} from {client.name} against <Link to={`/invoices/${inv.id}`} className="link">{inv.invoice_number}</Link></>}
        actions={<Button variant="primary" icon={<Download className="size-4" />} loading={busy} onClick={pdf}>Download PDF</Button>}
      />
      <div className="max-w-4xl"><InvoiceDocument data={doc} logoUrl={logo} /></div>
    </>
  )
}
