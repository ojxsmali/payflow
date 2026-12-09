import { useEffect, useState, type FormEvent } from 'react'
import { Package, Pencil, Plus, Trash2 } from 'lucide-react'
import { productService } from '../services'
import { useLoad } from '../hooks/useLoad'
import { Button, EmptyState, ErrorNotice, Field, Input, PageHeader, TableSkeleton } from '../components/ui'
import { Dialog } from '../components/ui/Dialog'
import { useToast } from '../components/ui/Toast'
import { formatMoney, minorToInput, parseMoney, MAX_UNIT_PRICE } from '../lib/money'
import { humanError } from '../lib/errors'
import type { Product, ProductInput } from '../types'

export function ProductsPage() {
  const { data, error, reload } = useLoad(() => productService.list())
  const toast = useToast()
  const [editing, setEditing] = useState<Product | null | 'new'>(null)

  async function remove(p: Product) {
    if (!window.confirm(`Remove “${p.name}” from your catalog? Invoices that already use it keep their lines.`)) return
    try {
      await productService.remove(p.id)
      reload()
      toast('Removed from your catalog.')
    } catch (e) {
      toast(humanError(e), 'error')
    }
  }

  return (
    <>
      <PageHeader
        title="Products & services"
        meta="Save what you sell once — name, HSN/SAC code and price — then add it to any invoice in one click."
        actions={<Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>Add item</Button>}
      />
      {error && !data ? (
        <ErrorNotice message={error} onRetry={reload} />
      ) : !data ? (
        <TableSkeleton />
      ) : data.length === 0 ? (
        <EmptyState
          icon={<Package className="size-6" />}
          title="Your catalog is empty"
          body="Add the services you bill most often, like “Instagram Reel” or “Website maintenance”, with their HSN/SAC code and usual price."
          actions={<Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>Add your first item</Button>}
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <caption className="sr-only">Products and services</caption>
            <thead>
              <tr className="border-b-2 border-ink text-left">
                <th scope="col" className="py-2 pr-4 font-semibold">Name</th>
                <th scope="col" className="w-28 py-2 pr-4 font-semibold">HSN/SAC</th>
                <th scope="col" className="w-28 py-2 pr-4 font-semibold">Unit</th>
                <th scope="col" className="w-36 py-2 text-right font-semibold">Price</th>
                <th scope="col" className="w-24 py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {data.map((p) => (
                <tr key={p.id} className="border-b border-line align-top">
                  <td className="py-3 pr-4">
                    <p className="font-semibold">{p.name}</p>
                    {p.description && <p className="text-muted">{p.description}</p>}
                  </td>
                  <td className="num py-3 pr-4 text-ink-2">{p.hsn_sac || '—'}</td>
                  <td className="py-3 pr-4 text-ink-2">{p.unit || '—'}</td>
                  <td className="num py-3 text-right font-semibold">{formatMoney(p.unit_price, 'INR')}</td>
                  <td className="py-2 text-right">
                    <button type="button" onClick={() => setEditing(p)} aria-label={`Edit ${p.name}`} className="rounded p-2 text-muted hover:bg-sunken hover:text-ink"><Pencil className="size-4" /></button>
                    <button type="button" onClick={() => remove(p)} aria-label={`Remove ${p.name}`} className="rounded p-2 text-muted hover:bg-sunken hover:text-danger"><Trash2 className="size-4" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ProductDialog
        product={editing === 'new' ? null : editing}
        open={editing !== null}
        onClose={() => setEditing(null)}
        onSaved={(p) => {
          setEditing(null)
          reload()
          toast(`${p.name} saved.`)
        }}
      />
    </>
  )
}

function ProductDialog({ open, product, onClose, onSaved }: { open: boolean; product: Product | null; onClose: () => void; onSaved: (p: Product) => void }) {
  const [f, setF] = useState({ name: '', description: '', hsn_sac: '', unit: '', price: '' })
  const [errs, setErrs] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setF(product ? { name: product.name, description: product.description, hsn_sac: product.hsn_sac, unit: product.unit, price: minorToInput(product.unit_price) } : { name: '', description: '', hsn_sac: '', unit: '', price: '' })
    setErrs({})
    setServerError(null)
  }, [open, product])

  const bind = (k: keyof typeof f) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value })) })

  async function submit(e: FormEvent) {
    e.preventDefault()
    const e2: Record<string, string> = {}
    const price = parseMoney(f.price || '0')
    if (!f.name.trim()) e2.name = 'Give it a name.'
    if (f.hsn_sac.trim() && !/^\d{4,8}$/.test(f.hsn_sac.trim())) e2.hsn_sac = 'HSN/SAC codes are 4–8 digits.'
    if (price === null || price > MAX_UNIT_PRICE) e2.price = 'Enter an amount, like 1500 or 1500.50.'
    setErrs(e2)
    if (Object.keys(e2).length) return
    const input: ProductInput = { name: f.name, description: f.description, hsn_sac: f.hsn_sac, unit: f.unit, unit_price: price! }
    setBusy(true)
    setServerError(null)
    try {
      onSaved(product ? await productService.update(product.id, input) : await productService.create(input))
    } catch (err) {
      setServerError(humanError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={product ? 'Edit item' : 'New product or service'}
      footer={
        <>
          <Button variant="ghost" type="button" onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="product-form" loading={busy}>{product ? 'Save changes' : 'Add to catalog'}</Button>
        </>
      }
    >
      <form id="product-form" onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        {serverError && <p role="alert" className="text-sm text-danger sm:col-span-2">{serverError}</p>}
        <Field label="Name" error={errs.name} className="sm:col-span-2">{({ id, invalid }) => <Input id={id} invalid={invalid} autoFocus maxLength={160} placeholder="Instagram Reel" {...bind('name')} />}</Field>
        <Field label="Description" optional className="sm:col-span-2">{({ id }) => <Input id={id} maxLength={300} placeholder="One 30–60 second reel, 2 revisions" {...bind('description')} />}</Field>
        <Field label="HSN/SAC code" optional hint="Services usually start with 99." error={errs.hsn_sac}>{({ id, describedBy, invalid }) => <Input id={id} inputMode="numeric" aria-describedby={describedBy} invalid={invalid} maxLength={8} placeholder="998361" {...bind('hsn_sac')} />}</Field>
        <Field label="Unit" optional>{({ id }) => <Input id={id} maxLength={20} placeholder="hour, piece, month…" {...bind('unit')} />}</Field>
        <Field label="Price (₹)" error={errs.price}>{({ id, invalid }) => <Input id={id} inputMode="decimal" invalid={invalid} className="num" placeholder="0.00" {...bind('price')} />}</Field>
      </form>
    </Dialog>
  )
}
