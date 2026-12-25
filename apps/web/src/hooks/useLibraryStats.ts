import { useQuery } from '@tanstack/react-query';
import { apiGet } from '@/lib/api';
import type { LibraryStats } from '@/lib/types';

export const statsQueryKey = ['library-stats'] as const;

export function useLibraryStats() {
  return useQuery({
    queryKey: statsQueryKey,
    queryFn: () => apiGet<LibraryStats>('/stats'),
    staleTime: 15_000,
    retry: false,
  });
}
