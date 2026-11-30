import { useMutation } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { Alert, Button, Modal, Select, Textarea } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { REPORT_REASONS } from '@/lib/options'

/** Lets any logged-in user report a post, comment, job or user to the moderators. */
export function ReportButton({ targetType, targetId, label = 'Denunciar', className }: {
  targetType: 'POST' | 'COMMENT' | 'JOB' | 'USER'
  targetId: number
  label?: ReactNode
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [details, setDetails] = useState('')
  const toast = useToast()
  const report = useMutation({
    mutationFn: () => api.post<{ detail: string }>('/reports/', { target_type: targetType, target_id: targetId, reason, details }),
    onSuccess: (r) => {
      toast.show(r.detail)
      setOpen(false)
      setReason('')
      setDetails('')
    },
  })
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className ?? 'inline-flex size-12 items-center justify-center rounded-full text-muted hover:bg-brand-50 hover:text-danger'}
        aria-label="Denunciar" title="Denunciar">
        {label}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Denunciar conteúdo" size="sm"
        footer={<>
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
          <Button variant="danger" disabled={!reason} loading={report.isPending} onClick={() => report.mutate()}>Enviar denúncia</Button>
        </>}>
        <div className="flex flex-col gap-4">
          {report.error && <Alert tone="danger">{(report.error as Error).message}</Alert>}
          <Select label="Motivo" value={reason} onChange={(e) => setReason(e.target.value)} options={REPORT_REASONS} placeholder="Selecione" required />
          <Textarea label="Detalhes (opcional)" value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1000} />
          <p className="text-[13px] text-muted">A moderação analisa cada denúncia. Sua identidade não é revelada a quem foi denunciado.</p>
        </div>
      </Modal>
    </>
  )
}
