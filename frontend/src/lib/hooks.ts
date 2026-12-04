import { useQuery } from '@tanstack/react-query'
import type { CandidateOwn, JobDetail, LinkedInStatus } from '@/types'
import { api } from './api'

export const MY_PROFILE_KEY = ['profile', 'me'] as const

/** The logged-in candidate's own profile (single cache entry shared by all pages). */
export function useMyCandidateProfile(enabled = true) {
  return useQuery({ queryKey: MY_PROFILE_KEY, queryFn: () => api.get<CandidateOwn>('/profiles/me/'), enabled })
}

export function useJobDetail(id: number | null) {
  return useQuery({ queryKey: ['job', id], queryFn: () => api.get<JobDetail>(`/jobs/${id}/`), enabled: id !== null })
}

export const LINKEDIN_KEY = ['linkedin'] as const

/** Whether the user's LinkedIn account is connected (for sharing feed posts there too). */
export function useLinkedInStatus(enabled = true) {
  return useQuery({ queryKey: LINKEDIN_KEY, queryFn: () => api.get<LinkedInStatus>('/linkedin/'), enabled, staleTime: 60_000 })
}
