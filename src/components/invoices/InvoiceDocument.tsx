import type { InvoiceDocumentData } from '../../types'
import type { DocOptions } from '../../lib/templates'
import { cx } from '../ui'
import { InvoiceSheet, ScaledSheet } from './InvoiceSheet'

/** The invoice as the client sees it, in its chosen template. Same content and order as the PDF. */
export function InvoiceDocument({ data, logoUrl, className, templateId, options }: { data: InvoiceDocumentData; logoUrl?: string | null; className?: string; templateId?: string | null; options?: Partial<DocOptions> }) {
  return (
    <ScaledSheet zoomable className={cx('rounded-md border border-line bg-surface shadow-[var(--shadow-doc)]', className)}>
      <InvoiceSheet data={data} logoUrl={logoUrl} templateId={templateId} options={options} />
    </ScaledSheet>
  )
}
