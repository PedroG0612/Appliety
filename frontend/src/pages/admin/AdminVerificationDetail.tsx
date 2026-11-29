import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { ArrowLeft, CheckCircle2, FileText, MinusCircle, XCircle } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Alert, Badge, Button, Card, ErrorState, Skeleton, Textarea } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { fileSize, formatDate, timeAgo } from '@/lib/format'
import { VERIFICATION_STATUS } from '@/lib/options'
import type { CompanyPublic, Verification } from '@/types'

interface Comparison {
  razao_social?: { informado: string; oficial: string; similaridade: number; confere: boolean }
  nome_fantasia?: { informado: string; oficial: string; similaridade: number | null; confere: boolean | null }
  municipio?: { informado: string; oficial: string; confere: boolean | null }
  uf?: { informado: string; oficial: string; confere: boolean | null }
  situacao_ativa?: boolean
}
interface AdminVerification extends Verification {
  id: number
  company: CompanyPublic
  representative_name: string
  representative_role: string
  account_email: string
  api_data: Record<string, unknown> & { qsa?: { nome: string; qualificacao: string }[] }
  comparison: Comparison
  qsa_evidence: { matched?: boolean; partner?: string | null; qualificacao?: string | null; similarity?: number }
}

function Check({ ok }: { ok: boolean | null | undefined }) {
  if (ok === null || ok === undefined) return <MinusCircle className="size-4 text-subtle" aria-label="Não comparável" />
  return ok ? <CheckCircle2 className="size-4 text-success" aria-label="Confere" /> : <XCircle className="size-4 text-danger" aria-label="Diverge" />
}

const ACTIONS = [
  { value: 'approve', label: 'Aprovar empresa', variant: 'primary' as const },
  { value: 'request_documents', label: 'Solicitar documentos', variant: 'outline' as const },
  { value: 'reject', label: 'Rejeitar', variant: 'danger' as const },
]

export default function AdminVerificationDetail() {
  const id = Number(useParams().id)
  const qc = useQueryClient()
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [action, setAction] = useState('')
  const v = useQuery({ queryKey: ['admin', 'verification', id], queryFn: () => api.get<AdminVerification>(`/admin/verifications/${id}/`) })
  const decide = useMutation({
    mutationFn: () => api.post<AdminVerification>(`/admin/verifications/${id}/decide/`, { action, reason }),
    onSuccess: (d) => { qc.setQueryData(['admin', 'verification', id], d); void qc.invalidateQueries({ queryKey: ['admin', 'verifications'] }); setReason(''); setAction(''); toast.show('Decisão registrada e empresa notificada.') },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  const openDoc = useMutation({
    mutationFn: (docId: number) => api.get<{ url: string }>(`/verification-documents/${docId}/url/`),
    onSuccess: (r) => window.open(r.url, '_blank', 'noopener,noreferrer'),
  })
  if (v.isPending) return <Skeleton className="h-96 rounded-[18px]" />
  if (v.isError) return <Card><ErrorState onRetry={() => v.refetch()} /></Card>
  const d = v.data
  const c = d.company
  const cmp = d.comparison
  const st = VERIFICATION_STATUS[d.status]
  return (
    <div className="flex flex-col gap-4">
      <Link to="/admin/verificacoes" className="flex items-center gap-1.5 text-sm font-medium text-brand"><ArrowLeft className="size-4" /> Verificações</Link>
      <Card className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-ink">{c.name}</h1>
            <p className="text-sm text-muted">{c.legal_name} · CNPJ {c.cnpj}</p>
            <p className="mt-1 text-sm text-ink-soft">Representante: <strong>{d.representative_name}</strong>{d.representative_role && ` (${d.representative_role})`} · conta {d.account_email}</p>
          </div>
          <div className="flex flex-col items-end gap-1.5">
            <Badge tone={st.tone}>{st.label}</Badge>
            {c.is_demo && <Badge tone="muted">Empresa fictícia de demonstração</Badge>}
          </div>
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card className="p-5">
          <h2 className="font-bold text-ink">Consulta BrasilAPI</h2>
          <p className="mt-1 text-sm text-ink-soft">{d.automated_summary || 'Sem consulta registrada.'}</p>
          {d.api_status === 'OK' && (
            <>
              <table className="mt-3 w-full text-sm">
                <thead className="text-left text-xs uppercase text-muted"><tr><th className="py-1.5">Campo</th><th>Informado</th><th>Oficial</th><th className="w-8" /></tr></thead>
                <tbody className="divide-y divide-line">
                  {([['Razão social', cmp.razao_social], ['Nome fantasia', cmp.nome_fantasia], ['Município', cmp.municipio], ['UF', cmp.uf]] as const).map(([label, row]) => row && (
                    <tr key={label}><td className="py-2 text-muted">{label}</td><td className="pr-2">{row.informado || '—'}</td><td className="pr-2">{row.oficial || '—'}</td><td><Check ok={row.confere} /></td></tr>
                  ))}
                  <tr><td className="py-2 text-muted">Situação</td><td /><td>{String(d.api_data.situacao_cadastral || '—')}</td><td><Check ok={cmp.situacao_ativa} /></td></tr>
                </tbody>
              </table>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-xs text-muted">
                <div><dt>Atividade principal</dt><dd className="text-ink">{String(d.api_data.cnae_fiscal_descricao || '—')}</dd></div>
                <div><dt>Início de atividade</dt><dd className="text-ink">{String(d.api_data.data_inicio_atividade || '—')}</dd></div>
                <div><dt>Porte</dt><dd className="text-ink">{String(d.api_data.porte || '—')}</dd></div>
                <div><dt>Natureza jurídica</dt><dd className="text-ink">{String(d.api_data.natureza_juridica || '—')}</dd></div>
              </dl>
            </>
          )}
        </Card>
        <Card className="p-5">
          <h2 className="font-bold text-ink">Quadro societário (QSA)</h2>
          <Alert tone="warning">Nome no QSA é apenas evidência preliminar — não prova que a pessoa pode representar a empresa.</Alert>
          {d.qsa_evidence.matched !== undefined && (
            <p className={clsx('mt-3 text-sm font-semibold', d.qsa_evidence.matched ? 'text-success' : 'text-warning')}>
              {d.qsa_evidence.matched
                ? `Representante corresponde a "${d.qsa_evidence.partner}" (${d.qsa_evidence.qualificacao})`
                : `Representante não encontrado no QSA${d.qsa_evidence.partner ? ` (mais próximo: ${d.qsa_evidence.partner}, similaridade ${Math.round((d.qsa_evidence.similarity ?? 0) * 100)}%)` : ''}`}
            </p>
          )}
          <ul className="mt-3 flex flex-col gap-1 text-sm">
            {(d.api_data.qsa ?? []).map((s, i) => <li key={i} className="flex justify-between gap-2 border-b border-line py-1.5"><span className="text-ink">{s.nome}</span><span className="text-xs text-muted">{s.qualificacao}</span></li>)}
            {!d.api_data.qsa?.length && <li className="text-muted">QSA não disponível.</li>}
          </ul>
        </Card>
      </div>

      <Card className="p-5">
        <h2 className="font-bold text-ink">Documentos (privados)</h2>
        {d.documents.length === 0 ? <p className="mt-2 text-sm text-muted">Nenhum documento enviado.</p> : (
          <ul className="mt-3 grid gap-2 md:grid-cols-2">
            {d.documents.map((doc) => (
              <li key={doc.id} className="flex items-center gap-3 rounded-[12px] border border-line px-3 py-2.5">
                <FileText className="size-5 text-brand" />
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-ink">{doc.kind_label}</p><p className="truncate text-xs text-muted">{doc.original_name} · {fileSize(doc.size)} · {formatDate(doc.uploaded_at)}</p></div>
                {doc.is_demo_placeholder && <Badge tone="muted">Fictício</Badge>}
                <Button size="sm" variant="ghost" onClick={() => openDoc.mutate(doc.id)}>Abrir</Button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-muted">Os links são temporários (assinados) e expiram em poucos minutos.</p>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[1fr_1fr]">
        <Card className="p-5">
          <h2 className="font-bold text-ink">Decisão</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {ACTIONS.filter((a) => !(a.value === 'approve' && d.status === 'APROVADA')).map((a) => (
              <Button key={a.value} size="sm" variant={action === a.value ? a.variant : 'outline'} onClick={() => setAction(a.value)}>{a.label}</Button>
            ))}
          </div>
          <Textarea className="mt-3" label="Motivo (registrado no histórico e enviado à empresa)" rows={4} value={reason} onChange={(e) => setReason(e.target.value)} required />
          <Button className="mt-3" disabled={!action || !reason.trim()} loading={decide.isPending} onClick={() => decide.mutate()}>Registrar decisão</Button>
        </Card>
        <Card className="p-5">
          <h2 className="font-bold text-ink">Histórico de análise</h2>
          <ol className="mt-3 flex flex-col gap-3 border-l-2 border-brand-100 pl-4 text-sm">
            {d.reviews.map((r) => (
              <li key={r.id}>
                <p className="font-semibold text-ink">{r.action_label}{r.to_status && r.to_status !== r.from_status && ` → ${VERIFICATION_STATUS[r.to_status]?.label}`}</p>
                <p className="text-xs text-muted">{timeAgo(r.created_at)} · {r.actor_email ?? '—'}</p>
                {r.reason && <p className="text-ink-soft">{r.reason}</p>}
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </div>
  )
}
