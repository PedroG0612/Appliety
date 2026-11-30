import { useQuery } from '@tanstack/react-query'
import type { CandidateOwn, JobDetail } from '@/types'
import { api } from './api'

export const MY_PROFILE_KEY = ['profile', 'me'] as const

/** The logged-in candidate's own profile (single cache entry shared by all pages). */
export function useMyCandidateProfile(enabled = true) {
  return useQuery({ queryKey: MY_PROFILE_KEY, queryFn: () => api.get<CandidateOwn>('/profiles/me/'), enabled })
}

export function useJobDetail(id: number | null) {
  return useQuery({ queryKey: ['job', id], queryFn: () => api.get<JobDetail>(`/jobs/${id}/`), enabled: id !== null })
}
