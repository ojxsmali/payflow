import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowRightLeft, Check, Copy, Download, FileText, Pencil, Plus, Send, Trash2, X } from 'lucide-react'
import { useProfile } from '../auth/AuthProvider'
import { clientService, quoteService } from '../services'
import { useLoad, invalidate } from '../hooks/useLoad'
import { Button, EmptyState, ErrorNotice, PageHeader, SampleTag, Skeleton, TableSkeleton } from '../components/ui'
import { useToast } from '../components/ui/Toast'
import { InvoiceDocument } from '../components/invoices/InvoiceDocument'
import { downloadDocPdf, quoteDoc } from '../components/invoices/otherDocs'
import { FilterTabs, Pill, td, th } from '../components/docs/shared'
import { MoreMenu } from './InvoiceDetail'
import { formatMoney } from '../lib/money'
import { daysBetween, formatDate, todayIn } from '../lib/dates'
import { humanError } from '../lib/errors'
import { logoUrl } from '../lib/supabase'
import type { QuoteStatus } from '../types'

export const QUOTE_META: Record<QuoteStatus, { label: string; tone: 'muted' | 'accent' | 'success' | 'warning' | 'danger'; help: string }> = {
  draft: { label: 'Draft', tone: 'muted', help: 'Not sent to the client yet.' },
  sent: { label: 'Open', tone: 'accent', help: 'Sent and waiting for the client’s answer.' },
  accepted: { label: 'Accepted', tone: 'success', help: 'The client said yes. Convert it to an invoice.' },
  declined: { label: 'Declined', tone: 'danger', help: 'The client said no.' },
  converted: { label: 'Invoiced', tone: 'success', help: 'Turned into an invoice.' },
  expired: { label: 'Expired', tone: 'warning', help: 'Past its valid-until date without an answer.' },
}

export function QuoteBadge({ status }: { status: QuoteStatus }) {
  return <Pill tone={QUOTE_META[status].tone}>{QUOTE_META[status].label}</Pill>
}

type Filter = 'all' | 'open' | 'accepted' | 'declined' | 'converted' | 'expired'

export function QuotesPage() {
  const { data, error, reload } = useLoad(() => quoteService.list())
  const [filter, setFilter] = useState<Filter>('all')
  const quotes = data ?? []
  const match = (s: QuoteStatus, f: Filter) => f === 'all' || (f === 'open' ? s === 'draft' || s === 'sent' : s === f)
  const rows = useMemo(() => quotes.filter((q) => match(q.status, filter)), [quotes, filter])
  const tabs: { value: Filter; label: string }[] = [
    { value: 'all', label: 'All' }, { value: 'open', label: 'Open' }, { value: 'accepted', label: 'Accepted' },
    { value: 'declined', label: 'Declined' }, { value: 'converted', label: 'Invoiced' }, { value: 'expired', label: 'Expired' },
  ]

  return (
    <>
      <PageHeader
        title="Quotations"
        meta="Price quotes with a validity date. Convert an accepted quote into an invoice in one click."
        actions={<Button variant="primary" to="/quotes/new" icon={<Plus className="size-4" />}>New quotation</Button>}
      />
      <FilterTabs id="quotes" value={filter} onChange={setFilter} tabs={tabs.map((t) => ({ ...t, count: data ? quotes.filter((q) => match(q.status, t.value)).length : undefined }))} />
      {error && !data ? (
        <ErrorNotice message={error} onRetry={reload} />
      ) : !data ? (
        <TableSkeleton />
      ) : quotes.length === 0 ? (
        <EmptyState icon={<FileText className="size-6" />} title="No quotations yet" body="Send a price quote before the work starts. When the client accepts, turn it into an invoice without retyping anything." actions={<Button variant="primary" to="/quotes/new">Create a quotation</Button>} />
      ) : rows.length === 0 ? (
        <EmptyState title="Nothing here" body="No quotations match this filter." actions={<Button onClick={() => setFilter('all')}>Show all</Button>} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-sm">
            <caption className="sr-only">Quotations</caption>
            <thead>
              <tr className="border-b-2 border-ink text-left">
                <th scope="col" className={th}>Number</th>
                <th scope="col" className={th}>Client</th>
                <th scope="col" className={th}>Date</th>
                <th scope="col" className={th}>Valid until</th>
                <th scope="col" className={th}>Status</th>
                <th scope="col" className="py-2 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((q) => (
                <tr key={q.id} className="border-b border-line hover:bg-sunken/60">
                  <td className={td}><Link to={`/quotes/${q.id}`} className="font-mono font-medium hover:underline">{q.quote_number}</Link> {q.is_sample && <SampleTag />}</td>
                  <td className={td}>{q.client_name}</td>
                  <td className={`${td} text-ink-2`}>{formatDate(q.issue_date)}</td>
                  <td className={`${td} text-ink-2`}>{formatDate(q.due_date)}</td>
                  <td className={td}><QuoteBadge status={q.status} /></td>
                  <td className="num py-3 text-right font-medium">{formatMoney(q.total, q.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

export function QuoteDetailPage() {
  const { id = '' } = useParams()
  const profile = useProfile()
  const navigate = useNavigate()
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const { data, error, reload } = useLoad(async () => {
    const [quote, items] = await Promise.all([quoteService.get(id), quoteService.items(id)])
    return { quote, items, client: await clientService.get(quote.client_id) }
  }, [id])

  if (error && !data) return <ErrorNotice message={error.includes('not found') ? 'This quotation doesn’t exist or was deleted.' : error} onRetry={reload} />
  if (!data) return <div className="space-y-6"><Skeleton className="h-9 w-64" /><Skeleton className="h-[560px]" /></div>

  const { quote: q, items, client } = data
  const doc = quoteDoc(q, items, profile, client)
  const logo = logoUrl(profile.logo_path)
  const converted = q.status === 'converted'
  const left = daysBetween(todayIn(profile.timezone), q.due_date)

  async function run(key: string, fn: () => Promise<unknown>, done: string) {
    setBusy(key)
    try {
      await fn()
      invalidate()
      toast(done)
    } catch (e) {
      toast(humanError(e), 'error')
    } finally {
      setBusy(null)
    }
  }

  async function convert() {
    setBusy('convert')
    try {
      const invoiceId = await quoteService.convert(q.id)
      invalidate()
      toast(`${q.quote_number} is now a draft invoice. Check it and send.`)
      navigate(`/invoices/${invoiceId}`)
    } catch (e) {
      toast(humanError(e), 'error')
      setBusy(null)
    }
  }

  return (
    <>
      <PageHeader
        eyebrow={<Link to="/quotes" className="hover:text-ink">Quotations</Link>}
        title={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-mono text-[0.8em] tracking-tight">{q.quote_number}</span>
            <QuoteBadge status={q.status} />
            {q.is_sample && <SampleTag />}
          </span>
        }
        meta={<>For <Link to={`/clients/${client.id}`} className="link">{client.name}</Link> · {formatDate(q.issue_date)}</>}
        actions={
          <>
            {converted ? (
              <Button variant="primary" to={`/invoices/${q.converted_invoice_id}`} icon={<FileText className="size-4" />}>Open invoice</Button>
            ) : (
              <Button variant="primary" icon={<ArrowRightLeft className="size-4" />} loading={busy === 'convert'} disabled={q.status === 'declined'} onClick={convert}>Convert to invoice</Button>
            )}
            <Button icon={<Download className="size-4" />} loading={busy === 'pdf'} onClick={() => run('pdf', () => downloadDocPdf(doc, logo, `${q.quote_number}.pdf`), 'PDF downloaded.')}>PDF</Button>
            <MoreMenu
              items={[
                !converted && { label: 'Edit', icon: Pencil, to: `/quotes/${q.id}/edit` },
                !converted && q.status !== 'sent' && { label: 'Mark as sent', icon: Send, onClick: () => run('s', () => quoteService.setState(q.id, 'sent'), 'Marked as sent.') },
                !converted && q.status !== 'accepted' && { label: 'Mark accepted', icon: Check, onClick: () => run('a', () => quoteService.setState(q.id, 'accepted'), 'Marked accepted.') },
                !converted && q.status !== 'declined' && { label: 'Mark declined', icon: X, onClick: () => run('d', () => quoteService.setState(q.id, 'declined'), 'Marked declined.') },
                { label: 'Duplicate', icon: Copy, onClick: async () => { try { const nid = await quoteService.duplicate(q.id); invalidate(); toast('Copied to a new quotation.'); navigate(`/quotes/${nid}/edit`) } catch (e) { toast(humanError(e), 'error') } } },
                !converted && { label: 'Delete', icon: Trash2, danger: true, onClick: async () => {
                  if (!window.confirm(`Delete ${q.quote_number}? This can’t be undone.`)) return
                  try { await quoteService.remove(q.id); invalidate(); toast('Quotation deleted.'); navigate('/quotes', { replace: true }) } catch (e) { toast(humanError(e), 'error') }
                } },
              ]}
            />
          </>
        }
      />
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="order-2 min-w-0 lg:order-1"><InvoiceDocument data={doc} logoUrl={logo} /></div>
        <aside className="order-1 flex flex-col gap-6 lg:order-2" aria-label="Quotation status">
          <section className="pf-sheet rounded-[14px] p-5">
            <p className="label">Quoted total</p>
            <p className="num pf-wordmark mt-2 text-[1.9rem] leading-none">{formatMoney(q.total, q.currency, { cents: true })}</p>
            <p className="mt-2 text-sm text-muted">{QUOTE_META[q.status].help}</p>
            {(q.status === 'draft' || q.status === 'sent' || q.status === 'accepted') && (
              <p className="mt-1 text-sm text-ink-2">{left > 1 ? `Valid for ${left} more days` : left === 1 ? 'Valid until tomorrow' : 'Valid until today'} · {formatDate(q.due_date)}</p>
            )}
            {q.status === 'expired' && <p className="mt-1 text-sm text-warning">Expired on {formatDate(q.due_date)}. Edit it to give a new date, or convert it anyway.</p>}
            {!converted && q.status !== 'declined' && <Button className="mt-4 w-full" icon={<ArrowRightLeft className="size-4" />} loading={busy === 'convert'} onClick={convert}>Convert to invoice</Button>}
            {q.status === 'declined' && <Button className="mt-4 w-full" icon={<Check className="size-4" />} onClick={() => run('a', () => quoteService.setState(q.id, 'accepted'), 'Marked accepted.')}>Client changed their mind</Button>}
          </section>
          <p className="text-xs leading-relaxed text-muted">Converting copies the client, items, discount, tax and template into a new draft invoice dated today. The quotation is kept as it was.</p>
        </aside>
      </div>
    </>
  )
}
