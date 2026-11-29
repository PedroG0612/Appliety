import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Card, ErrorState, Skeleton } from '@/components/ui'
import { api } from '@/lib/api'
import { APPLICATION_STATUS, JOB_STATUS, VERIFICATION_STATUS } from '@/lib/options'
import { AdminHeader, ExportButtons } from './shared'

interface Stats {
  users: Record<string, number>
  suspended_users: number
  companies_by_verification: Record<string, number>
  jobs_by_status: Record<string, number>
  applications_by_status: Record<string, number>
  posts: number
  open_reports: number
  pending_verifications: number
  signups_last_30_days: { day: string; count: number }[]
}

function Tile({ label, value, to }: { label: string; value: number; to?: string }) {
  const body = <><p className="text-3xl font-bold text-ink">{value}</p><p className="text-sm text-muted">{label}</p></>
  return <Card className="p-4">{to ? <Link to={to} className="block">{body}</Link> : body}</Card>
}

function Breakdown({ title, data, labels }: { title: string; data: Record<string, number>; labels: Record<string, { label: string }> }) {
  const total = Object.values(data).reduce((a, b) => a + b, 0) || 1
  return (
    <Card className="p-4">
      <h2 className="mb-3 font-bold text-ink">{title}</h2>
      <ul className="flex flex-col gap-2 text-sm">
        {Object.entries(labels).map(([k, v]) => (
          <li key={k} className="grid grid-cols-[140px_1fr_40px] items-center gap-2">
            <span className="truncate text-ink-soft">{v.label}</span>
            <span className="h-2 overflow-hidden rounded-full bg-brand-100"><span className="block h-full bg-brand" style={{ width: `${((data[k] ?? 0) / total) * 100}%` }} /></span>
            <span className="text-right font-semibold text-ink">{data[k] ?? 0}</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}

export default function AdminOverview() {
  const stats = useQuery({ queryKey: ['admin', 'stats'], queryFn: () => api.get<Stats>('/admin/stats/') })
  if (stats.isPending) return <Skeleton className="h-96 rounded-[18px]" />
  if (stats.isError) return <Card><ErrorState onRetry={() => stats.refetch()} /></Card>
  const s = stats.data
  const max = Math.max(1, ...s.signups_last_30_days.map((d) => d.count))
  return (
    <div className="flex flex-col gap-4">
      <AdminHeader title="Visão geral" description="Indicadores da plataforma em tempo real." />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Tile label="Candidatos" value={s.users.CANDIDATE ?? 0} to="/admin/usuarios" />
        <Tile label="Empresas" value={s.users.COMPANY ?? 0} to="/admin/usuarios" />
        <Tile label="Verificações pendentes" value={s.pending_verifications} to="/admin/verificacoes" />
        <Tile label="Denúncias abertas" value={s.open_reports} to="/admin/denuncias" />
        <Tile label="Publicações" value={s.posts} />
        <Tile label="Contas suspensas" value={s.suspended_users} to="/admin/usuarios" />
        <Tile label="Vagas publicadas" value={s.jobs_by_status.PUBLICADA ?? 0} to="/admin/vagas" />
        <Tile label="Candidaturas" value={Object.values(s.applications_by_status).reduce((a, b) => a + b, 0)} to="/admin/candidaturas" />
      </div>
      <Card className="p-4">
        <h2 className="mb-3 font-bold text-ink">Novos cadastros (30 dias)</h2>
        {s.signups_last_30_days.length === 0 ? <p className="text-sm text-muted">Sem cadastros no período.</p> : (
          <div className="flex h-32 items-end gap-1" role="img" aria-label="Gráfico de cadastros por dia">
            {s.signups_last_30_days.map((d) => (
              <div key={d.day} className="flex-1 rounded-t bg-brand" style={{ height: `${(d.count / max) * 100}%` }} title={`${d.day}: ${d.count}`} />
            ))}
          </div>
        )}
      </Card>
      <div className="grid gap-4 lg:grid-cols-3">
        <Breakdown title="Empresas por verificação" data={s.companies_by_verification} labels={VERIFICATION_STATUS} />
        <Breakdown title="Vagas por status" data={s.jobs_by_status} labels={JOB_STATUS} />
        <Breakdown title="Candidaturas por etapa" data={s.applications_by_status} labels={APPLICATION_STATUS} />
      </div>
      <Card className="p-4">
        <h2 className="mb-3 font-bold text-ink">Relatórios</h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[['usuarios', 'Usuários'], ['empresas', 'Empresas'], ['verificacoes', 'Verificações'], ['vagas', 'Vagas'], ['candidaturas', 'Candidaturas'], ['denuncias', 'Denúncias']].map(([k, l]) => (
            <li key={k} className="flex items-center justify-between gap-2 rounded-[12px] border border-line px-3 py-2">
              <span className="text-sm font-medium text-ink">{l}</span>
              <span className="flex gap-1.5"><ExportButtons dataset={k} /></span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
