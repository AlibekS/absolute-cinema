import { useQuery } from '@tanstack/react-query';
import { fetchExternalRatings } from '../services/ratings';
import type { MediaType } from '../types/media';

interface UseExternalRatingsParams {
  mediaType: MediaType;
  tmdbId: number;
  imdbId?: string | null;
  title?: string;
  originalTitle?: string;
  year?: string;
  tmdbRating?: number | null;
  fallbackImdbRating?: number | null;
  fallbackKpRating?: number | null;
  fallbackKpId?: number | null;
  enabled?: boolean;
}

export function useExternalRatings(params: UseExternalRatingsParams) {
  return useQuery({
    queryKey: ['external-ratings', params.mediaType, params.tmdbId, params.imdbId ?? ''],
    queryFn: () => fetchExternalRatings(params),
    staleTime: 1000 * 60 * 60 * 24, // 24h in-memory, 7d in localStorage
    gcTime: 1000 * 60 * 60 * 24,
    enabled: params.enabled ?? true,
  });
}
