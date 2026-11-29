import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Badge, Button, Select } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { formatDate } from '@/lib/format'
import type { Paginated } from '@/types'
import { AdminHeader, ExportButtons, Table } from './shared'

interface Row {
  id: number
  email: string
  role: string
  name: string
  is_active: boolean
  email_verified: boolean
  date_joined: string
  is_demo: boolean
  suspended_reason: string
}

const ROLES = { CANDIDATE: 'Candidato', COMPANY: 'Empresa', ADMIN: 'Administrador' } as Record<string, string>

export default function AdminUsers() {
  const [q, setQ] = useState('')
  const [search, setSearch] = useState('')
  const [role, setRole] = useState('')
  const [active, setActive] = useState('')
  const [page, setPage] = useState(1)
  const qc = useQueryClient()
  const toast = useToast()
  const users = useQuery({
    queryKey: ['admin', 'users', search, role, active, page],
    queryFn: () => api.get<Paginated<Row>>('/admin/users/', { q: search, role, active, page }),
  })
  const act = useMutation({
    mutationFn: ({ id, action, reason }: { id: number; action: string; reason?: string }) => api.post(`/admin/users/${id}/${action}/`, { reason }),
    onSuccess: () => { toast.show('Conta atualizada.'); void qc.invalidateQueries({ queryKey: ['admin'] }) },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  return (
    <div>
      <AdminHeader title="Usuários" description="Gerencie contas de candidatos e empresas." actions={<ExportButtons dataset="usuarios" />} />
      <form className="card mb-3 flex flex-col gap-2 p-3 sm:flex-row" onSubmit={(e) => { e.preventDefault(); setSearch(q); setPage(1) }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome ou e-mail" aria-label="Buscar usuários" className="h-10 flex-1 rounded-[12px] border border-line px-3 text-sm" />
        <Select aria-label="Perfil" className="sm:w-40" options={Object.entries(ROLES).map(([value, label]) => ({ value, label }))} placeholder="Todos os perfis" value={role} onChange={(e) => { setRole(e.target.value); setPage(1) }} />
        <Select aria-label="Situação" className="sm:w-40" options={[{ value: '1', label: 'Ativos' }, { value: '0', label: 'Suspensos' }]} placeholder="Todas" value={active} onChange={(e) => { setActive(e.target.value); setPage(1) }} />
        <Button type="submit">Buscar</Button>
      </form>
      <Table head={['Usuário', 'Perfil', 'Cadastro', 'Situação', '']} empty={users.data?.results.length === 0}>
        {users.data?.results.map((u) => (
          <tr key={u.id}>
            <td className="px-4 py-3"><p className="font-semibold text-ink">{u.name}</p><p className="text-xs text-muted">{u.email}</p></td>
            <td className="px-4 py-3">{ROLES[u.role]} {u.is_demo && <Badge tone="muted">demo</Badge>}</td>
            <td className="px-4 py-3 text-muted">{formatDate(u.date_joined)}</td>
            <td className="px-4 py-3">
              {u.is_active ? <Badge tone="success">Ativa</Badge> : <Badge tone="danger">Suspensa</Badge>}
              {!u.email_verified && <Badge tone="warning" className="ml-1">e-mail pendente</Badge>}
              {u.suspended_reason && <p className="mt-1 text-xs text-muted">{u.suspended_reason}</p>}
            </td>
            <td className="px-4 py-3 text-right">
              {u.role !== 'ADMIN' && (u.is_active ? (
                <Button size="sm" variant="ghost" className="text-danger" onClick={() => {
                  const reason = window.prompt(`Motivo da suspensão de ${u.email}:`)
                  if (reason?.trim()) act.mutate({ id: u.id, action: 'suspend', reason })
                }}>Suspender</Button>
              ) : <Button size="sm" variant="outline" onClick={() => act.mutate({ id: u.id, action: 'reactivate' })}>Reativar</Button>)}
            </td>
          </tr>
        ))}
      </Table>
      <div className="mt-3 flex justify-end gap-2">
        <Button size="sm" variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</Button>
        <Button size="sm" variant="outline" disabled={!users.data?.next} onClick={() => setPage(page + 1)}>Próxima</Button>
      </div>
    </div>
  )
}
