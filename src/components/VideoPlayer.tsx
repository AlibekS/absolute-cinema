import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  CalendarClock,
  Check,
  CheckCircle2,
  ExternalLink,
  Film,
  Loader2,
  Maximize2,
  Minimize2,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Server,
  Subtitles,
  Tv,
  Volume2,
  X,
} from 'lucide-react';
import { buildPlayerUrl, PLAYER_BALANCERS } from '../config/players';
import {
  applyEpisodeToRuIframeUrl,
  fetchRuPlayers,
  type RuPlayerSource,
} from '../services/ruPlayers';
import { getBackdropUrl } from '../services/tmdb';
import { makeMediaKey, useUserStore } from '../store/useUserStore';
import type { MediaDetails, WatchStatus } from '../types/media';
import { parsePlayerMessage } from '../utils/playerEvents';
import { formatReleaseDateRu, isUnreleasedMedia } from '../utils/release';

interface VideoPlayerProps {
  details: MediaDetails;
  kpId?: number | null;
  isKpLoading?: boolean;
  imdbRating?: number | null;
  kpRating?: number | null;
  requestedSeason?: { season: number; nonce: number } | null;
}

const VOICEOVER_PRESETS = [
  'HDRezka Studio',
  'Дубляж (РФ)',
  'LostFilm',
  'Кубик в Кубе',
  'AniLibria',
  'Оригинал + RU сабы',
];

const AUTO_WATCH_DELAY_MS = 5000;
const AUTO_WATCH_PLAYBACK_SECONDS = 3;
const AUTO_WATCH_TOAST_MS = 9000;

export function VideoPlayer({
  details,
  kpId,
  isKpLoading = false,
  imdbRating,
  kpRating,
  requestedSeason = null,
}: VideoPlayerProps) {
  const mediaKey = makeMediaKey(details.mediaType, details.id);

  const preferredPlayerId = useUserStore((s) => s.preferredPlayerId);
  const setPreferredPlayerId = useUserStore((s) => s.setPreferredPlayerId);
  const preferredRuSource = useUserStore((s) => s.preferredRuSource);
  const setPreferredRuSource = useUserStore((s) => s.setPreferredRuSource);
  const preferredMirrors = useUserStore((s) => s.preferredMirrors);
  const setPreferredMirror = useUserStore((s) => s.setPreferredMirror);
  const entry = useUserStore((s) => s.entries[mediaKey]);
  const updateProgress = useUserStore((s) => s.updateProgress);
  const markAutoWatching = useUserStore((s) => s.markAutoWatching);
  const setMediaStatus = useUserStore((s) => s.setMediaStatus);

  const initialRequestedSeason =
    details.mediaType === 'tv' && requestedSeason && requestedSeason.season > 0
      ? Math.floor(requestedSeason.season)
      : null;
  const initialSeason = initialRequestedSeason ?? entry?.season ?? 1;
  const initialEpisode =
    initialRequestedSeason !== null && initialRequestedSeason !== (entry?.season ?? 1)
      ? 1
      : entry?.episode ?? 1;

  const [cinemaMode, setCinemaMode] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [season, setSeason] = useState<number>(initialSeason);
  const [episode, setEpisode] = useState<number>(initialEpisode);
  const [iframeSeason, setIframeSeason] = useState<number>(initialSeason);
  const [iframeEpisode, setIframeEpisode] = useState<number>(initialEpisode);
  const [voiceover, setVoiceover] = useState<string>(entry?.voiceover ?? '');
  const [selectedTranslationId, setSelectedTranslationId] = useState<string>('');
  const [selectedTrailerIndex, setSelectedTrailerIndex] = useState<number>(0);
  const [savedToast, setSavedToast] = useState(false);
  const [autoWatchToast, setAutoWatchToast] = useState<{
    previousStatus: WatchStatus | null;
    season: number;
    episode: number;
  } | null>(null);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const autoWatchTimerRef = useRef<number | null>(null);
  const autoWatchToastTimerRef = useRef<number | null>(null);
  const savedToastTimerRef = useRef<number | null>(null);
  const autoWatchSuppressedRef = useRef(false);
  const hasRecordedAutoWatchRef = useRef(false);
  const hasPostMessageApiRef = useRef(false);
  const suppressIframeReloadFromEntryRef = useRef(false);
  const prevMediaKeyRef = useRef<string>(mediaKey);
  const prevSyncMediaKeyRef = useRef<string>(mediaKey);
  const lastAppliedSeasonRequestRef = useRef<string | null>(
    initialRequestedSeason !== null && requestedSeason
      ? `${mediaKey}:${initialRequestedSeason}:${requestedSeason.nonce}`
      : null
  );
  const prevStatusRef = useRef<WatchStatus | null>(entry?.status ?? null);
  const latestProgressRef = useRef({ season, episode, voiceover });
  latestProgressRef.current = { season, episode, voiceover };

  const isUnreleased = isUnreleasedMedia(details);
  const premiereDateLabel = formatReleaseDateRu(details.releaseDate);
  const trailers = details.videos ?? [];
  const activeTrailer = trailers[selectedTrailerIndex] ?? trailers[0] ?? null;

  const effectiveKpId = kpId ?? details.kpId ?? null;

  const mediaPayload = useMemo(
    () => ({
      id: details.id,
      mediaType: details.mediaType,
      title: details.title,
      originalTitle: details.originalTitle,
      posterPath: details.posterPath,
      releaseYear: details.releaseYear,
      imdbRating: imdbRating ?? details.imdbRating,
      kpRating: kpRating ?? details.kpRating,
      tmdbRating: details.voteAverage,
    }),
    [
      details.id,
      details.mediaType,
      details.title,
      details.originalTitle,
      details.posterPath,
      details.releaseYear,
      details.imdbRating,
      details.kpRating,
      details.voteAverage,
      imdbRating,
      kpRating,
    ]
  );

  const clearAutoWatchTimer = useCallback(() => {
    if (autoWatchTimerRef.current !== null) {
      window.clearTimeout(autoWatchTimerRef.current);
      autoWatchTimerRef.current = null;
    }
  }, []);

  const clearAutoWatchToastTimer = useCallback(() => {
    if (autoWatchToastTimerRef.current !== null) {
      window.clearTimeout(autoWatchToastTimerRef.current);
      autoWatchToastTimerRef.current = null;
    }
  }, []);

  // Clean up all timers on unmount
  useEffect(() => {
    return () => {
      clearAutoWatchTimer();
      clearAutoWatchToastTimer();
      if (savedToastTimerRef.current !== null) {
        window.clearTimeout(savedToastTimerRef.current);
      }
    };
  }, [clearAutoWatchTimer, clearAutoWatchToastTimer]);

  // Reset session flags on title switch, and suppress re-adding if the user
  // leaves 'watching' manually (via header dropdown, "Закончил просмотр", or undo).
  useEffect(() => {
    const currentStatus = entry?.status ?? null;
    if (prevMediaKeyRef.current !== mediaKey) {
      prevMediaKeyRef.current = mediaKey;
      autoWatchSuppressedRef.current = false;
      hasRecordedAutoWatchRef.current = false;
      hasPostMessageApiRef.current = false;
      suppressIframeReloadFromEntryRef.current = false;
      prevStatusRef.current = currentStatus;
      setAutoWatchToast(null);
      clearAutoWatchTimer();
      clearAutoWatchToastTimer();
      return;
    }

    if (prevStatusRef.current === 'watching' && currentStatus !== 'watching') {
      autoWatchSuppressedRef.current = true;
      clearAutoWatchTimer();
      clearAutoWatchToastTimer();
      setAutoWatchToast(null);
    }
    prevStatusRef.current = currentStatus;
  }, [mediaKey, entry?.status, clearAutoWatchTimer, clearAutoWatchToastTimer]);

  // Sync local progress controls on title change or when saved entry loads/updates (e.g., cloud sync)
  useEffect(() => {
    if (prevSyncMediaKeyRef.current !== mediaKey) {
      prevSyncMediaKeyRef.current = mediaKey;
      const requestedNum =
        details.mediaType === 'tv' && requestedSeason && requestedSeason.season > 0
          ? Math.floor(requestedSeason.season)
          : null;
      const nextSeason = requestedNum ?? entry?.season ?? 1;
      const nextEpisode =
        requestedNum !== null && requestedNum !== (entry?.season ?? 1)
          ? 1
          : entry?.episode || 1;
      const nextVoiceover = entry?.voiceover || '';
      setSeason(nextSeason);
      setEpisode(nextEpisode);
      setVoiceover(nextVoiceover);
      setIframeSeason(nextSeason);
      setIframeEpisode(nextEpisode);
      suppressIframeReloadFromEntryRef.current = false;
      lastAppliedSeasonRequestRef.current =
        requestedNum !== null && requestedSeason
          ? `${mediaKey}:${requestedNum}:${requestedSeason.nonce}`
          : null;
      return;
    }

    if (!entry) return;

    const nextSeason = entry.season || 1;
    const nextEpisode = entry.episode || 1;
    const nextVoiceover = entry.voiceover || '';

    setSeason(nextSeason);
    setEpisode(nextEpisode);
    setVoiceover(nextVoiceover);

    if (suppressIframeReloadFromEntryRef.current) {
      suppressIframeReloadFromEntryRef.current = false;
    } else {
      setIframeSeason(nextSeason);
      setIframeEpisode(nextEpisode);
    }
  }, [mediaKey, entry?.season, entry?.episode, entry?.voiceover]);

  // Apply explicit season switches requested from WatchOrderSection or URL ?season=N
  useEffect(() => {
    if (details.mediaType !== 'tv' || !requestedSeason || requestedSeason.season <= 0) {
      return;
    }
    const targetSeason = Math.floor(requestedSeason.season);
    const requestKey = `${mediaKey}:${targetSeason}:${requestedSeason.nonce}`;
    if (lastAppliedSeasonRequestRef.current === requestKey) return;
    lastAppliedSeasonRequestRef.current = requestKey;

    const nextEpisode = entry?.season === targetSeason ? entry.episode || 1 : 1;
    setSeason(targetSeason);
    setEpisode(nextEpisode);
    setIframeSeason(targetSeason);
    setIframeEpisode(nextEpisode);
    latestProgressRef.current = {
      ...latestProgressRef.current,
      season: targetSeason,
      episode: nextEpisode,
    };
  }, [details.mediaType, mediaKey, requestedSeason, entry?.season, entry?.episode]);

  // Dub and trailer choices belong to the title, not to saved progress: saving an
  // episode must not switch the player back to the default voiceover.
  useEffect(() => {
    setSelectedTranslationId('');
    setSelectedTrailerIndex(0);
  }, [details.id, details.mediaType]);

  useEffect(() => {
    if (!cinemaMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCinemaMode(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cinemaMode]);

  const activeBalancer = useMemo(() => {
    return PLAYER_BALANCERS.find((b) => b.id === preferredPlayerId) ?? PLAYER_BALANCERS[0];
  }, [preferredPlayerId]);

  const isRuMode = activeBalancer.mode === 'ru-aggregator';
  const canQueryRuPlayers =
    !isUnreleased && isRuMode && (Boolean(effectiveKpId || details.imdbId) || !isKpLoading);

  const {
    data: ruSources = [],
    isLoading: isRuQueryLoading,
    isFetching: isRuFetching,
    refetch: refetchRuPlayers,
  } = useQuery<RuPlayerSource[]>({
    queryKey: [
      'ru-players',
      details.mediaType,
      details.id,
      details.imdbId ?? '',
      effectiveKpId ?? '',
    ],
    queryFn: ({ signal }) =>
      fetchRuPlayers({
        mediaType: details.mediaType,
        kpId: effectiveKpId,
        imdbId: details.imdbId,
        title: details.title,
        originalTitle: details.originalTitle,
        signal,
      }),
    enabled: canQueryRuPlayers,
    staleTime: 1000 * 60 * 15,
    gcTime: 1000 * 60 * 30,
    retry: 1,
    // Keep same-title sources mounted while kpId resolves in the background
    placeholderData: (prev, prevQuery) =>
      prevQuery?.queryKey?.[1] === details.mediaType && prevQuery?.queryKey?.[2] === details.id
        ? prev
        : undefined,
  });

  const isWaitingForRu =
    isRuMode &&
    ruSources.length === 0 &&
    ((!effectiveKpId && !details.imdbId && isKpLoading) || isRuQueryLoading || isRuFetching);

  const activeRuSource = useMemo<RuPlayerSource | null>(() => {
    if (!isRuMode || ruSources.length === 0) return null;
    if (preferredRuSource) {
      const matched = ruSources.find((s) => s.id === preferredRuSource);
      if (matched) return matched;
    }
    return ruSources[0];
  }, [isRuMode, ruSources, preferredRuSource]);

  // Reset selected translation whenever the active RU source changes
  useEffect(() => {
    setSelectedTranslationId('');
  }, [activeRuSource?.id]);

  // Sync iframe target episode whenever user switches balancer/source so the new source opens at the latest episode
  useEffect(() => {
    hasPostMessageApiRef.current = false;
    setIframeSeason(latestProgressRef.current.season);
    setIframeEpisode(latestProgressRef.current.episode);
  }, [activeBalancer.id, activeRuSource?.id]);

  const activeTranslation = useMemo(() => {
    if (!activeRuSource || !activeRuSource.hasSwitchableTranslations || !selectedTranslationId) {
      return null;
    }
    return activeRuSource.translations.find((t) => t.id === selectedTranslationId) ?? null;
  }, [activeRuSource, selectedTranslationId]);

  const activeMirrors = activeBalancer.mirrors ?? [];
  const activeMirror = useMemo(() => {
    if (activeMirrors.length === 0) return null;
    const savedMirrorId = preferredMirrors?.[activeBalancer.id];
    return activeMirrors.find((m) => m.id === savedMirrorId) ?? activeMirrors[0];
  }, [activeBalancer.id, activeMirrors, preferredMirrors]);

  const embedUrl = useMemo(() => {
    if (isRuMode) {
      if (!activeRuSource) return '';
      const rawUrl = activeTranslation?.iframeUrl ?? activeRuSource.iframeUrl;
      return applyEpisodeToRuIframeUrl(
        rawUrl,
        activeRuSource.id,
        details.mediaType,
        iframeSeason,
        iframeEpisode
      );
    }

    return buildPlayerUrl(
      activeBalancer,
      {
        mediaType: details.mediaType,
        tmdbId: details.id,
        imdbId: details.imdbId,
        kpId: effectiveKpId,
        season: iframeSeason,
        episode: iframeEpisode,
      },
      activeMirror?.id
    );
  }, [
    isRuMode,
    activeRuSource,
    activeTranslation,
    activeBalancer,
    activeMirror,
    details.mediaType,
    details.id,
    details.imdbId,
    effectiveKpId,
    iframeSeason,
    iframeEpisode,
  ]);

  const commitAutoWatch = useCallback(() => {
    clearAutoWatchTimer();
    if (isUnreleased || autoWatchSuppressedRef.current || hasRecordedAutoWatchRef.current) {
      return;
    }
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return;
    }

    const { season: curSeason, episode: curEpisode, voiceover: curVoiceover } =
      latestProgressRef.current;
    const result = markAutoWatching(mediaPayload, {
      season: curSeason,
      episode: curEpisode,
      voiceover: curVoiceover || undefined,
    });
    hasRecordedAutoWatchRef.current = true;

    if (result.promoted) {
      setAutoWatchToast({
        previousStatus: result.previousStatus,
        season: curSeason,
        episode: curEpisode,
      });
      clearAutoWatchToastTimer();
      autoWatchToastTimerRef.current = window.setTimeout(() => {
        setAutoWatchToast(null);
      }, AUTO_WATCH_TOAST_MS);
    }
  }, [
    isUnreleased,
    mediaPayload,
    markAutoWatching,
    clearAutoWatchTimer,
    clearAutoWatchToastTimer,
  ]);

  const scheduleAutoWatch = useCallback(() => {
    if (
      isUnreleased ||
      autoWatchSuppressedRef.current ||
      hasRecordedAutoWatchRef.current ||
      autoWatchTimerRef.current !== null
    ) {
      return;
    }
    autoWatchTimerRef.current = window.setTimeout(() => {
      autoWatchTimerRef.current = null;
      commitAutoWatch();
    }, AUTO_WATCH_DELAY_MS);
  }, [isUnreleased, commitAutoWatch]);

  // Hybrid playback & episode detector:
  // 1. Exact postMessage API events (Kodik, PlayerJS, embed wrappers)
  // 2. Fallback focus/click detection on the cross-origin iframe (window.blur + activeElement === iframe)
  useEffect(() => {
    if (isUnreleased || !embedUrl) return;

    let blurCheckTimerId: number | null = null;

    const checkIframeFocus = () => {
      if (
        !hasPostMessageApiRef.current &&
        document.visibilityState !== 'hidden' &&
        iframeRef.current &&
        document.activeElement === iframeRef.current
      ) {
        scheduleAutoWatch();
        return true;
      }
      return false;
    };

    const onWindowBlur = () => {
      if (hasPostMessageApiRef.current) return;
      if (!checkIframeFocus()) {
        if (blurCheckTimerId !== null) {
          window.clearTimeout(blurCheckTimerId);
        }
        blurCheckTimerId = window.setTimeout(() => {
          blurCheckTimerId = null;
          checkIframeFocus();
        }, 0);
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        clearAutoWatchTimer();
      }
    };

    const onWindowMessage = (event: MessageEvent) => {
      const frameWindow = iframeRef.current?.contentWindow;
      if (!frameWindow || event.source !== frameWindow) return;

      const parsed = parsePlayerMessage(event.data);
      if (!parsed) return;

      hasPostMessageApiRef.current = true;

      if (parsed.type === 'play') {
        scheduleAutoWatch();
        return;
      }

      if (parsed.type === 'pause') {
        clearAutoWatchTimer();
        return;
      }

      if (parsed.type === 'timeupdate') {
        if (parsed.seconds >= AUTO_WATCH_PLAYBACK_SECONDS) {
          commitAutoWatch();
        } else if (parsed.seconds > 0) {
          scheduleAutoWatch();
        }
        return;
      }

      if (parsed.type === 'episode' && details.mediaType === 'tv') {
        const current = latestProgressRef.current;
        const nextSeason = parsed.season ?? current.season;
        const nextEpisode = parsed.episode ?? current.episode;
        const nextVoiceover = current.voiceover || parsed.translation || '';
        const episodeChanged = nextSeason !== current.season || nextEpisode !== current.episode;

        // Ignore passive initial-load episode metadata before playback starts unless episode changed
        if (!episodeChanged && !hasRecordedAutoWatchRef.current) {
          return;
        }

        if (episodeChanged || nextVoiceover !== current.voiceover) {
          suppressIframeReloadFromEntryRef.current = true;
          setSeason(nextSeason);
          setEpisode(nextEpisode);
          if (nextVoiceover !== current.voiceover) {
            setVoiceover(nextVoiceover);
          }
          latestProgressRef.current = {
            season: nextSeason,
            episode: nextEpisode,
            voiceover: nextVoiceover,
          };
          updateProgress(mediaPayload, {
            season: nextSeason,
            episode: nextEpisode,
            voiceover: nextVoiceover,
            markWatching: !autoWatchSuppressedRef.current,
          });
        }
      }
    };

    window.addEventListener('message', onWindowMessage);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      if (blurCheckTimerId !== null) {
        window.clearTimeout(blurCheckTimerId);
      }
      window.removeEventListener('message', onWindowMessage);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [
    isUnreleased,
    embedUrl,
    details.mediaType,
    mediaPayload,
    scheduleAutoWatch,
    commitAutoWatch,
    clearAutoWatchTimer,
    updateProgress,
  ]);

  const baseTotalSeasons =
    details.seasons && details.seasons.length > 0
      ? details.seasons.length
      : details.numberOfSeasons ?? 1;
  const totalSeasons = Math.max(
    baseTotalSeasons,
    season,
    entry?.season ?? 1,
    requestedSeason?.season ?? 1
  );

  const currentSeasonEpisodes = useMemo(() => {
    const found = details.seasons?.find((s) => s.seasonNumber === season);
    return found?.episodeCount && found.episodeCount > 0 ? found.episodeCount : 24;
  }, [details.seasons, season]);

  const persistProgress = (nextSeason: number, nextEpisode: number, nextVoiceover: string) => {
    updateProgress(mediaPayload, {
      season: nextSeason,
      episode: nextEpisode,
      voiceover: nextVoiceover,
      markWatching: true,
    });
    setSavedToast(true);
    if (savedToastTimerRef.current !== null) {
      window.clearTimeout(savedToastTimerRef.current);
    }
    savedToastTimerRef.current = window.setTimeout(() => setSavedToast(false), 1800);
  };

  const handleNextEpisode = () => {
    let nextEp = episode + 1;
    let nextSeason = season;
    if (nextEp > currentSeasonEpisodes && season < totalSeasons) {
      nextSeason = season + 1;
      nextEp = 1;
    }
    setSeason(nextSeason);
    setEpisode(nextEp);
    setIframeSeason(nextSeason);
    setIframeEpisode(nextEp);
    persistProgress(nextSeason, nextEp, voiceover);
  };

  const handleUndoAutoWatch = () => {
    if (!autoWatchToast) return;
    autoWatchSuppressedRef.current = true;
    clearAutoWatchTimer();
    clearAutoWatchToastTimer();
    setMediaStatus(mediaPayload, autoWatchToast.previousStatus);
    setAutoWatchToast(null);
  };

  const handleMarkCompleted = () => {
    autoWatchSuppressedRef.current = true;
    clearAutoWatchTimer();
    clearAutoWatchToastTimer();
    setAutoWatchToast(null);
    setMediaStatus(mediaPayload, 'completed');
  };

  const handleRemoveWatching = () => {
    autoWatchSuppressedRef.current = true;
    clearAutoWatchTimer();
    clearAutoWatchToastTimer();
    setAutoWatchToast(null);
    setMediaStatus(mediaPayload, null);
  };

  const handleReload = () => {
    hasPostMessageApiRef.current = false;
    setIframeSeason(latestProgressRef.current.season);
    setIframeEpisode(latestProgressRef.current.episode);
    setReloadNonce((n) => n + 1);
    if (isRuMode) {
      void refetchRuPlayers();
    }
  };

  const origBalancer = PLAYER_BALANCERS.find((b) => b.id === 'orig-vidsrc') ?? PLAYER_BALANCERS[1];

  // If the movie/series has not been released yet, do NOT show streaming balancers — show only the official trailer
  if (isUnreleased) {
    const backdropUrl = getBackdropUrl(details.backdropPath, 'w1280');
    return (
      <section
        id="video-player-section"
        className="relative scroll-mt-20 rounded-2xl border border-white/[0.08] bg-[#141821] p-3 sm:p-4"
      >
        <div className="mb-3 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-300">
              <CalendarClock className="h-3.5 w-3.5" />
              <span>{details.mediaType === 'tv' ? 'Сериал ещё не вышел' : 'Фильм ещё не вышел'}</span>
            </span>
            {premiereDateLabel && (
              <span className="text-xs font-medium text-zinc-300">
                Премьера: <span className="text-white">{premiereDateLabel}</span>
              </span>
            )}
          </div>

          {trailers.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {trailers.slice(0, 4).map((tr, idx) => (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() => setSelectedTrailerIndex(idx)}
                  className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                    idx === selectedTrailerIndex
                      ? 'border-[#E53935] bg-[#E53935] text-white'
                      : 'border-white/10 bg-[#0B0D12] text-zinc-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  <Play className="h-3 w-3 fill-current" />
                  <span>Трейлер {idx + 1}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-black">
          {activeTrailer ? (
            <iframe
              key={activeTrailer.key}
              src={`https://www.youtube.com/embed/${activeTrailer.key}?rel=0`}
              title={activeTrailer.name || `Трейлер: ${details.title}`}
              className="h-full w-full border-0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
            />
          ) : (
            <div className="relative flex h-full w-full flex-col items-center justify-center p-6 text-center">
              {backdropUrl && (
                <img
                  src={backdropUrl}
                  alt=""
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20 blur-[2px]"
                />
              )}
              <div className="relative flex max-w-md flex-col items-center gap-3">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-500/30 bg-amber-500/15 text-amber-300">
                  <Film className="h-6 w-6" />
                </span>
                <p className="font-display text-base font-bold text-white sm:text-lg">
                  Официальный трейлер ещё не опубликован
                </p>
                <p className="text-xs leading-relaxed text-zinc-300">
                  {premiereDateLabel
                    ? `Ожидаемая дата премьеры — ${premiereDateLabel}. `
                    : ''}
                  Добавьте тайтл в «Буду смотреть», чтобы не пропустить выход на источниках.
                </p>
              </div>
            </div>
          )}
        </div>

        <p className="mt-2.5 text-xs text-zinc-400">
          Полноценный плеер станет доступен автоматически после выхода релиза на видео-источниках.
        </p>
      </section>
    );
  }

  return (
    <>
      {/* Cinema Mode Backdrop Dimmer */}
      {cinemaMode && (
        <div
          className="fixed inset-0 z-40 bg-black/92 backdrop-blur-sm transition-opacity"
          onClick={() => setCinemaMode(false)}
          aria-hidden="true"
        />
      )}

      <section
        id="video-player-section"
        className={`relative scroll-mt-20 rounded-2xl border border-white/[0.08] bg-[#141821] p-3 sm:p-4 ${
          cinemaMode ? 'z-50 shadow-2xl shadow-black' : ''
        }`}
      >
        {/* Top Bar: Balancer Tabs & Cinema Mode */}
        <div className="mb-3 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div
            className="flex flex-wrap gap-2"
            role="tablist"
            aria-label="Выбор видео-балансера"
          >
            {PLAYER_BALANCERS.map((balancer) => {
              const isActive = balancer.id === activeBalancer.id;
              return (
                <button
                  key={balancer.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setPreferredPlayerId(balancer.id)}
                  className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all sm:text-sm ${
                    isActive
                      ? 'border-[#E53935] bg-[#E53935] text-white shadow-md shadow-[#E53935]/20'
                      : 'border-white/10 bg-[#0B0D12] text-zinc-300 hover:border-white/20 hover:text-white'
                  }`}
                >
                  {balancer.id.includes('orig') ? (
                    <Subtitles className="h-4 w-4 shrink-0" />
                  ) : (
                    <Volume2 className="h-4 w-4 shrink-0" />
                  )}
                  <span>{balancer.label}</span>
                  <span
                    className={`hidden rounded px-1.5 py-0.5 text-[10px] font-bold sm:inline ${
                      isActive ? 'bg-black/25 text-white' : 'bg-white/5 text-zinc-400'
                    }`}
                  >
                    {balancer.badge}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleReload}
              title="Перезагрузить плеер"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#0B0D12] px-3 text-xs font-semibold text-zinc-300 transition-colors hover:border-white/20 hover:text-white"
            >
              <RefreshCw className={`h-4 w-4 ${isRuFetching ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Обновить</span>
            </button>

            {embedUrl ? (
              <a
                href={embedUrl}
                target="_blank"
                // Keep the Referer: Alloha and other RU balancers answer "content not found" without it
                rel="noopener"
                referrerPolicy="origin"
                title="Открыть источник в новой вкладке"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#0B0D12] px-3 text-xs font-semibold text-zinc-300 transition-colors hover:border-white/20 hover:text-white"
              >
                <ExternalLink className="h-4 w-4" />
                <span className="hidden sm:inline">Вкладка</span>
              </a>
            ) : (
              <button
                type="button"
                disabled
                title="Ожидание источника"
                className="inline-flex min-h-[44px] cursor-not-allowed items-center gap-1.5 rounded-xl border border-white/5 bg-[#0B0D12]/60 px-3 text-xs font-semibold text-zinc-600"
              >
                <ExternalLink className="h-4 w-4" />
                <span className="hidden sm:inline">Вкладка</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setCinemaMode((prev) => !prev)}
              className={`hidden min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition-colors md:inline-flex ${
                cinemaMode
                  ? 'border-amber-400/40 bg-amber-500/20 text-amber-200'
                  : 'border-white/10 bg-[#0B0D12] text-zinc-300 hover:border-white/20 hover:text-white'
              }`}
            >
              {cinemaMode ? (
                <>
                  <Minimize2 className="h-4 w-4" />
                  <span>Выйти из кинотеатра</span>
                </>
              ) : (
                <>
                  <Maximize2 className="h-4 w-4" />
                  <span>Режим кинотеатра</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Sub-Source / Server Selector Strip */}
        <div className="mb-3 flex flex-col gap-2 rounded-xl border border-white/[0.07] bg-[#0B0D12] px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
          {isRuMode ? (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  <Server className="h-3.5 w-3.5" />
                  Балансер:
                </span>

                {isWaitingForRu ? (
                  <span className="inline-flex items-center gap-1.5 py-1 text-xs text-zinc-400">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E53935]" />
                    Поиск доступных RU-плееров…
                  </span>
                ) : ruSources.length > 0 ? (
                  ruSources.map((source) => {
                    const isSelected = source.id === activeRuSource?.id;
                    return (
                      <button
                        key={source.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setPreferredRuSource(source.id)}
                        className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                          isSelected
                            ? 'border-[#E53935]/70 bg-[#E53935]/20 text-white'
                            : 'border-white/10 bg-[#141821] text-zinc-300 hover:border-white/25 hover:text-white'
                        }`}
                      >
                        <span>{source.name}</span>
                        {source.translations.length > 1 && (
                          <span
                            className={`rounded px-1 text-[10px] font-bold ${
                              isSelected ? 'bg-[#E53935]/40 text-white' : 'bg-white/5 text-zinc-400'
                            }`}
                          >
                            {source.translations.length}
                          </span>
                        )}
                      </button>
                    );
                  })
                ) : (
                  <span className="py-1 text-xs text-zinc-400">RU-источники не найдены</span>
                )}
              </div>

              {/* Translation selector (for balancers with switchable per-dub URLs like Alloha) */}
              {activeRuSource && activeRuSource.hasSwitchableTranslations ? (
                <div className="flex items-center gap-2 sm:shrink-0">
                  <label
                    htmlFor="ru-translation-select"
                    className="text-[11px] font-medium text-zinc-400"
                  >
                    Озвучка:
                  </label>
                  <select
                    id="ru-translation-select"
                    value={selectedTranslationId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedTranslationId(nextId);
                      const picked = activeRuSource.translations.find((t) => t.id === nextId);
                      if (picked && !voiceover) {
                        setVoiceover(picked.name);
                      }
                    }}
                    className="h-8 max-w-[220px] rounded-lg border border-white/10 bg-[#141821] px-2.5 text-xs text-zinc-100 focus:border-[#E53935] focus:outline-none"
                  >
                    <option value="">По умолчанию (выбор в плеере)</option>
                    {activeRuSource.translations.map((tr) => (
                      <option key={tr.id} value={tr.id}>
                        {tr.quality ? `${tr.name} (${tr.quality})` : tr.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : activeRuSource && (activeRuSource.quality || activeRuSource.translations.length > 0) ? (
                <span className="text-[11px] text-zinc-400 sm:shrink-0">
                  {[
                    activeRuSource.quality,
                    activeRuSource.translations.length > 0
                      ? `${activeRuSource.translations.length} озвуч. внутри плеера`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              ) : null}
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                <Server className="h-3.5 w-3.5" />
                Сервер:
              </span>
              {activeMirrors.map((mirror) => {
                const isSelected = mirror.id === activeMirror?.id;
                return (
                  <button
                    key={mirror.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setPreferredMirror(activeBalancer.id, mirror.id)}
                    className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      isSelected
                        ? 'border-[#E53935]/70 bg-[#E53935]/20 text-white'
                        : 'border-white/10 bg-[#141821] text-zinc-300 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <span>{mirror.label}</span>
                    {mirror.qualityHint && (
                      <span
                        className={`hidden rounded px-1 text-[10px] font-medium sm:inline ${
                          isSelected ? 'bg-[#E53935]/35 text-zinc-100' : 'bg-white/5 text-zinc-400'
                        }`}
                      >
                        {mirror.qualityHint}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Strictly 16:9 Responsive Iframe Container */}
        <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-black">
          {isWaitingForRu ? (
            <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[#0B0D12] p-6 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-[#E53935]" />
              <div>
                <p className="text-sm font-semibold text-zinc-200">
                  Подбираем доступные RU-плееры…
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  Alloha · Collaps · VeoVeo · Kodik
                </p>
              </div>
            </div>
          ) : embedUrl ? (
            <iframe
              ref={iframeRef}
              key={`${activeBalancer.id}-${embedUrl}-${reloadNonce}`}
              src={embedUrl}
              title={`Плеер: ${details.title} (${activeBalancer.label})`}
              className="h-full w-full border-0"
              allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
              allowFullScreen
              referrerPolicy="origin"
            />
          ) : activeTrailer ? (
            <div className="flex h-full w-full flex-col bg-[#0B0D12]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#141821] px-3 py-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-amber-200">
                  <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
                  <span>Релиз ещё не появился на RU-источниках — доступен трейлер</span>
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleReload}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-white/10 bg-[#0B0D12] px-2.5 text-[11px] font-semibold text-zinc-200 hover:border-white/25"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Повторить
                  </button>
                  {origBalancer && (
                    <button
                      type="button"
                      onClick={() => setPreferredPlayerId(origBalancer.id)}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#E53935] px-2.5 text-[11px] font-bold text-white hover:bg-[#F44336]"
                    >
                      <Subtitles className="h-3 w-3" />
                      Оригинал + Субтитры
                    </button>
                  )}
                </div>
              </div>
              <iframe
                key={`fallback-trailer-${activeTrailer.key}`}
                src={`https://www.youtube.com/embed/${activeTrailer.key}?rel=0`}
                title={activeTrailer.name || `Трейлер: ${details.title}`}
                className="w-full flex-1 border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                allowFullScreen
              />
            </div>
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[#0B0D12] p-6 text-center">
              <AlertCircle className="h-8 w-8 text-amber-400" />
              <div className="max-w-md">
                <p className="text-sm font-semibold text-zinc-100">
                  Тайтл ещё не появился на RU-источниках
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  Русская озвучка пока не добавлена на балансеры. Вы можете обновить поиск или
                  проверить «Оригинал + Субтитры».
                </p>
              </div>
              <div className="mt-1 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={handleReload}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-white/15 bg-[#141821] px-4 text-xs font-semibold text-zinc-100 hover:border-white/30"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Повторить поиск
                </button>
                {origBalancer && (
                  <button
                    type="button"
                    onClick={() => setPreferredPlayerId(origBalancer.id)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#E53935] px-4 text-xs font-bold text-white hover:bg-[#F44336]"
                  >
                    <Subtitles className="h-3.5 w-3.5" />
                    Открыть «Оригинал + Субтитры»
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Auto-watch undo toast */}
        {autoWatchToast && (
          <div
            role="status"
            aria-live="polite"
            className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-100"
          >
            <span className="inline-flex items-center gap-1.5 font-medium">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-sky-400" />
              <span>
                {details.mediaType === 'tv'
                  ? `Добавлено в список «Смотрю» · Сезон ${autoWatchToast.season} · Серия ${autoWatchToast.episode}`
                  : 'Добавлено в список «Смотрю»'}
              </span>
            </span>
            <button
              type="button"
              onClick={handleUndoAutoWatch}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-sky-400/35 bg-sky-500/15 px-2.5 text-[11px] font-bold text-sky-100 transition-colors hover:bg-sky-500/30"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Отменить</span>
            </button>
          </div>
        )}

        <p className="mt-2.5 text-xs text-zinc-400">
          {activeBalancer.description}{' '}
          <span className="text-zinc-500">
            Если выбранный источник не запускается или ограничен по региону — переключите балансер
            или сервер на панели выше.
          </span>
        </p>

        {/* Manual Progress & Voiceover Tracker */}
        <div className="mt-4 rounded-xl border border-white/[0.07] bg-[#0B0D12] p-3.5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Tv className="h-4 w-4 text-[#E53935]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                {details.mediaType === 'tv'
                  ? 'Фиксация прогресса (сезон, серия и озвучка)'
                  : 'Заметка по озвучке и статус просмотра'}
              </h3>
              {entry?.status === 'watching' && (
                <span className="inline-flex items-center rounded-md border border-sky-500/30 bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold text-sky-300">
                  {details.mediaType === 'tv'
                    ? `Смотрю · Сезон ${season} · Серия ${episode}`
                    : 'В списке «Смотрю»'}
                </span>
              )}
              {entry?.status === 'completed' && (
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                  <Check className="h-3 w-3" />
                  <span>Просмотрено</span>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {savedToast && (
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-1 text-xs font-semibold text-emerald-300">
                  <Check className="h-3.5 w-3.5" />
                  Сохранено
                </span>
              )}
              {entry?.status !== 'completed' && (
                <button
                  type="button"
                  onClick={handleMarkCompleted}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-2.5 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Закончил просмотр</span>
                </button>
              )}
              {entry?.status === 'watching' && (
                <button
                  type="button"
                  onClick={handleRemoveWatching}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/10 bg-[#141821] px-2.5 text-xs font-semibold text-zinc-300 transition-colors hover:border-rose-500/40 hover:text-rose-200"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Убрать из «Смотрю»</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            {details.mediaType === 'tv' && (
              <>
                <div className="sm:col-span-3">
                  <label
                    htmlFor="player-season"
                    className="mb-1 block text-[11px] font-medium text-zinc-400"
                  >
                    Сезон
                  </label>
                  <select
                    id="player-season"
                    value={season}
                    onChange={(e) => {
                      const nextSeason = Number(e.target.value);
                      setSeason(nextSeason);
                      setEpisode(1);
                      setIframeSeason(nextSeason);
                      setIframeEpisode(1);
                      persistProgress(nextSeason, 1, voiceover);
                    }}
                    className="h-11 w-full rounded-xl border border-white/10 bg-[#141821] px-3 text-sm text-zinc-100 focus:border-[#E53935] focus:outline-none"
                  >
                    {Array.from({ length: Math.max(1, totalSeasons) }, (_, idx) => (
                      <option key={idx + 1} value={idx + 1}>
                        Сезон {idx + 1}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label
                    htmlFor="player-episode"
                    className="mb-1 block text-[11px] font-medium text-zinc-400"
                  >
                    Серия
                  </label>
                  <div className="flex gap-1.5">
                    <select
                      id="player-episode"
                      value={episode}
                      onChange={(e) => {
                        const nextEp = Number(e.target.value);
                        setEpisode(nextEp);
                        setIframeSeason(season);
                        setIframeEpisode(nextEp);
                        persistProgress(season, nextEp, voiceover);
                      }}
                      className="h-11 flex-1 rounded-xl border border-white/10 bg-[#141821] px-3 text-sm text-zinc-100 focus:border-[#E53935] focus:outline-none"
                    >
                      {Array.from({ length: Math.max(1, currentSeasonEpisodes) }, (_, idx) => (
                        <option key={idx + 1} value={idx + 1}>
                          Серия {idx + 1}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleNextEpisode}
                      title="Отметить следующую серию"
                      className="flex h-11 shrink-0 items-center justify-center gap-1 rounded-xl border border-white/10 bg-[#141821] px-3 text-xs font-bold text-zinc-200 transition-colors hover:border-[#E53935]/60 hover:text-white"
                    >
                      <Plus className="h-3.5 w-3.5" />1
                    </button>
                  </div>
                </div>
              </>
            )}

            <div className={details.mediaType === 'tv' ? 'sm:col-span-4' : 'sm:col-span-9'}>
              <label
                htmlFor="player-voiceover"
                className="mb-1 block text-[11px] font-medium text-zinc-400"
              >
                Студия озвучки / субтитры
              </label>
              <input
                id="player-voiceover"
                type="text"
                list="voiceover-presets"
                value={voiceover}
                maxLength={120}
                onChange={(e) => setVoiceover(e.target.value)}
                placeholder="Например: HDRezka Studio или Оригинал + RU"
                className="h-11 w-full rounded-xl border border-white/10 bg-[#141821] px-3 text-sm text-zinc-100 placeholder-zinc-500 focus:border-[#E53935] focus:outline-none"
              />
              <datalist id="voiceover-presets">
                {VOICEOVER_PRESETS.map((preset) => (
                  <option key={preset} value={preset} />
                ))}
              </datalist>
            </div>

            <div
              className={
                details.mediaType === 'tv' ? 'sm:col-span-2 flex items-end' : 'sm:col-span-3 flex items-end'
              }
            >
              <button
                type="button"
                onClick={() => persistProgress(season, episode, voiceover)}
                className="h-11 w-full rounded-xl bg-white/10 px-4 text-xs font-bold text-white transition-colors hover:bg-[#E53935]"
              >
                Сохранить
              </button>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
