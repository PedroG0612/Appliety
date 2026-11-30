import { useMutation } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { downloadFile } from '@/lib/api'

export function AdminHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-ink">{title}</h1>
        {description && <p className="text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

/** PDF + Excel export buttons for a dataset served by /api/admin/export/<dataset>.<fmt>. */
export function ExportButtons({ dataset }: { dataset: string }) {
  const toast = useToast()
  const dl = useMutation({
    mutationFn: (fmt: 'pdf' | 'xlsx') => downloadFile(`/admin/export/${dataset}.${fmt}`, `appliety-${dataset}.${fmt}`),
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  return (
    <>
      <Button size="sm" variant="outline" icon={<Download className="size-4" />} loading={dl.isPending && dl.variables === 'pdf'} onClick={() => dl.mutate('pdf')}>PDF</Button>
      <Button size="sm" variant="outline" icon={<Download className="size-4" />} loading={dl.isPending && dl.variables === 'xlsx'} onClick={() => dl.mutate('xlsx')}>Excel</Button>
    </>
  )
}

export function Table({ head, children, empty }: { head: string[]; children: ReactNode; empty?: boolean }) {
  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="border-b border-line bg-canvas text-xs uppercase tracking-wide text-muted">
          <tr>{head.map((h) => <th key={h} className="px-4 py-2.5 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
      {empty && <p className="p-6 text-center text-sm text-muted">Nenhum registro encontrado.</p>}
    </div>
  )
}
