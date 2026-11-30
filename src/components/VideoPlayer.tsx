import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ExternalLink,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  Subtitles,
  Tv,
  Volume2,
} from 'lucide-react';
import { buildPlayerUrl, PLAYER_BALANCERS } from '../config/players';
import { makeMediaKey, useUserStore } from '../store/useUserStore';
import type { MediaDetails } from '../types/media';

interface VideoPlayerProps {
  details: MediaDetails;
  kpId?: number | null;
  imdbRating?: number | null;
  kpRating?: number | null;
}

const VOICEOVER_PRESETS = [
  'HDRezka Studio',
  'Дубляж (РФ)',
  'LostFilm',
  'Кубик в Кубе',
  'AniLibria',
  'Оригинал + RU сабы',
];

export function VideoPlayer({ details, kpId, imdbRating, kpRating }: VideoPlayerProps) {
  const preferredPlayerId = useUserStore((s) => s.preferredPlayerId);
  const setPreferredPlayerId = useUserStore((s) => s.setPreferredPlayerId);
  const entry = useUserStore((s) => s.entries[makeMediaKey(details.mediaType, details.id)]);
  const updateProgress = useUserStore((s) => s.updateProgress);

  const [cinemaMode, setCinemaMode] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [season, setSeason] = useState<number>(entry?.season ?? 1);
  const [episode, setEpisode] = useState<number>(entry?.episode ?? 1);
  const [voiceover, setVoiceover] = useState<string>(entry?.voiceover ?? '');
  const [savedToast, setSavedToast] = useState(false);

  // Sync local progress controls if entry loads later (e.g., after cloud sync)
  useEffect(() => {
    if (entry) {
      setSeason(entry.season || 1);
      setEpisode(entry.episode || 1);
      setVoiceover(entry.voiceover || '');
    } else {
      setSeason(1);
      setEpisode(1);
      setVoiceover('');
    }
  }, [details.id, details.mediaType, entry?.season, entry?.episode, entry?.voiceover]);

  useEffect(() => {
    if (!cinemaMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCinemaMode(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cinemaMode]);

  const activeBalancer = useMemo(() => {
    return (
      PLAYER_BALANCERS.find((b) => b.id === preferredPlayerId) ?? PLAYER_BALANCERS[0]
    );
  }, [preferredPlayerId]);

  const embedUrl = useMemo(() => {
    return buildPlayerUrl(activeBalancer, {
      mediaType: details.mediaType,
      tmdbId: details.id,
      imdbId: details.imdbId,
      kpId: kpId ?? details.kpId,
      season,
      episode,
    });
  }, [activeBalancer, details.mediaType, details.id, details.imdbId, details.kpId, kpId, season, episode]);

  const totalSeasons =
    details.seasons && details.seasons.length > 0
      ? details.seasons.length
      : details.numberOfSeasons ?? 1;

  const currentSeasonEpisodes = useMemo(() => {
    const found = details.seasons?.find((s) => s.seasonNumber === season);
    return found?.episodeCount && found.episodeCount > 0 ? found.episodeCount : 24;
  }, [details.seasons, season]);

  const persistProgress = (
    nextSeason: number,
    nextEpisode: number,
    nextVoiceover: string
  ) => {
    updateProgress(
      {
        id: details.id,
        mediaType: details.mediaType,
        title: details.title,
        originalTitle: details.originalTitle,
        posterPath: details.posterPath,
        releaseYear: details.releaseYear,
        imdbRating: imdbRating ?? details.imdbRating,
        kpRating: kpRating ?? details.kpRating,
        tmdbRating: details.voteAverage,
      },
      {
        season: nextSeason,
        episode: nextEpisode,
        voiceover: nextVoiceover,
        markWatching: true,
      }
    );
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 1800);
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
    persistProgress(nextSeason, nextEp, voiceover);
  };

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
        className={`relative rounded-2xl border border-white/[0.08] bg-[#141821] p-3 sm:p-4 ${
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
              onClick={() => setReloadNonce((n) => n + 1)}
              title="Перезагрузить плеер"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#0B0D12] px-3 text-xs font-semibold text-zinc-300 transition-colors hover:border-white/20 hover:text-white"
            >
              <RefreshCw className="h-4 w-4" />
              <span className="hidden sm:inline">Обновить</span>
            </button>

            <a
              href={embedUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Открыть источник в новой вкладке"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#0B0D12] px-3 text-xs font-semibold text-zinc-300 transition-colors hover:border-white/20 hover:text-white"
            >
              <ExternalLink className="h-4 w-4" />
              <span className="hidden sm:inline">Вкладка</span>
            </a>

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

        {/* Strictly 16:9 Responsive Iframe Container */}
        <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-black">
          <iframe
            key={`${activeBalancer.id}-${embedUrl}-${reloadNonce}`}
            src={embedUrl}
            title={`Плеер: ${details.title} (${activeBalancer.label})`}
            className="h-full w-full border-0"
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
            allowFullScreen
            referrerPolicy="origin"
          />
        </div>

        <p className="mt-2.5 text-xs text-zinc-400">
          {activeBalancer.description}
        </p>

        {/* Manual Progress & Voiceover Tracker */}
        <div className="mt-4 rounded-xl border border-white/[0.07] bg-[#0B0D12] p-3.5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Tv className="h-4 w-4 text-[#E53935]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                {details.mediaType === 'tv'
                  ? 'Фиксация прогресса (сезон, серия и озвучка)'
                  : 'Заметка по озвучке и добавление в «Продолжить просмотр»'}
              </h3>
            </div>
            {savedToast && (
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-300">
                <Check className="h-3.5 w-3.5" />
                Сохранено
              </span>
            )}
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

            <div className={details.mediaType === 'tv' ? 'sm:col-span-2 flex items-end' : 'sm:col-span-3 flex items-end'}>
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
