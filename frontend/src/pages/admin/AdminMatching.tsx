import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Alert, Button, Card, Input, Skeleton } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'
import { AdminHeader } from './shared'

const LABELS: Record<string, string> = {
  skills: 'Habilidades técnicas', experience: 'Experiência profissional', education: 'Formação e certificações',
  responsibilities: 'Alinhamento de responsabilidades', preferences: 'Preferências do candidato', career: 'Alinhamento de carreira',
}
interface Config { weights: Record<string, number>; defaults: Record<string, number>; min_score_to_recommend: number; min_coverage_to_recommend: number; updated_at: string }

export default function AdminMatching() {
  const qc = useQueryClient()
  const toast = useToast()
  const config = useQuery({ queryKey: ['admin', 'matching'], queryFn: () => api.get<Config>('/admin/matching/') })
  const [w, setW] = useState<Record<string, string>>({})
  const [min, setMin] = useState('')
  const [cov, setCov] = useState('')
  useEffect(() => {
    if (config.data) {
      setW(Object.fromEntries(Object.entries(config.data.weights).map(([k, v]) => [k, String(Math.round(v * 100))])))
      setMin(String(Math.round(config.data.min_score_to_recommend * 100)))
      setCov(String(Math.round(config.data.min_coverage_to_recommend * 100)))
    }
  }, [config.data])
  const total = Object.values(w).reduce((a, b) => a + (Number(b) || 0), 0)
  const save = useMutation({
    mutationFn: (weights: Record<string, number>) => api.put<Config>('/admin/matching/', { weights, min_score_to_recommend: Number(min) / 100, min_coverage_to_recommend: Number(cov) / 100 }),
    onSuccess: (c) => { qc.setQueryData(['admin', 'matching'], c); toast.show('Pesos salvos. Todas as recomendações serão recalculadas em segundo plano.') },
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  if (config.isPending) return <Skeleton className="h-80 rounded-[18px]" />
  return (
    <div>
      <AdminHeader title="Pesos do matching" description="Valores iniciais de projeto — calibre-os com base em testes e feedback." />
      <Card className="flex flex-col gap-4 p-5">
        <Alert tone="info">Os pesos são normalizados para somar 100%. Ao salvar, todas as recomendações são recalculadas automaticamente.</Alert>
        <div className="grid gap-4 sm:grid-cols-2">
          {Object.keys(LABELS).map((k) => (
            <Input key={k} label={`${LABELS[k]} (%)`} type="number" min={0} max={100} value={w[k] ?? ''} onChange={(e) => setW({ ...w, [k]: e.target.value })}
              hint={`Padrão: ${Math.round((config.data?.defaults[k] ?? 0) * 100)}%`} />
          ))}
        </div>
        <p className={total === 100 ? 'text-sm text-success' : 'text-sm text-warning'}>Soma atual: {total}% {total !== 100 && '(será normalizada)'}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Compatibilidade mínima para recomendar (%)" type="number" min={0} max={100} value={min} onChange={(e) => setMin(e.target.value)} />
          <Input label="Cobertura mínima dos critérios (%)" type="number" min={0} max={100} value={cov} onChange={(e) => setCov(e.target.value)}
            hint="Evita recomendar com base em pouca informação do perfil." />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button loading={save.isPending} disabled={total <= 0} onClick={() => save.mutate(Object.fromEntries(Object.entries(w).map(([k, v]) => [k, (Number(v) || 0) / 100])))}>Salvar e recalcular</Button>
          <Button variant="outline" onClick={() => config.data && setW(Object.fromEntries(Object.entries(config.data.defaults).map(([k, v]) => [k, String(Math.round(v * 100))])))}>Restaurar padrão</Button>
        </div>
      </Card>
    </div>
  )
}
