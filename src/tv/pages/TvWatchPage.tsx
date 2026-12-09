import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Heart,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ShieldCheck,
} from 'lucide-react';
import { useExternalRatings } from '../../hooks/useExternalRatings';
import {
  applyEpisodeToRuIframeUrl,
  fetchRuPlayers,
  type RuPlayerSource,
} from '../../services/ruPlayers';
import { fetchMediaDetails } from '../../services/tmdb';
import type { MediaDetails, MediaType } from '../../types/media';
import { parsePlayerMessage } from '../../utils/playerEvents';
import { formatRating, formatRuntime } from '../../utils/rating';
import { formatReleaseDateRu, isUnreleasedMedia } from '../../utils/release';
import { useBackHandler, useGoBack } from '../hooks';
import { TV_KEYS } from '../platform/keys';
import { sendPlayerCommand } from '../platform/playerBridge';
import { filterAndSortTvRuSources, TV_PLAYER_SANDBOX } from '../tvPlayers';
import { makeMediaKey, useTvStore } from '../tvStore';
import { mediaTypeLabel, ratingTone } from '../utils';

interface TvWatchPageProps {
  onOpenAdGuide: () => void;
}

type PickerPanel = 'voices' | 'seasons' | 'episodes' | null;

const EPISODE_CHUNK_SIZE = 30;
/** Через сколько после действия с плеером считать тайтл начатым, если плеер молчит. */
const AUTO_WATCH_FALLBACK_MS = 20000;
/** Сколько ждать рейтинги (ради kpId) перед поиском плеера, чтобы не блокировать видео. */
export const EXT_RATINGS_WAIT_MS = 2500;
const SEEK_STEP_SECONDS = 30;

function parsePositiveParam(raw: string | null, max: number): number | null {
  if (!raw || !/^\d+$/.test(raw.trim())) return null;
  const num = Number(raw.trim());
  return num >= 1 && num <= max ? num : null;
}

function getEpisodesInSeason(details: MediaDetails | undefined, season: number): number {
  const found = details?.seasons?.find((s) => s.seasonNumber === season);
  return found?.episodeCount && found.episodeCount > 0 ? found.episodeCount : 24;
}

export function TvWatchPage({ onOpenAdGuide }: TvWatchPageProps) {
  const { type, id } = useParams<{ type: string; id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const goBack = useGoBack();

  const mediaType: MediaType = type === 'tv' ? 'tv' : 'movie';
  const numericId = Number(id);
  const mediaKey = makeMediaKey(mediaType, numericId);
  const isValidId = Number.isFinite(numericId) && numericId > 0;

  const entry = useTvStore((s) => s.entries[mediaKey]);
  const preferredRuSource = useTvStore((s) => s.preferredRuSource);
  const setPreferredRuSource = useTvStore((s) => s.setPreferredRuSource);
  const setMediaStatus = useTvStore((s) => s.setMediaStatus);
  const toggleFavorite = useTvStore((s) => s.toggleFavorite);
  const updateProgress = useTvStore((s) => s.updateProgress);
  const markAutoWatching = useTvStore((s) => s.markAutoWatching);

  const urlSeason =
    mediaType === 'tv'
      ? parsePositiveParam(searchParams.get('s') ?? searchParams.get('season'), 200)
      : null;
  const urlEpisode =
    mediaType === 'tv'
      ? parsePositiveParam(searchParams.get('e') ?? searchParams.get('episode'), 5000)
      : null;

  const [season, setSeason] = useState<number>(() => urlSeason ?? entry?.season ?? 1);
  const [episode, setEpisode] = useState<number>(() => urlEpisode ?? entry?.episode ?? 1);
  const [iframeSeason, setIframeSeason] = useState<number>(season);
  const [iframeEpisode, setIframeEpisode] = useState<number>(episode);
  const [selectedSourceId, setSelectedSourceId] = useState<string>('');
  const [translationId, setTranslationId] = useState<string>('');
  const [openPicker, setOpenPicker] = useState<PickerPanel>(null);
  const [episodeRangeIndex, setEpisodeRangeIndex] = useState<number>(0);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  /** kpId, с которым ищем плееры; undefined — ещё ждём рейтинги. */
  const [lookupKpId, setLookupKpId] = useState<number | null | undefined>(undefined);
  /** Пользователь что-то сделал с плеером (пуск, весь экран, клик в плеер). */
  const [hasPlayerIntent, setHasPlayerIntent] = useState<boolean>(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const fsEnterBtnRef = useRef<HTMLButtonElement>(null);
  const fsToggleBtnRef = useRef<HTMLButtonElement>(null);
  const wasFullscreenRef = useRef<boolean>(false);
  const recordedAutoRef = useRef<boolean>(false);
  const userChangedEpisodeRef = useRef<boolean>(false);
  const playerEngagedRef = useRef<boolean>(false);
  const playbackSecondsRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(false);

  useEffect(() => {
    const nextSeason = urlSeason ?? entry?.season ?? 1;
    const nextEpisode = urlEpisode ?? entry?.episode ?? 1;
    setSeason(nextSeason);
    setEpisode(nextEpisode);
    setIframeSeason(nextSeason);
    setIframeEpisode(nextEpisode);
    setSelectedSourceId('');
    setTranslationId('');
    setOpenPicker(null);
    setEpisodeRangeIndex(Math.floor((nextEpisode - 1) / EPISODE_CHUNK_SIZE));
    setLookupKpId(undefined);
    setHasPlayerIntent(false);
    setIsPlaying(false);
    recordedAutoRef.current = false;
    userChangedEpisodeRef.current = false;
    playerEngagedRef.current = false;
    playbackSecondsRef.current = 0;
    isPlayingRef.current = false;
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo(0, 0);
    }
    // Reset only when navigating to a different title
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaKey]);

  // Применяем прогресс из облака, только пока пользователь не начал смотреть:
  // иначе плеер перезагрузился бы на другой серии посреди просмотра.
  useEffect(() => {
    if (
      userChangedEpisodeRef.current ||
      playerEngagedRef.current ||
      urlSeason !== null ||
      urlEpisode !== null ||
      !entry
    ) {
      return;
    }
    if (entry.season !== season || entry.episode !== episode) {
      setSeason(entry.season || 1);
      setEpisode(entry.episode || 1);
      setIframeSeason(entry.season || 1);
      setIframeEpisode(entry.episode || 1);
      setEpisodeRangeIndex(Math.floor(((entry.episode || 1) - 1) / EPISODE_CHUNK_SIZE));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry?.season, entry?.episode]);

  const { data: detailsData, isLoading: isDetailsLoading, isError: isDetailsError, refetch } = useQuery({
    queryKey: ['tv-media-details', mediaType, numericId],
    queryFn: () => fetchMediaDetails(mediaType, numericId, { lite: true }),
    enabled: isValidId,
    staleTime: 1000 * 60 * 20,
  });
  const details = detailsData?.details;
  const isUnreleased = details ? isUnreleasedMedia(details) : false;

  const { data: ext, isLoading: isExtLoading } = useExternalRatings({
    mediaType,
    tmdbId: numericId,
    imdbId: details?.imdbId,
    title: details?.title,
    originalTitle: details?.originalTitle,
    year: details?.releaseYear,
    tmdbRating: details?.voteAverage,
    fallbackImdbRating: details?.imdbRating,
    fallbackKpRating: details?.kpRating,
    fallbackKpId: details?.kpId,
    enabled: Boolean(details),
  });

  // Плеер ищем по kpId из рейтингов, но ждём их не дольше EXT_RATINGS_WAIT_MS:
  // Кинопоиск/OMDb могут отвечать долго, а видео не должно от них зависеть.
  // kpId фиксируется один раз, чтобы поздний ответ рейтингов не перезагружал плеер.
  const extKpId = ext?.kpId;
  useEffect(() => {
    if (!details || lookupKpId !== undefined) return undefined;
    if (!isExtLoading) {
      setLookupKpId(extKpId ?? details.kpId ?? null);
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setLookupKpId(details.kpId ?? null);
    }, EXT_RATINGS_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [details, isExtLoading, extKpId, lookupKpId]);

  const {
    data: rawRuSources = [],
    isLoading: isRuLoading,
    isFetching: isRuFetching,
    refetch: refetchRu,
  } = useQuery<RuPlayerSource[]>({
    queryKey: ['ru-players', mediaType, numericId, details?.imdbId ?? '', lookupKpId ?? ''],
    queryFn: ({ signal }) =>
      fetchRuPlayers({
        mediaType,
        kpId: lookupKpId ?? null,
        imdbId: details?.imdbId,
        title: details?.title,
        originalTitle: details?.originalTitle,
        signal,
      }),
    enabled: Boolean(details) && !isUnreleased && lookupKpId !== undefined,
    staleTime: 1000 * 60 * 15,
    gcTime: 1000 * 60 * 30,
    retry: 1,
  });

  const ruSources = useMemo(() => filterAndSortTvRuSources(rawRuSources), [rawRuSources]);

  const activeSource = useMemo<RuPlayerSource | null>(() => {
    if (ruSources.length === 0) return null;
    if (selectedSourceId) {
      const picked = ruSources.find((s) => s.id === selectedSourceId);
      if (picked) return picked;
    }
    if (preferredRuSource) {
      const pref = ruSources.find((s) => s.id === preferredRuSource);
      if (pref) return pref;
    }
    return ruSources[0];
  }, [ruSources, selectedSourceId, preferredRuSource]);

  const translations = useMemo(
    () =>
      activeSource && activeSource.hasSwitchableTranslations
        ? activeSource.translations
        : [],
    [activeSource]
  );

  useEffect(() => {
    const savedVoice = entry?.voiceover?.trim().toLowerCase();
    const match = savedVoice
      ? translations.find((t) => t.name.trim().toLowerCase() === savedVoice)
      : null;
    setTranslationId(match ? match.id : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSource?.id]);

  const activeTranslation = translations.find((t) => t.id === translationId) ?? null;

  const embedUrl = useMemo(() => {
    if (!details || isUnreleased || !activeSource) return '';
    const baseUrl = activeTranslation?.iframeUrl ?? activeSource.iframeUrl;
    return applyEpisodeToRuIframeUrl(
      baseUrl,
      activeSource.id,
      mediaType,
      iframeSeason,
      iframeEpisode
    );
  }, [details, isUnreleased, activeSource, activeTranslation, mediaType, iframeSeason, iframeEpisode]);

  const imdbScore = ext?.imdbRating ?? details?.imdbRating ?? null;
  const kpScore = ext?.kpRating ?? details?.kpRating ?? null;
  const tmdbScore = details && details.voteAverage > 0 ? details.voteAverage : null;

  const mediaPayload = useMemo(
    () =>
      details
        ? {
            id: details.id,
            mediaType: details.mediaType,
            title: details.title,
            originalTitle: details.originalTitle,
            posterPath: details.posterPath,
            releaseYear: details.releaseYear,
            imdbRating: imdbScore,
            kpRating: kpScore,
            tmdbRating: tmdbScore,
          }
        : null,
    [details, imdbScore, kpScore, tmdbScore]
  );

  const progressRef = useRef({
    season,
    episode,
    voiceover: activeTranslation?.name ?? entry?.voiceover ?? '',
  });
  progressRef.current = {
    season,
    episode,
    voiceover: activeTranslation?.name ?? entry?.voiceover ?? '',
  };

  const commitAutoWatch = useCallback(() => {
    if (recordedAutoRef.current || !mediaPayload || isUnreleased) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    recordedAutoRef.current = true;
    const cur = progressRef.current;
    markAutoWatching(mediaPayload, {
      season: cur.season,
      episode: cur.episode,
      voiceover: cur.voiceover || undefined,
    });
  }, [mediaPayload, isUnreleased, markAutoWatching]);

  const markPlayerIntent = useCallback(() => {
    playerEngagedRef.current = true;
    setHasPlayerIntent(true);
  }, []);

  /** Записать в адрес текущую серию (без перезагрузки плеера). */
  const syncEpisodeToUrl = useCallback(
    (nextSeason: number, nextEpisode: number) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete('season');
          next.delete('episode');
          next.set('s', String(nextSeason));
          next.set('e', String(nextEpisode));
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  // Запасной таймер «начал смотреть» для плееров, которые не шлют postMessage.
  // Запускается только после действия с плеером, а не просто от открытия страницы.
  useEffect(() => {
    if (!embedUrl || isUnreleased || !hasPlayerIntent) return undefined;
    const timer = window.setTimeout(() => {
      commitAutoWatch();
    }, AUTO_WATCH_FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [embedUrl, isUnreleased, hasPlayerIntent, commitAutoWatch]);

  // Клик указкой внутрь плеера: страница теряет фокус, а активным становится iframe.
  useEffect(() => {
    const onWindowBlur = () => {
      window.setTimeout(() => {
        if (iframeRef.current && document.activeElement === iframeRef.current) {
          markPlayerIntent();
        }
      }, 0);
    };
    window.addEventListener('blur', onWindowBlur);
    return () => window.removeEventListener('blur', onWindowBlur);
  }, [markPlayerIntent]);

  // События плеера через postMessage (play / pause / timeupdate / смена серии)
  useEffect(() => {
    if (!embedUrl || isUnreleased) return undefined;
    const onMessage = (event: MessageEvent) => {
      const frameWindow = iframeRef.current?.contentWindow;
      if (!frameWindow || event.source !== frameWindow) return;
      const parsed = parsePlayerMessage(event.data);
      if (!parsed) return;

      if (parsed.type === 'timeupdate') {
        playbackSecondsRef.current = parsed.seconds;
        if (parsed.seconds >= 3) {
          playerEngagedRef.current = true;
          commitAutoWatch();
        }
        return;
      }
      if (parsed.type === 'play') {
        playerEngagedRef.current = true;
        isPlayingRef.current = true;
        setIsPlaying(true);
        commitAutoWatch();
        return;
      }
      if (parsed.type === 'pause' || parsed.type === 'ended') {
        isPlayingRef.current = false;
        setIsPlaying(false);
        return;
      }
      if (parsed.type === 'episode' && mediaType === 'tv' && mediaPayload) {
        const cur = progressRef.current;
        const nextSeason = parsed.season ?? cur.season;
        const nextEpisode = parsed.episode ?? cur.episode;
        const nextVoice = cur.voiceover || parsed.translation || '';
        if (nextSeason !== cur.season || nextEpisode !== cur.episode) {
          userChangedEpisodeRef.current = true;
          playerEngagedRef.current = true;
          setSeason(nextSeason);
          setEpisode(nextEpisode);
          setEpisodeRangeIndex(Math.floor((nextEpisode - 1) / EPISODE_CHUNK_SIZE));
          progressRef.current = {
            season: nextSeason,
            episode: nextEpisode,
            voiceover: nextVoice,
          };
          // Плеер уже показывает эту серию — iframe не перезагружаем, но адрес обновляем,
          // чтобы «Назад/Вперёд» и перезагрузка страницы открывали актуальную серию.
          syncEpisodeToUrl(nextSeason, nextEpisode);
          updateProgress(mediaPayload, {
            season: nextSeason,
            episode: nextEpisode,
            voiceover: nextVoice || undefined,
            markWatching: true,
          });
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [
    embedUrl,
    isUnreleased,
    mediaType,
    mediaPayload,
    commitAutoWatch,
    updateProgress,
    syncEpisodeToUrl,
  ]);

  // Управление плеером с пульта: фокус пульта не может попасть внутрь чужого iframe,
  // поэтому команды отправляются плееру через postMessage (Kodik / PlayerJS).
  const sendToPlayer = useCallback(
    (command: 'play' | 'pause' | 'toggle' | 'forward' | 'back') => {
      const target = iframeRef.current?.contentWindow;
      if (!target) return;
      markPlayerIntent();
      if (command === 'forward' || command === 'back') {
        const delta = command === 'forward' ? SEEK_STEP_SECONDS : -SEEK_STEP_SECONDS;
        const nextSeconds = Math.max(0, playbackSecondsRef.current + delta);
        playbackSecondsRef.current = nextSeconds;
        sendPlayerCommand(target, { type: 'seek', seconds: nextSeconds });
        return;
      }
      const shouldPlay = command === 'play' || (command === 'toggle' && !isPlayingRef.current);
      sendPlayerCommand(target, { type: shouldPlay ? 'play' : 'pause' });
      isPlayingRef.current = shouldPlay;
      setIsPlaying(shouldPlay);
    },
    [markPlayerIntent]
  );

  // Медиакнопки пульта (Play/Pause/Stop/перемотка)
  useEffect(() => {
    if (!embedUrl || isUnreleased) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      let command: 'play' | 'pause' | 'toggle' | 'forward' | 'back' | null = null;
      switch (event.keyCode) {
        case TV_KEYS.PLAY:
          command = 'play';
          break;
        case TV_KEYS.PAUSE:
        case TV_KEYS.STOP:
          command = 'pause';
          break;
        case TV_KEYS.PLAY_PAUSE:
          command = 'toggle';
          break;
        case TV_KEYS.FAST_FORWARD:
          command = 'forward';
          break;
        case TV_KEYS.REWIND:
          command = 'back';
          break;
        default:
          break;
      }
      if (!command) return;
      event.preventDefault();
      sendToPlayer(command);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [embedUrl, isUnreleased, sendToPlayer]);

  const enterFullscreen = useCallback(() => {
    markPlayerIntent();
    setIsFullscreen(true);
    const el = stageRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> | void })
      | null;
    if (el) {
      try {
        if (el.requestFullscreen) {
          void el.requestFullscreen();
        } else if (el.webkitRequestFullscreen) {
          void el.webkitRequestFullscreen();
        }
      } catch {
        // CSS fixed fullscreen remains active even if native Fullscreen API is unavailable
      }
    }
  }, [markPlayerIntent]);

  const exitFullscreen = useCallback(() => {
    setIsFullscreen(false);
    const doc = document as Document & { webkitExitFullscreen?: () => Promise<void> | void };
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        void document.exitFullscreen();
      } else if (doc.webkitExitFullscreen) {
        void doc.webkitExitFullscreen();
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      if (!document.fullscreenElement && !doc.webkitFullscreenElement) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    document.addEventListener('webkitfullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      document.removeEventListener('webkitfullscreenchange', onFsChange);
    };
  }, []);

  // В полноэкранном режиме фокус ставим на кнопки поверх плеера, после выхода —
  // возвращаем на «На весь экран». Иначе он остаётся на невидимых элементах.
  useEffect(() => {
    if (isFullscreen) {
      wasFullscreenRef.current = true;
      fsToggleBtnRef.current?.focus();
    } else if (wasFullscreenRef.current) {
      wasFullscreenRef.current = false;
      fsEnterBtnRef.current?.focus();
      // При выходе из нативного fullscreen браузер может сбросить фокус уже после нас.
      const timer = window.setTimeout(() => {
        const active = document.activeElement;
        if (!active || active === document.body) {
          fsEnterBtnRef.current?.focus();
        }
      }, 150);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [isFullscreen]);

  useBackHandler(() => {
    if (isFullscreen) {
      exitFullscreen();
      return true;
    }
    if (openPicker !== null) {
      setOpenPicker(null);
      return true;
    }
    return false;
  }, isFullscreen || openPicker !== null);

  /** Перезагрузка плеера (озвучка, «Обновить») должна открыть текущую, а не исходную серию. */
  const alignIframeToCurrentEpisode = () => {
    setIframeSeason(season);
    setIframeEpisode(episode);
  };

  const selectEpisode = (nextSeason: number, nextEpisode: number) => {
    userChangedEpisodeRef.current = true;
    setSeason(nextSeason);
    setEpisode(nextEpisode);
    setIframeSeason(nextSeason);
    setIframeEpisode(nextEpisode);
    setEpisodeRangeIndex(Math.floor((nextEpisode - 1) / EPISODE_CHUNK_SIZE));
    setOpenPicker(null);

    syncEpisodeToUrl(nextSeason, nextEpisode);

    if (mediaPayload) {
      updateProgress(mediaPayload, {
        season: nextSeason,
        episode: nextEpisode,
        voiceover: activeTranslation?.name || entry?.voiceover || undefined,
        markWatching: true,
      });
    }
  };

  const seasons = useMemo(
    () => (details?.seasons ?? []).filter((s) => s.seasonNumber > 0),
    [details?.seasons]
  );
  const totalSeasons = Math.max(
    seasons.length > 0 ? seasons[seasons.length - 1].seasonNumber : 1,
    details?.numberOfSeasons ?? 1,
    season
  );
  const episodesInCurrentSeason = getEpisodesInSeason(details, season);
  const hasPrevEpisode = mediaType === 'tv' && (episode > 1 || season > 1);
  const hasNextEpisode =
    mediaType === 'tv' && (episode < episodesInCurrentSeason || season < totalSeasons);

  const handlePrevEpisode = () => {
    if (!hasPrevEpisode) return;
    if (episode > 1) {
      selectEpisode(season, episode - 1);
    } else if (season > 1) {
      const prevSeason = season - 1;
      selectEpisode(prevSeason, getEpisodesInSeason(details, prevSeason));
    }
  };

  const handleNextEpisode = () => {
    if (!hasNextEpisode) return;
    if (episode < episodesInCurrentSeason) {
      selectEpisode(season, episode + 1);
    } else if (season < totalSeasons) {
      selectEpisode(season + 1, 1);
    }
  };

  const episodeChunks = useMemo(() => {
    const chunks: Array<{ start: number; end: number }> = [];
    for (let start = 1; start <= episodesInCurrentSeason; start += EPISODE_CHUNK_SIZE) {
      chunks.push({
        start,
        end: Math.min(episodesInCurrentSeason, start + EPISODE_CHUNK_SIZE - 1),
      });
    }
    return chunks;
  }, [episodesInCurrentSeason]);

  const activeChunk = episodeChunks[episodeRangeIndex] ?? episodeChunks[0] ?? { start: 1, end: 24 };

  if (isDetailsLoading) {
    return (
      <main className="tv-page tv-watch">
        <div className="tv-watch__skeleton-bar" />
        <div className="tv-watch__player-outer">
          <div className="tv-watch__player-box tv-watch__player-loading">
            <div className="tv-spinner" />
            <p>Загружаем страницу просмотра…</p>
          </div>
        </div>
      </main>
    );
  }

  if (isDetailsError || !details) {
    return (
      <main className="tv-page">
        <div className="tv-empty">
          <p>Не удалось загрузить информацию о фильме или сериале.</p>
          <div className="tv-row-actions">
            <button type="button" className="tv-btn" onClick={goBack}>
              <ArrowLeft size={18} />
              <span className="tv-btn__text">Назад</span>
            </button>
            {isValidId && (
              <button
                type="button"
                className="tv-btn tv-btn--primary"
                onClick={() => void refetch()}
              >
                <RefreshCw size={18} />
                <span className="tv-btn__text">Повторить</span>
              </button>
            )}
          </div>
        </div>
      </main>
    );
  }

  const isWaitingForPlayer =
    !isUnreleased &&
    (lookupKpId === undefined || (ruSources.length === 0 && (isRuLoading || isRuFetching)));
  const trailer = (details.videos ?? []).find((v) => v.site === 'YouTube') ?? null;
  const premiereText = formatReleaseDateRu(details.releaseDate);
  const inWatchlist = entry?.status === 'watchlist';
  const isCompleted = entry?.status === 'completed';
  const isFavorite = Boolean(entry?.isFavorite);

  return (
    <main className="tv-page tv-watch">
      {/* Компактная панель прямо над плеером — видна сразу без прокрутки */}
      <div className="tv-watch__topbar">
        <div className="tv-watch__title-group">
          <button
            type="button"
            className="tv-btn tv-btn--sm"
            onClick={goBack}
            aria-label="Вернуться назад"
          >
            <ArrowLeft size={18} />
            <span className="tv-btn__text">Назад</span>
          </button>

          <div className="tv-watch__heading">
            <h1 className="tv-watch__title">{details.title}</h1>
            <div className="tv-watch__sub">
              <span>{mediaTypeLabel(details)}</span>
              {details.releaseYear && <span> · {details.releaseYear}</span>}
              {mediaType === 'tv' && (
                <span className="tv-watch__ep-pill">
                  Сезон {season} · Серия {episode}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="tv-watch__top-actions">
          <button
            type="button"
            className="tv-btn tv-btn--sm"
            onClick={() => {
              alignIframeToCurrentEpisode();
              setReloadNonce((n) => n + 1);
              if (!isUnreleased) void refetchRu();
            }}
          >
            <RefreshCw size={17} />
            <span className="tv-btn__text">Обновить</span>
          </button>

          <button
            type="button"
            className="tv-btn tv-btn--shield tv-btn--sm"
            onClick={onOpenAdGuide}
          >
            <ShieldCheck size={17} />
            <span className="tv-btn__text">Без рекламы</span>
          </button>

          {!isUnreleased && embedUrl && (
            <button
              type="button"
              className="tv-btn tv-btn--sm"
              onClick={() => sendToPlayer('toggle')}
              aria-label={isPlaying ? 'Пауза' : 'Смотреть'}
            >
              {isPlaying ? <Pause size={17} /> : <Play size={17} />}
              <span className="tv-btn__text">{isPlaying ? 'Пауза' : 'Смотреть'}</span>
            </button>
          )}

          {!isUnreleased && embedUrl && (
            <button
              ref={fsEnterBtnRef}
              type="button"
              className="tv-btn tv-btn--primary tv-btn--sm"
              onClick={enterFullscreen}
            >
              <Maximize2 size={17} />
              <span className="tv-btn__text">На весь экран</span>
            </button>
          )}
        </div>
      </div>

      {/* Полоса выбора источника, озвучки и серии */}
      {!isUnreleased && (
        <div className="tv-watch__controls">
          <div className="tv-watch__sources">
            <span className="tv-watch__label">Источник:</span>
            {ruSources.length > 0 ? (
              ruSources.map((source) => (
                <button
                  key={source.id}
                  type="button"
                  className={`tv-chip tv-chip--compact ${
                    source.id === activeSource?.id ? 'is-active' : ''
                  }`}
                  onClick={() => {
                    setSelectedSourceId(source.id);
                    setPreferredRuSource(source.id);
                    setIframeSeason(season);
                    setIframeEpisode(episode);
                  }}
                >
                  {source.name}
                </button>
              ))
            ) : isWaitingForPlayer ? (
              <span className="tv-muted">Подбираем RU-источники…</span>
            ) : (
              <span className="tv-muted">Источники пока не найдены</span>
            )}
          </div>

          <div className="tv-watch__pickers">
            {translations.length > 0 && (
              <button
                type="button"
                className={`tv-chip tv-chip--compact ${openPicker === 'voices' ? 'is-active' : ''}`}
                onClick={() => setOpenPicker((p) => (p === 'voices' ? null : 'voices'))}
              >
                Озвучка: {activeTranslation ? activeTranslation.name : 'По умолчанию'} ▾
              </button>
            )}

            {mediaType === 'tv' && (
              <>
                <button
                  type="button"
                  className="tv-chip tv-chip--compact"
                  disabled={!hasPrevEpisode}
                  onClick={handlePrevEpisode}
                  aria-label="Предыдущая серия"
                >
                  <ChevronLeft size={16} />
                  <span>Пред.</span>
                </button>

                {totalSeasons > 1 && (
                  <button
                    type="button"
                    className={`tv-chip tv-chip--compact ${
                      openPicker === 'seasons' ? 'is-active' : ''
                    }`}
                    onClick={() => setOpenPicker((p) => (p === 'seasons' ? null : 'seasons'))}
                  >
                    Сезон {season} ▾
                  </button>
                )}

                <button
                  type="button"
                  className={`tv-chip tv-chip--compact ${
                    openPicker === 'episodes' ? 'is-active' : ''
                  }`}
                  onClick={() => setOpenPicker((p) => (p === 'episodes' ? null : 'episodes'))}
                >
                  Серия {episode} ▾
                </button>

                <button
                  type="button"
                  className="tv-chip tv-chip--compact"
                  disabled={!hasNextEpisode}
                  onClick={handleNextEpisode}
                  aria-label="Следующая серия"
                >
                  <span>След. серия</span>
                  <ChevronRight size={16} />
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Выпадающие списки озвучек / сезонов / серий */}
      {openPicker === 'voices' && translations.length > 0 && (
        <div className="tv-watch__drawer">
          <button
            type="button"
            className={`tv-chip tv-chip--compact ${!translationId ? 'is-active' : ''}`}
            onClick={() => {
              alignIframeToCurrentEpisode();
              setTranslationId('');
              setOpenPicker(null);
              // Сбрасываем сохранённую озвучку, иначе при следующем входе вернётся старая.
              if (mediaPayload && entry?.voiceover) {
                updateProgress(mediaPayload, { season, episode, voiceover: '' });
              }
            }}
          >
            По умолчанию
          </button>
          {translations.map((tr) => (
            <button
              key={tr.id}
              type="button"
              className={`tv-chip tv-chip--compact ${
                tr.id === translationId ? 'is-active' : ''
              }`}
              onClick={() => {
                alignIframeToCurrentEpisode();
                setTranslationId(tr.id);
                setOpenPicker(null);
                if (mediaPayload) {
                  updateProgress(mediaPayload, {
                    season,
                    episode,
                    voiceover: tr.name,
                    markWatching: true,
                  });
                }
              }}
            >
              {tr.quality ? `${tr.name} (${tr.quality})` : tr.name}
            </button>
          ))}
        </div>
      )}

      {openPicker === 'seasons' && mediaType === 'tv' && (
        <div className="tv-watch__drawer">
          {Array.from({ length: totalSeasons }, (_, i) => i + 1).map((sNum) => (
            <button
              key={sNum}
              type="button"
              className={`tv-chip tv-chip--compact ${sNum === season ? 'is-active' : ''}`}
              onClick={() => selectEpisode(sNum, 1)}
            >
              Сезон {sNum}
            </button>
          ))}
        </div>
      )}

      {openPicker === 'episodes' && mediaType === 'tv' && (
        <div className="tv-watch__drawer">
          {episodeChunks.length > 1 && (
            <div className="tv-watch__chunk-tabs">
              {episodeChunks.map((chunk, idx) => (
                <button
                  key={chunk.start}
                  type="button"
                  className={`tv-chip tv-chip--subtle tv-chip--compact ${
                    idx === episodeRangeIndex ? 'is-active' : ''
                  }`}
                  onClick={() => setEpisodeRangeIndex(idx)}
                >
                  {chunk.start}–{chunk.end}
                </button>
              ))}
            </div>
          )}
          <div className="tv-watch__ep-grid">
            {Array.from(
              { length: activeChunk.end - activeChunk.start + 1 },
              (_, i) => activeChunk.start + i
            ).map((epNum) => (
              <button
                key={epNum}
                type="button"
                className={`tv-chip tv-chip--compact ${epNum === episode ? 'is-active' : ''}`}
                onClick={() => selectEpisode(season, epNum)}
              >
                {epNum}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Окно плеера 16:9 сразу на первом экране без скролла */}
      <div
        ref={stageRef}
        className={`tv-watch__player-outer ${isFullscreen ? 'is-fullscreen' : ''}`}
        // В полноэкранном режиме стрелки пульта ходят только по кнопкам поверх плеера,
        // а не по невидимым элементам страницы под ним.
        data-tv-modal={isFullscreen ? 'true' : undefined}
      >
        {isFullscreen && (
          <div className="tv-fs-bar">
            {embedUrl && (
              <>
                <button
                  type="button"
                  className="tv-btn tv-btn--sm"
                  onClick={() => sendToPlayer('back')}
                  aria-label={`Назад на ${SEEK_STEP_SECONDS} секунд`}
                >
                  <RotateCcw size={16} />
                  <span className="tv-btn__text">−{SEEK_STEP_SECONDS} с</span>
                </button>
                <button
                  ref={fsToggleBtnRef}
                  type="button"
                  className="tv-btn tv-btn--sm"
                  onClick={() => sendToPlayer('toggle')}
                  aria-label={isPlaying ? 'Пауза' : 'Смотреть'}
                >
                  {isPlaying ? <Pause size={16} /> : <Play size={16} />}
                  <span className="tv-btn__text">{isPlaying ? 'Пауза' : 'Смотреть'}</span>
                </button>
                <button
                  type="button"
                  className="tv-btn tv-btn--sm"
                  onClick={() => sendToPlayer('forward')}
                  aria-label={`Вперёд на ${SEEK_STEP_SECONDS} секунд`}
                >
                  <RotateCw size={16} />
                  <span className="tv-btn__text">+{SEEK_STEP_SECONDS} с</span>
                </button>
              </>
            )}
            <button
              ref={embedUrl ? undefined : fsToggleBtnRef}
              type="button"
              className="tv-btn tv-btn--sm"
              onClick={exitFullscreen}
            >
              <Minimize2 size={16} />
              <span className="tv-btn__text">Свернуть</span>
            </button>
          </div>
        )}

        <div className="tv-watch__player-box">
          {isUnreleased ? (
            trailer ? (
              <iframe
                key={`trailer-${trailer.key}`}
                className="tv-watch__iframe"
                src={`https://www.youtube.com/embed/${encodeURIComponent(trailer.key)}?rel=0`}
                title={trailer.name || details.title}
                sandbox={TV_PLAYER_SANDBOX}
                allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                allowFullScreen
              />
            ) : (
              <div className="tv-watch__player-loading">
                <p className="tv-watch__notice-title">
                  {mediaType === 'tv' ? 'Сериал ещё не вышел' : 'Фильм ещё не вышел'}
                </p>
                {premiereText && <p className="tv-muted">Премьера: {premiereText}</p>}
              </div>
            )
          ) : isWaitingForPlayer ? (
            <div className="tv-watch__player-loading">
              <div className="tv-spinner" />
              <p>Загружаем чистый плеер без рекламы…</p>
            </div>
          ) : embedUrl ? (
            <iframe
              ref={iframeRef}
              key={`${embedUrl}-${reloadNonce}`}
              className="tv-watch__iframe"
              src={embedUrl}
              title={`Плеер: ${details.title}`}
              sandbox={TV_PLAYER_SANDBOX}
              allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
              allowFullScreen
              referrerPolicy="origin"
            />
          ) : (
            <div className="tv-watch__player-loading">
              <p className="tv-watch__notice-title">Плеер для этого тайтла пока недоступен</p>
              <p className="tv-muted">
                Нажмите «Обновить» или попробуйте зайти позже, когда появится русская озвучка.
              </p>
              <button
                type="button"
                className="tv-btn tv-btn--primary"
                onClick={() => void refetchRu()}
              >
                <RefreshCw size={18} />
                <span className="tv-btn__text">Обновить поиск</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Лёгкий текстовый блок информации под плеером (без фото актёров и тяжёлых фонов) */}
      <section className="tv-watch__meta-card" aria-label="Информация о тайтле">
        <div className="tv-watch__meta-top">
          <div className="tv-watch__ratings">
            <span className={`tv-rating tv-rating--${ratingTone(kpScore)}`}>
              <span className="tv-rating__src">КП</span>
              {formatRating(kpScore)}
            </span>
            <span className={`tv-rating tv-rating--${ratingTone(imdbScore)}`}>
              <span className="tv-rating__src">IMDb</span>
              {formatRating(imdbScore)}
            </span>
            <span className={`tv-rating tv-rating--${ratingTone(tmdbScore)}`}>
              <span className="tv-rating__src">TMDb</span>
              {formatRating(tmdbScore)}
            </span>
          </div>

          <div className="tv-watch__list-actions">
            <button
              type="button"
              className={`tv-btn tv-btn--sm ${inWatchlist ? 'is-active' : ''}`}
              onClick={() =>
                mediaPayload && setMediaStatus(mediaPayload, inWatchlist ? null : 'watchlist')
              }
            >
              {inWatchlist ? <BookmarkCheck size={17} /> : <Bookmark size={17} />}
              <span className="tv-btn__text">
                {inWatchlist ? 'В списке' : 'Буду смотреть'}
              </span>
            </button>

            <button
              type="button"
              className={`tv-btn tv-btn--sm ${isCompleted ? 'is-active' : ''}`}
              onClick={() =>
                mediaPayload && setMediaStatus(mediaPayload, isCompleted ? null : 'completed')
              }
            >
              <Check size={17} />
              <span className="tv-btn__text">
                {isCompleted ? 'Просмотрено' : 'Завершить'}
              </span>
            </button>

            <button
              type="button"
              className={`tv-btn tv-btn--sm ${isFavorite ? 'is-active' : ''}`}
              onClick={() => mediaPayload && toggleFavorite(mediaPayload)}
            >
              <Heart size={17} fill={isFavorite ? 'currentColor' : 'none'} />
              <span className="tv-btn__text">
                {isFavorite ? 'В избранном' : 'Избранное'}
              </span>
            </button>
          </div>
        </div>

        <div className="tv-watch__facts">
          {details.certification && <span className="tv-age">{details.certification}</span>}
          {details.countries.length > 0 && (
            <span>{details.countries.slice(0, 2).join(', ')}</span>
          )}
          {details.runtime ? (
            <span>
              {mediaType === 'tv'
                ? `~${details.runtime} мин / серия`
                : formatRuntime(details.runtime)}
            </span>
          ) : null}
          {details.genres.length > 0 && (
            <span>{details.genres.map((g) => g.name).join(', ')}</span>
          )}
        </div>

        {details.overview && <p className="tv-watch__overview">{details.overview}</p>}

        {(details.director || details.cast.length > 0) && (
          <div className="tv-watch__people">
            {details.director && (
              <div>
                <strong>Режиссёр:</strong> {details.director}
              </div>
            )}
            {details.cast.length > 0 && (
              <div>
                <strong>В ролях:</strong>{' '}
                {details.cast
                  .slice(0, 5)
                  .map((c) => c.name)
                  .join(', ')}
              </div>
            )}
          </div>
        )}
      </section>
    </main>
  );
}
