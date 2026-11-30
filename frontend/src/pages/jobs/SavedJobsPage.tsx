import { useQuery } from '@tanstack/react-query'
import { Bookmark } from 'lucide-react'
import { JobCard } from '@/components/jobs/JobComponents'
import { ButtonLink, Card, EmptyState, ErrorState, Skeleton } from '@/components/ui'
import { api } from '@/lib/api'
import type { JobListItem, Paginated } from '@/types'

export default function SavedJobsPage() {
  const saved = useQuery({ queryKey: ['jobs', 'saved'], queryFn: () => api.get<Paginated<JobListItem>>('/jobs/saved/', { page_size: 100 }) })
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-4 text-2xl font-bold text-ink">Vagas salvas</h1>
      <Card className="divide-y divide-line overflow-hidden">
        {saved.isPending && <div className="space-y-3 p-4">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-16" />)}</div>}
        {saved.isError && <ErrorState onRetry={() => saved.refetch()} />}
        {saved.data?.results.length === 0 && (
          <EmptyState icon={<Bookmark className="size-6" />} title="Nenhuma vaga salva" description="Salve vagas para comparar e se candidatar depois."
            action={<ButtonLink to="/vagas" size="sm">Buscar vagas</ButtonLink>} />
        )}
        {saved.data?.results.map((job) => <JobCard key={job.id} job={job} href={`/vagas?vaga=${job.id}`} />)}
      </Card>
    </div>
  )
}
