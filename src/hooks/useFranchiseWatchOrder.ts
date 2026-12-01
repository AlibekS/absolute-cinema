import { useQuery } from '@tanstack/react-query';
import { getEffectiveApiKeys } from '../config/api';
import { fetchFranchiseWatchOrder } from '../services/franchise';
import type { MediaDetails } from '../types/media';

interface UseFranchiseWatchOrderParams {
  details?: MediaDetails;
  kpId?: number | null;
  isKpLoading?: boolean;
}

export function useFranchiseWatchOrder({
  details,
  kpId,
  isKpLoading = false,
}: UseFranchiseWatchOrderParams) {
  const effectiveKpId = kpId ?? details?.kpId ?? null;
  const hasKpKey = Boolean(getEffectiveApiKeys().kpApiKey);
  const waitingForKp = hasKpKey && !effectiveKpId && isKpLoading;

  return useQuery({
    queryKey: [
      'franchise-watch-order',
      details?.mediaType ?? '',
      details?.id ?? 0,
      effectiveKpId ?? '',
    ],
    queryFn: () => fetchFranchiseWatchOrder({ details: details!, kpId: effectiveKpId }),
    staleTime: 1000 * 60 * 30, // 30m in-memory, 7d in localStorage
    gcTime: 1000 * 60 * 60,
    retry: 1,
    enabled: Boolean(details) && !waitingForKp,
  });
}
