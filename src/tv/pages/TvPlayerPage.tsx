import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  pause as pauseNavigation,
  resume as resumeNavigation,
  setFocus,
  useFocusable,
} from '@noriginmedia/norigin-spatial-navigation';
import {
  ChevronLeft,
  ChevronRight,
  Hand,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  X,
} from 'lucide-react';
import { buildPlayerUrl, PLAYER_BALANCERS } from '../../config/players';
import { useExternalRatings } from '../../hooks/useExternalRatings';
import {
  applyEpisodeToRuIframeUrl,
  fetchRuPlayers,
  type RuPlayerSource,
} from '../../services/ruPlayers';
import { fetchMediaDetails } from '../../services/tmdb';
import { makeMediaKey, useUserStore } from '../../store/useUserStore';
import type { MediaDetails, MediaType } from '../../types/media';
import { parsePlayerMessage } from '../../utils/playerEvents';
import { isUnreleasedMedia } from '../../utils/release';
import { FocusGroup, ScreenKeyContext, TvButton, TvRow } from '../components/Focusables';
import { ScrollColumn } from '../components/ScrollColumn';
import { useBackHandler, useGoBack } from '../hooks';
import { formatClock, sendPlayerCommand } from '../platform/playerBridge';
import { TV_KEYS } from '../platform/keys';

const CONTROLS_AUTOHIDE_MS = 7000;
const DIRECT_MODE_SECONDS = 30;
const SEEK_STEP_SECONDS = 10;
const AUTO_WATCH_FALLBACK_MS = 45000;
/** Если после команды «play» плеер молчит столько времени — считаем, что API у него нет. */
const API_PROBE_MS = 3500;

type SourceOption =
  | { id: string; kind: 'ru'; label: string; hint: string | null; source: RuPlayerSource }
  | {
      id: string;
      kind: 'iframe';
      label: string;
      hint: string | null;
      balancerId: string;
      mirrorId: string;
    };

function parsePositive(raw: string | null, max: number): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return n >= 1 && n <= max ? n : null;
}

function buildIframeOptions(): SourceOption[] {
  const options: SourceOption[] = [];
  for (const balancer of PLAYER_BALANCERS) {
    if (balancer.mode !== 'iframe') continue;
    for (const mirror of balancer.mirrors ?? []) {
      options.push({
        id: `${balancer.id}:${mirror.id}`,
        kind: 'iframe',
        label: `${balancer.shortLabel} · ${mirror.label}`,
        hint: mirror.qualityHint ?? null,
        balancerId: balancer.id,
        mirrorId: mirror.id,
      });
    }
  }
  return options;
}

const IFRAME_OPTIONS = buildIframeOptions();

function episodesInSeason(details: MediaDetails, season: number): number {
  const found = details.seasons?.find((s) => s.seasonNumber === season);
  return found?.episodeCount && found.episodeCount > 0 ? found.episodeCount : 24;
}

/** Невидимая «поверхность» плеера: держит фокус, пока панель управления скрыта. */
function PlayerSurface({
  onEnter,
  onArrow,
}: {
  onEnter: () => void;
  onArrow: (direction: string) => void;
}) {
  const { ref } = useFocusable<object, HTMLDivElement>({
    focusKey: 'PLAYER-surface',
    onEnterPress: onEnter,
    onArrowPress: (direction) => {
      onArrow(direction);
      return false;
    },
  });
  return <div ref={ref} className="tv-player__surface" onClick={onEnter} />;
}

export function TvPlayerPage() {
  const { type, id } = useParams<{ type: string; id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const mediaType: MediaType = type === 'tv' ? 'tv' : 'movie';
  const numericId = Number(id);
  const goBack = useGoBack();

  const iframeRef = useRef<HTMLIFrameElement>(null);

  const entry = useUserStore((s) => s.entries[makeMediaKey(mediaType, numericId)]);
  const preferredPlayerId = useUserStore((s) => s.preferredPlayerId);
  const preferredRuSource = useUserStore((s) => s.preferredRuSource);
  const preferredMirrors = useUserStore((s) => s.preferredMirrors);
  const setPreferredPlayerId = useUserStore((s) => s.setPreferredPlayerId);
  const setPreferredRuSource = useUserStore((s) => s.setPreferredRuSource);
  const setPreferredMirror = useUserStore((s) => s.setPreferredMirror);
  const updateProgress = useUserStore((s) => s.updateProgress);
  const markAutoWatching = useUserStore((s) => s.markAutoWatching);

  const [season, setSeason] = useState(
    () => parsePositive(searchParams.get('s'), 100) ?? entry?.season ?? 1
  );
  const [episode, setEpisode] = useState(
    () => parsePositive(searchParams.get('e'), 5000) ?? entry?.episode ?? 1
  );

  /* ---------------------------- данные ---------------------------- */

  const { data: detailsData, isError: isDetailsError } = useQuery({
    queryKey: ['media-details', mediaType, numericId],
    queryFn: () => fetchMediaDetails(mediaType, numericId),
    enabled: Number.isFinite(numericId) && numericId > 0,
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
  const kpId = ext?.kpId ?? details?.kpId ?? null;

  // Ждём kpId, чтобы iframe не перезагрузился посреди просмотра, когда он найдётся
  const { data: ruSources = [], isLoading: isRuLoading, isFetching: isRuFetching } = useQuery<
    RuPlayerSource[]
  >({
    queryKey: ['ru-players', mediaType, numericId, details?.imdbId ?? '', kpId ?? ''],
    queryFn: ({ signal }) =>
      fetchRuPlayers({
        mediaType,
        kpId,
        imdbId: details?.imdbId,
        title: details?.title,
        originalTitle: details?.originalTitle,
        signal,
      }),
    enabled: Boolean(details) && !isUnreleased && !isExtLoading,
    staleTime: 1000 * 60 * 15,
    gcTime: 1000 * 60 * 30,
    retry: 1,
  });

  const isResolvingSources =
    !details || (!isUnreleased && (isExtLoading || isRuLoading || (isRuFetching && ruSources.length === 0)));

  const options = useMemo<SourceOption[]>(() => {
    const ru: SourceOption[] = ruSources.map((source) => ({
      id: `ru:${source.id}`,
      kind: 'ru',
      label: source.name,
      hint: source.quality,
      source,
    }));
    return [...ru, ...IFRAME_OPTIONS];
  }, [ruSources]);

  const [chosenOptionId, setChosenOptionId] = useState<string | null>(null);

  const defaultOptionId = useMemo(() => {
    const preferredBalancer = PLAYER_BALANCERS.find((b) => b.id === preferredPlayerId);
    if (preferredBalancer && preferredBalancer.mode === 'iframe') {
      const mirrorId = preferredMirrors?.[preferredBalancer.id] ?? preferredBalancer.mirrors?.[0]?.id;
      const match = options.find((o) => o.id === `${preferredBalancer.id}:${mirrorId}`);
      if (match) return match.id;
    }
    const ruOptions = options.filter((o) => o.kind === 'ru');
    if (ruOptions.length > 0) {
      const preferred = ruOptions.find((o) => o.id === `ru:${preferredRuSource}`);
      return (preferred ?? ruOptions[0]).id;
    }
    return options[0]?.id ?? null;
  }, [options, preferredPlayerId, preferredMirrors, preferredRuSource]);

  const activeOption =
    options.find((o) => o.id === (chosenOptionId ?? defaultOptionId)) ?? null;

  const translations =
    activeOption?.kind === 'ru' && activeOption.source.hasSwitchableTranslations
      ? activeOption.source.translations
      : [];
  const [translationId, setTranslationId] = useState('');
  useEffect(() => {
    // Восстанавливаем сохранённую озвучку по названию, если источник её знает
    const saved = entry?.voiceover?.trim().toLowerCase();
    const match = saved ? translations.find((t) => t.name.trim().toLowerCase() === saved) : null;
    setTranslationId(match ? match.id : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeOption?.id]);
  const activeTranslation = translations.find((t) => t.id === translationId) ?? null;

  const embedUrl = useMemo(() => {
    if (!details || !activeOption) return '';
    if (activeOption.kind === 'ru') {
      const raw = activeTranslation?.iframeUrl ?? activeOption.source.iframeUrl;
      return applyEpisodeToRuIframeUrl(raw, activeOption.source.id, mediaType, season, episode);
    }
    const balancer = PLAYER_BALANCERS.find((b) => b.id === activeOption.balancerId);
    if (!balancer) return '';
    return buildPlayerUrl(
      balancer,
      {
        mediaType,
        tmdbId: details.id,
        imdbId: details.imdbId,
        kpId,
        season,
        episode,
      },
      activeOption.mirrorId
    );
  }, [details, activeOption, activeTranslation, mediaType, season, episode, kpId]);

  /* ------------------------- прогресс ------------------------- */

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
            imdbRating: ext?.imdbRating ?? null,
            kpRating: ext?.kpRating ?? null,
            tmdbRating: details.voteAverage,
          }
        : null,
    [details, ext?.imdbRating, ext?.kpRating]
  );

  const voiceoverName = activeTranslation?.name ?? '';
  const progressRef = useRef({ season, episode, voiceover: voiceoverName });
  progressRef.current = { season, episode, voiceover: voiceoverName };
  const recordedRef = useRef(false);

  const recordWatching = useCallback(() => {
    if (recordedRef.current || !mediaPayload || isUnreleased) return;
    recordedRef.current = true;
    const p = progressRef.current;
    markAutoWatching(mediaPayload, {
      season: p.season,
      episode: p.episode,
      voiceover: p.voiceover || undefined,
    });
  }, [mediaPayload, isUnreleased, markAutoWatching]);

  // Плеер без API не сообщает о старте — считаем «смотрю», если экран открыт достаточно долго
  useEffect(() => {
    if (!embedUrl) return undefined;
    const timer = window.setTimeout(() => {
      if (document.visibilityState !== 'hidden') recordWatching();
    }, AUTO_WATCH_FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, [embedUrl, recordWatching]);

  const changeEpisode = useCallback(
    (nextSeason: number, nextEpisode: number) => {
      setSeason(nextSeason);
      setEpisode(nextEpisode);
      const params = new URLSearchParams(searchParams);
      params.set('s', String(nextSeason));
      params.set('e', String(nextEpisode));
      setSearchParams(params, { replace: true });
      if (mediaPayload) {
        updateProgress(mediaPayload, {
          season: nextSeason,
          episode: nextEpisode,
          voiceover: progressRef.current.voiceover || undefined,
          markWatching: true,
        });
        recordedRef.current = true;
      }
    },
    [searchParams, setSearchParams, mediaPayload, updateProgress]
  );

  /* ----------------- состояние плеера из postMessage ----------------- */

  const [hasApi, setHasApi] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState<number | null>(null);
  const currentTimeRef = useRef<number | null>(null);
  const hasApiRef = useRef(false);
  /** Команду «play» уже отправляли, а плеер так и не ответил. */
  const probeFailedRef = useRef(false);

  useEffect(() => {
    setHasApi(false);
    hasApiRef.current = false;
    probeFailedRef.current = false;
    setIsPlaying(false);
    setCurrentTime(null);
    currentTimeRef.current = null;
  }, [embedUrl]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const frameWindow = iframeRef.current?.contentWindow;
      if (!frameWindow || event.source !== frameWindow) return;
      const parsed = parsePlayerMessage(event.data);
      if (!parsed) return;

      if (!hasApiRef.current) {
        hasApiRef.current = true;
        setHasApi(true);
      }

      if (parsed.type === 'play') {
        setIsPlaying(true);
      } else if (parsed.type === 'pause' || parsed.type === 'ended') {
        setIsPlaying(false);
      } else if (parsed.type === 'timeupdate') {
        currentTimeRef.current = parsed.seconds;
        setCurrentTime(parsed.seconds);
        if (parsed.seconds >= 3) {
          setIsPlaying(true);
          recordWatching();
        }
      } else if (parsed.type === 'episode' && mediaType === 'tv') {
        const p = progressRef.current;
        const nextSeason = parsed.season ?? p.season;
        const nextEpisode = parsed.episode ?? p.episode;
        if ((nextSeason !== p.season || nextEpisode !== p.episode) && mediaPayload) {
          // Серию переключили внутри плеера — запоминаем без перезагрузки iframe
          progressRef.current = { ...p, season: nextSeason, episode: nextEpisode };
          updateProgress(mediaPayload, {
            season: nextSeason,
            episode: nextEpisode,
            voiceover: p.voiceover || parsed.translation || undefined,
            markWatching: true,
          });
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [mediaType, mediaPayload, updateProgress, recordWatching]);

  /* ---------------------------- OSD ---------------------------- */

  const [osd, setOsd] = useState<string | null>(null);
  const osdTimerRef = useRef<number | null>(null);
  const showOsd = useCallback((text: string) => {
    setOsd(text);
    if (osdTimerRef.current !== null) window.clearTimeout(osdTimerRef.current);
    osdTimerRef.current = window.setTimeout(() => setOsd(null), 1800);
  }, []);

  /* ------------------- режим «пульт → плеер» ------------------- */

  const [directSecondsLeft, setDirectSecondsLeft] = useState(0);
  const isDirect = directSecondsLeft > 0;
  const isDirectRef = useRef(false);
  isDirectRef.current = isDirect;

  const exitDirectMode = useCallback(() => {
    if (!isDirectRef.current) return;
    isDirectRef.current = false;
    setDirectSecondsLeft(0);
    try {
      iframeRef.current?.blur();
      window.focus();
    } catch {
      // ignore
    }
    resumeNavigation();
    window.setTimeout(() => setFocus('PLAYER-surface'), 0);
  }, []);

  const [controlsVisible, setControlsVisible] = useState(true);

  const enterDirectMode = useCallback(() => {
    const frame = iframeRef.current;
    if (!frame) return;
    setControlsVisible(false);
    setDirectSecondsLeft(DIRECT_MODE_SECONDS);
    isDirectRef.current = true;
    pauseNavigation();
    recordWatching();
    try {
      frame.focus();
      frame.contentWindow?.focus();
    } catch {
      // ignore
    }
  }, [recordWatching]);

  useEffect(() => {
    if (!isDirect) return undefined;
    const timer = window.setTimeout(() => {
      setDirectSecondsLeft((s) => {
        if (s <= 1) {
          window.setTimeout(exitDirectMode, 0);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [isDirect, directSecondsLeft, exitDirectMode]);

  // Фокус вернулся к нашей странице (или приложение свернули/развернули) — выходим из режима
  useEffect(() => {
    const onFocus = () => exitDirectMode();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') exitDirectMode();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [exitDirectMode]);

  useEffect(
    () => () => {
      resumeNavigation();
    },
    []
  );

  /* ---------------------- управление плеером ---------------------- */

  const probeTimerRef = useRef<number | null>(null);

  const togglePlay = useCallback(() => {
    const target = iframeRef.current?.contentWindow;
    if (!target) return;
    if (isPlaying) {
      sendPlayerCommand(target, { type: 'pause' });
      setIsPlaying(false);
      showOsd('Пауза');
      return;
    }
    sendPlayerCommand(target, { type: 'play' });
    setIsPlaying(true);
    showOsd('Воспроизведение');
    recordWatching();
    if (!hasApiRef.current) {
      // Плеер не ответил — значит, пультом через нашу панель им не управлять
      if (probeTimerRef.current !== null) window.clearTimeout(probeTimerRef.current);
      probeTimerRef.current = window.setTimeout(() => {
        if (!hasApiRef.current) {
          probeFailedRef.current = true;
          setIsPlaying(false);
          showOsd('Плеер не отвечает на команды — нажмите OK, чтобы управлять им напрямую');
        }
      }, API_PROBE_MS);
    }
  }, [isPlaying, showOsd, recordWatching]);

  useEffect(
    () => () => {
      if (probeTimerRef.current !== null) window.clearTimeout(probeTimerRef.current);
      if (osdTimerRef.current !== null) window.clearTimeout(osdTimerRef.current);
    },
    []
  );

  const seekBy = useCallback(
    (delta: number) => {
      const target = iframeRef.current?.contentWindow;
      const now = currentTimeRef.current;
      if (!target || now === null) {
        showOsd('Перемотка недоступна в этом источнике');
        return;
      }
      const next = Math.max(0, now + delta);
      sendPlayerCommand(target, { type: 'seek', seconds: next });
      currentTimeRef.current = next;
      setCurrentTime(next);
      showOsd(`${delta > 0 ? '+' : '−'}${Math.abs(delta)} с · ${formatClock(next)}`);
    },
    [showOsd]
  );

  const hasNext =
    details?.mediaType === 'tv' &&
    (episode < episodesInSeason(details, season) ||
      (details.seasons ?? []).some((s) => s.seasonNumber === season + 1));
  const hasPrev = details?.mediaType === 'tv' && (episode > 1 || season > 1);

  const goNextEpisode = useCallback(() => {
    if (!details || details.mediaType !== 'tv') return;
    if (episode < episodesInSeason(details, season)) {
      changeEpisode(season, episode + 1);
    } else if ((details.seasons ?? []).some((s) => s.seasonNumber === season + 1)) {
      changeEpisode(season + 1, 1);
    }
  }, [details, season, episode, changeEpisode]);

  const goPrevEpisode = useCallback(() => {
    if (!details || details.mediaType !== 'tv') return;
    if (episode > 1) {
      changeEpisode(season, episode - 1);
    } else if (season > 1) {
      changeEpisode(season - 1, episodesInSeason(details, season - 1));
    }
  }, [details, season, episode, changeEpisode]);

  /* ------------------- видимость панели и фокус ------------------- */

  const hideTimerRef = useRef<number | null>(null);

  const scheduleHide = useCallback(() => {
    if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      hideTimerRef.current = null;
      setControlsVisible(false);
    }, CONTROLS_AUTOHIDE_MS);
  }, []);

  const showControls = useCallback(() => {
    setControlsVisible(true);
  }, []);

  const hideControls = useCallback(() => {
    setControlsVisible(false);
  }, []);

  const hasEmbed = Boolean(embedUrl);
  const hasEmbedRef = useRef(hasEmbed);
  hasEmbedRef.current = hasEmbed;

  // Фокус следует за видимостью панели
  useEffect(() => {
    if (isDirectRef.current) return undefined;
    const timer = window.setTimeout(() => {
      if (!controlsVisible) setFocus('PLAYER-surface');
      else setFocus(hasEmbedRef.current ? 'PLAYER-toggle' : 'PLAYER-exit');
    }, 0);
    return () => window.clearTimeout(timer);
  }, [controlsVisible]);

  // Источник нашёлся, пока панель открыта, — ставим фокус на «Смотреть»
  useEffect(() => {
    if (!hasEmbed || isDirectRef.current) return undefined;
    const timer = window.setTimeout(() => setFocus('PLAYER-toggle'), 0);
    return () => window.clearTimeout(timer);
  }, [hasEmbed]);

  useEffect(() => {
    if (controlsVisible && hasEmbed) scheduleHide();
  }, [controlsVisible, hasEmbed, scheduleHide]);

  // Любое нажатие при открытой панели откладывает её скрытие; медиа-кнопки пульта
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isDirectRef.current) return;
      if (controlsVisible && embedUrl) scheduleHide();
      switch (event.keyCode) {
        case TV_KEYS.PLAY_PAUSE:
          togglePlay();
          break;
        case TV_KEYS.PLAY:
          if (!isPlaying) togglePlay();
          break;
        case TV_KEYS.PAUSE:
        case TV_KEYS.STOP:
          if (isPlaying) togglePlay();
          break;
        case TV_KEYS.FAST_FORWARD:
          seekBy(SEEK_STEP_SECONDS * 3);
          break;
        case TV_KEYS.REWIND:
          seekBy(-SEEK_STEP_SECONDS * 3);
          break;
        case TV_KEYS.TRACK_NEXT:
        case TV_KEYS.BLUE:
          goNextEpisode();
          break;
        case TV_KEYS.TRACK_PREV:
          goPrevEpisode();
          break;
        default:
          return;
      }
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [controlsVisible, embedUrl, scheduleHide, togglePlay, isPlaying, seekBy, goNextEpisode, goPrevEpisode]);

  useEffect(
    () => () => {
      if (hideTimerRef.current !== null) window.clearTimeout(hideTimerRef.current);
    },
    []
  );

  useBackHandler(() => {
    if (controlsVisible && embedUrl) {
      hideControls();
      return true;
    }
    goBack();
    return true;
  });

  /** OK: сначала пробуем команду через API, если плеер молчит — отдаём пульт плееру. */
  const handleSurfaceEnter = () => {
    if (!hasApiRef.current && probeFailedRef.current) {
      enterDirectMode();
    } else {
      togglePlay();
    }
  };

  const handleSurfaceArrow = (direction: string) => {
    if (direction === 'left') seekBy(-SEEK_STEP_SECONDS);
    else if (direction === 'right') seekBy(SEEK_STEP_SECONDS);
    else showControls();
  };

  const selectOption = (option: SourceOption) => {
    setChosenOptionId(option.id);
    if (option.kind === 'ru') {
      setPreferredPlayerId(PLAYER_BALANCERS.find((b) => b.mode === 'ru-aggregator')?.id ?? '');
      setPreferredRuSource(option.source.id);
    } else {
      setPreferredPlayerId(option.balancerId);
      setPreferredMirror(option.balancerId, option.mirrorId);
    }
  };

  /* ---------------------------- рендер ---------------------------- */

  const title = details?.title ?? '';
  const subtitleParts = [
    details?.mediaType === 'tv' ? `${season} сезон · ${episode} серия` : details?.releaseYear,
    activeOption ? activeOption.label : null,
    activeTranslation ? activeTranslation.name : null,
  ].filter(Boolean);

  let statusMessage: string | null = null;
  if (isDetailsError && !details) {
    statusMessage = 'Не удалось загрузить информацию о тайтле.';
  } else if (isUnreleased) {
    statusMessage = 'Этот тайтл ещё не вышел — смотреть пока нечего.';
  } else if (isResolvingSources) {
    statusMessage = null;
  } else if (!embedUrl) {
    statusMessage = 'Не нашли источников для этого тайтла.';
  }

  const seasons = (details?.seasons ?? []).filter((s) => s.seasonNumber > 0);
  const episodeCount = details ? episodesInSeason(details, season) : 0;

  return (
    <ScreenKeyContext.Provider value={`player-${mediaType}-${numericId}`}>
      <div className="tv-screen tv-player">
        {embedUrl && (
          <iframe
            key={embedUrl}
            ref={iframeRef}
            className="tv-player__frame"
            src={embedUrl}
            title={title}
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
            allowFullScreen
            referrerPolicy="origin"
          />
        )}

        {!isDirect && <PlayerSurface onEnter={handleSurfaceEnter} onArrow={handleSurfaceArrow} />}

        {isResolvingSources && !statusMessage && (
          <div className="tv-player__status">
            <div className="tv-spinner" />
            <p>Ищем источники…</p>
          </div>
        )}

        {statusMessage && (
          <div className="tv-player__status">
            <p>{statusMessage}</p>
          </div>
        )}

        {osd && <div className="tv-player__osd">{osd}</div>}

        {isDirect && (
          <div className="tv-player__direct">
            <Hand size={26} /> Пульт управляет плеером · вернётся к меню через {directSecondsLeft} с
          </div>
        )}

        {(controlsVisible || !embedUrl) && !isDirect && (
          <div className="tv-player__controls">
            <div className="tv-player__heading">
              <div className="tv-player__title">{title}</div>
              <div className="tv-player__subtitle">
                {subtitleParts.join(' · ')}
                {currentTime !== null && ` · ${formatClock(currentTime)}`}
              </div>
            </div>

            <FocusGroup focusKey="PLAYER-panel" isBoundary className="tv-player__panel">
              <ScrollColumn className="tv-player__rows" anchorTop={0}>
                <TvRow rowKey="PLAYER-actions" fixed className="tv-row--actions">
                  <TvButton
                    focusKey="PLAYER-toggle"
                    variant="primary"
                    icon={
                      isPlaying ? (
                        <Pause size={30} fill="currentColor" />
                      ) : (
                        <Play size={30} fill="currentColor" />
                      )
                    }
                    label={isPlaying ? 'Пауза' : 'Смотреть'}
                    disabled={!embedUrl}
                    onSelect={() => {
                      handleSurfaceEnter();
                      hideControls();
                    }}
                  />
                  {hasApi && (
                    <>
                      <TvButton
                        focusKey="PLAYER-rewind"
                        icon={<RotateCcw size={28} />}
                        label="10 с"
                        onSelect={() => seekBy(-SEEK_STEP_SECONDS)}
                      />
                      <TvButton
                        focusKey="PLAYER-forward"
                        icon={<RotateCw size={28} />}
                        label="10 с"
                        onSelect={() => seekBy(SEEK_STEP_SECONDS)}
                      />
                    </>
                  )}
                  {details?.mediaType === 'tv' && (
                    <>
                      <TvButton
                        focusKey="PLAYER-prev"
                        icon={<ChevronLeft size={30} />}
                        label="Пред. серия"
                        disabled={!hasPrev}
                        onSelect={goPrevEpisode}
                      />
                      <TvButton
                        focusKey="PLAYER-next"
                        icon={<ChevronRight size={30} />}
                        label="След. серия"
                        disabled={!hasNext}
                        onSelect={goNextEpisode}
                      />
                    </>
                  )}
                  <TvButton
                    focusKey="PLAYER-direct"
                    icon={<Hand size={28} />}
                    label="Пульт → плеер"
                    disabled={!embedUrl}
                    onSelect={enterDirectMode}
                  />
                  <TvButton
                    focusKey="PLAYER-exit"
                    icon={<X size={28} />}
                    label="Выйти"
                    onSelect={goBack}
                  />
                </TvRow>

                {options.length > 0 && (
                  <TvRow
                    rowKey="PLAYER-sources"
                    title="Источник"
                    className="tv-row--chips"
                    preferredChildFocusKey={activeOption ? `PLAYER-src-${activeOption.id}` : undefined}
                  >
                    {options.map((option) => (
                      <TvButton
                        key={option.id}
                        focusKey={`PLAYER-src-${option.id}`}
                        variant="chip"
                        label={option.label}
                        hint={option.hint ?? undefined}
                        active={option.id === activeOption?.id}
                        onSelect={() => selectOption(option)}
                      />
                    ))}
                  </TvRow>
                )}

                {translations.length > 0 && (
                  <TvRow
                    rowKey="PLAYER-voices"
                    title="Озвучка"
                    className="tv-row--chips"
                    preferredChildFocusKey={`PLAYER-voice-${translationId || 'default'}`}
                  >
                    <TvButton
                      focusKey="PLAYER-voice-default"
                      variant="chip"
                      label="По умолчанию"
                      active={!translationId}
                      onSelect={() => setTranslationId('')}
                    />
                    {translations.map((t) => (
                      <TvButton
                        key={t.id}
                        focusKey={`PLAYER-voice-${t.id}`}
                        variant="chip"
                        label={t.name}
                        hint={t.quality ?? undefined}
                        active={t.id === translationId}
                        onSelect={() => setTranslationId(t.id)}
                      />
                    ))}
                  </TvRow>
                )}

                {details?.mediaType === 'tv' && seasons.length > 1 && (
                  <TvRow
                    rowKey="PLAYER-seasons"
                    title="Сезон"
                    className="tv-row--chips"
                    preferredChildFocusKey={`PLAYER-season-${season}`}
                  >
                    {seasons.map((s) => (
                      <TvButton
                        key={s.seasonNumber}
                        focusKey={`PLAYER-season-${s.seasonNumber}`}
                        variant="chip"
                        label={`${s.seasonNumber} сезон`}
                        active={s.seasonNumber === season}
                        onSelect={() => changeEpisode(s.seasonNumber, 1)}
                      />
                    ))}
                  </TvRow>
                )}

                {details?.mediaType === 'tv' && (
                  <TvRow
                    rowKey="PLAYER-episodes"
                    title="Серия"
                    className="tv-row--chips"
                    preferredChildFocusKey={`PLAYER-ep-${episode}`}
                  >
                    {Array.from({ length: episodeCount }, (_, i) => i + 1).map((n) => (
                      <TvButton
                        key={n}
                        focusKey={`PLAYER-ep-${n}`}
                        variant="chip"
                        className="tv-btn--square"
                        label={String(n)}
                        active={n === episode}
                        onSelect={() => changeEpisode(season, n)}
                      />
                    ))}
                  </TvRow>
                )}
              </ScrollColumn>
            </FocusGroup>

            {embedUrl && !hasApi && (
              <div className="tv-player__tip">
                Если видео не запускается, выберите «Пульт → плеер» и нажмите OK — пульт
                на 30 секунд перейдёт в плеер источника.
              </div>
            )}
          </div>
        )}
      </div>
    </ScreenKeyContext.Provider>
  );
}
