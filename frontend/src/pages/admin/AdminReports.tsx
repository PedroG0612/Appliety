import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Badge, Button, Card, EmptyState, Tabs } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { timeAgo } from '@/lib/format'
import { AdminHeader, ExportButtons } from './shared'

interface Row {
  id: number
  target_type: 'POST' | 'COMMENT' | 'JOB' | 'USER'
  target_id: number
  reason_label: string
  details: string
  status: string
  created_at: string
  reporter: string | null
  reviewed_by: string | null
  resolution_note: string
  action_taken: string
  target: { exists: boolean; text: string; author: string; hidden: boolean | null }
}
const TYPE = { POST: 'Publicação', COMMENT: 'Comentário', JOB: 'Vaga', USER: 'Usuário' }

export default function AdminReports() {
  const [tab, setTab] = useState('ABERTA')
  const qc = useQueryClient()
  const toast = useToast()
  const reports = useQuery({ queryKey: ['admin', 'reports', tab], queryFn: () => api.get<Row[]>('/admin/reports/', { status: tab }) })
  const resolve = useMutation({
    mutationFn: ({ id, action, note }: { id: number; action: string; note: string }) => api.post(`/admin/reports/${id}/resolve/`, { action, note }),
    onSuccess: () => { toast.show('Denúncia tratada.'); void qc.invalidateQueries({ queryKey: ['admin'] }) },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  const run = (id: number, action: string, ask: string) => {
    const note = window.prompt(ask) ?? null
    if (note !== null) resolve.mutate({ id, action, note })
  }
  return (
    <div>
      <AdminHeader title="Denúncias e moderação" actions={<ExportButtons dataset="denuncias" />} />
      <div className="card mb-3 px-2"><Tabs value={tab} onChange={setTab} tabs={[{ value: 'ABERTA', label: 'Abertas' }, { value: 'RESOLVIDA', label: 'Resolvidas' }, { value: 'DESCARTADA', label: 'Descartadas' }]} /></div>
      <div className="flex flex-col gap-3">
        {reports.data?.length === 0 && <Card><EmptyState title="Nenhuma denúncia aqui" /></Card>}
        {reports.data?.map((r) => (
          <Card key={r.id} className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm"><Badge tone="info">{TYPE[r.target_type]}</Badge> <span className="ml-1 font-semibold text-ink">{r.reason_label}</span> <span className="text-muted">· {timeAgo(r.created_at)} · por {r.reporter ?? 'conta removida'}</span></p>
              {r.target.hidden && <Badge tone="danger">Já oculto/suspenso</Badge>}
            </div>
            <blockquote className="mt-2 rounded-[12px] bg-canvas p-3 text-sm text-ink-soft">
              {r.target.exists ? <><span className="font-semibold text-ink">{r.target.author}:</span> {r.target.text}</> : 'O conteúdo não existe mais.'}
            </blockquote>
            {r.details && <p className="mt-2 text-sm text-muted">Detalhes: {r.details}</p>}
            {r.status === 'ABERTA' ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {r.target_type !== 'USER' && <Button size="sm" onClick={() => run(r.id, 'hide_content', 'Observação (opcional):')}>{r.target_type === 'JOB' ? 'Remover vaga' : 'Ocultar conteúdo'}</Button>}
                <Button size="sm" variant="danger" onClick={() => run(r.id, 'suspend_user', 'Motivo da suspensão do autor:')}>Suspender autor</Button>
                <Button size="sm" variant="outline" onClick={() => run(r.id, 'dismiss', 'Motivo para descartar (opcional):')}>Descartar</Button>
              </div>
            ) : (
              <p className="mt-2 text-xs text-muted">Ação: {r.action_taken} · {r.reviewed_by}{r.resolution_note && ` · ${r.resolution_note}`}</p>
            )}
          </Card>
        ))}
      </div>
    </div>
  )
}
