import { useMutation } from '@tanstack/react-query'
import { FileText } from 'lucide-react'
import { Button } from '@/components/ui'
import { useToast } from '@/components/ui/toast'
import { api } from '@/lib/api'

/** Opens a candidate CV through a short-lived signed URL issued by Django (authorised server-side). */
export function CvButton({ profileId, label = 'Ver currículo' }: { profileId: number; label?: string }) {
  const toast = useToast()
  const open = useMutation({
    mutationFn: () => api.get<{ url: string }>(`/profiles/${profileId}/cv-url/`),
    onSuccess: (r) => window.open(r.url, '_blank', 'noopener,noreferrer'),
    onError: (e) => toast.show((e as Error).message, 'error'),
  })
  return <Button pill size="sm" variant="outline" icon={<FileText className="size-4" />} loading={open.isPending} onClick={() => open.mutate()}>{label}</Button>
}
