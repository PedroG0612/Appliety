import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FileText, RefreshCw, ShieldCheck, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ME_KEY } from '@/auth/AuthContext'
import { Alert, Badge, Button, Card, ErrorState, Select, Skeleton } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { fileSize, timeAgo } from '@/lib/format'
import { VERIFICATION_DOCUMENT_KINDS, VERIFICATION_STATUS } from '@/lib/options'
import type { Verification } from '@/types'

const STATUS_TEXT: Record<string, string> = {
  PENDENTE: 'Recebemos o cadastro. A análise depende da consulta automática e/ou de um administrador.',
  EM_ANALISE: 'Um administrador está analisando os dados da empresa.',
  APROVADA: 'Sua empresa foi verificada por um administrador. O selo aparece no perfil e nas vagas.',
  REJEITADA: 'A verificação foi rejeitada. Veja o motivo no histórico; você pode enviar novos documentos.',
  NECESSITA_DOCUMENTOS: 'Precisamos de documentos para concluir a verificação.',
}

export default function CompanyVerificationPage() {
  const [params] = useSearchParams()
  const qc = useQueryClient()
  const toast = useToast()
  const input = useRef<HTMLInputElement>(null)
  const [kind, setKind] = useState('')
  const v = useQuery({ queryKey: ['verification', 'me'], queryFn: () => api.get<Verification>('/companies/me/verification/') })
  const onUpdated = (data: Verification) => {
    qc.setQueryData(['verification', 'me'], data)
    void qc.invalidateQueries({ queryKey: ME_KEY })
  }
  const upload = useMutation({
    mutationFn: (file: File) => { const f = new FormData(); f.append('file', file); f.append('kind', kind); return api.post<Verification>('/companies/me/verification/documents/', f) },
    onSuccess: (d) => { onUpdated(d); setKind(''); toast.show('Documento enviado para análise.') },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  const retry = useMutation({
    mutationFn: () => api.post<Verification>('/companies/me/verification/retry/'),
    onSuccess: (d) => { onUpdated(d); toast.show('Consulta refeita.') },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  const openDoc = useMutation({
    mutationFn: (id: number) => api.get<{ url: string }>(`/verification-documents/${id}/url/`),
    onSuccess: (r) => window.open(r.url, '_blank', 'noopener,noreferrer'),
  })
  if (v.isPending) return <div className="mx-auto max-w-3xl"><Skeleton className="h-64 rounded-[18px]" /></div>
  if (v.isError) return <Card className="mx-auto max-w-3xl"><ErrorState onRetry={() => v.refetch()} /></Card>
  const data = v.data
  const st = VERIFICATION_STATUS[data.status]
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      {params.get('bemvindo') && <Alert tone="success" title="Empresa cadastrada!">Confirme seu e-mail e acompanhe aqui a verificação. Enquanto isso, você já pode completar o perfil e criar vagas.</Alert>}
      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="flex items-center gap-2 text-2xl font-bold text-ink"><ShieldCheck className="size-6 text-brand" /> Verificação da empresa</h1>
          <Badge tone={st.tone}>{st.label}</Badge>
        </div>
        <p className="mt-2 text-[15px] text-ink-soft">{STATUS_TEXT[data.status]}</p>
        {data.automated_summary && (
          <div className="mt-4 rounded-[14px] bg-surface-alt p-4 text-sm">
            <p className="font-semibold text-ink">Consulta automática (BrasilAPI){data.checked_at && ` · ${timeAgo(data.checked_at)}`}</p>
            <p className="mt-1 text-ink-soft">{data.automated_summary}</p>
            {data.api_status === 'UNAVAILABLE' && data.status === 'PENDENTE' && (
              <Button className="mt-3" size="sm" variant="outline" loading={retry.isPending} icon={<RefreshCw className="size-4" />} onClick={() => retry.mutate()}>Consultar novamente</Button>
            )}
          </div>
        )}
        {data.requested_documents_note && data.status === 'NECESSITA_DOCUMENTOS' && (
          <div className="mt-4"><Alert tone="warning" title="Documentos solicitados">{data.requested_documents_note}</Alert></div>
        )}
        <p className="mt-4 text-[13px] text-muted">
          A consulta ao CNPJ e a presença do representante no quadro societário são apenas evidências preliminares. A aprovação é sempre feita por um administrador.
        </p>
      </Card>

      {data.status !== 'APROVADA' && (
        <Card className="p-6">
          <h2 className="text-lg font-bold text-ink">Enviar documento</h2>
          <p className="mt-1 text-sm text-muted">PDF, JPG ou PNG. Os arquivos ficam em armazenamento privado e só são acessados pela equipe de verificação.</p>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
            <Select className="flex-1" label="Tipo de documento" options={VERIFICATION_DOCUMENT_KINDS} placeholder="Selecione" value={kind} onChange={(e) => setKind(e.target.value)} />
            <input ref={input} type="file" accept="application/pdf,image/jpeg,image/png" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate(f); e.target.value = '' }} />
            <Button disabled={!kind} loading={upload.isPending} icon={<Upload className="size-4" />} onClick={() => input.current?.click()}>Escolher arquivo</Button>
          </div>
        </Card>
      )}

      <Card className="p-6">
        <h2 className="text-lg font-bold text-ink">Documentos enviados</h2>
        {data.documents.length === 0 ? <p className="mt-2 text-sm text-muted">Nenhum documento enviado.</p> : (
          <ul className="mt-3 flex flex-col gap-2">
            {data.documents.map((d) => (
              <li key={d.id} className="flex items-center gap-3 rounded-[12px] border border-line px-3 py-2.5">
                <FileText className="size-5 text-brand" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">{d.kind_label}</p>
                  <p className="truncate text-xs text-muted">{d.original_name} · {fileSize(d.size)} · {timeAgo(d.uploaded_at)}</p>
                </div>
                {d.is_demo_placeholder && <Badge tone="muted">Fictício</Badge>}
                <Button size="sm" variant="ghost" onClick={() => openDoc.mutate(d.id)}>Abrir</Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="p-6">
        <h2 className="text-lg font-bold text-ink">Histórico</h2>
        <ol className="mt-3 flex flex-col gap-3 border-l-2 border-brand-100 pl-4">
          {data.reviews.map((r) => (
            <li key={r.id} className="text-sm">
              <p className="font-semibold text-ink">{r.action_label}{r.to_status && r.to_status !== r.from_status && ` → ${VERIFICATION_STATUS[r.to_status]?.label ?? r.to_status}`}</p>
              <p className="text-xs text-muted">{timeAgo(r.created_at)}{r.actor_email && ` · ${r.actor_email}`}</p>
              {r.reason && <p className="mt-0.5 text-ink-soft">{r.reason}</p>}
            </li>
          ))}
        </ol>
      </Card>
    </div>
  )
}
