import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bookmark, BookmarkCheck, Clapperboard, Heart, Play, RotateCcw } from 'lucide-react';
import { useExternalRatings } from '../../hooks/useExternalRatings';
import { fetchMediaDetails, fetchTvSeasonEpisodes, type EpisodeSummary } from '../../services/tmdb';
import { makeMediaKey, useUserStore } from '../../store/useUserStore';
import type { MediaDetails, MediaType, VideoTrailer } from '../../types/media';
import { formatRuntime } from '../../utils/rating';
import { formatReleaseDateRu, isUnreleasedMedia } from '../../utils/release';
import { Backdrop } from '../components/Backdrop';
import { ScreenKeyContext, TvButton, TvCard, TvRow } from '../components/Focusables';
import { MetaLine, RatingBadge } from '../components/InfoPanel';
import { MediaRow } from '../components/MediaRow';
import { ScrollColumn } from '../components/ScrollColumn';
import { TrailerOverlay } from '../components/TrailerOverlay';
import { useBackHandler, useGoBack, useInitialFocus } from '../hooks';
import { mediaTypeLabel, playPath, pluralRu, tmdbImage } from '../utils';

function pickTrailer(videos: VideoTrailer[]): VideoTrailer | null {
  const youtube = videos.filter((v) => v.site === 'YouTube');
  return (
    youtube.find((v) => v.type === 'Trailer' && v.iso6391 === 'ru') ??
    youtube.find((v) => v.type === 'Trailer') ??
    youtube[0] ??
    null
  );
}

function buildFallbackEpisodes(count: number): EpisodeSummary[] {
  return Array.from({ length: Math.max(1, count) }, (_, i) => ({
    episodeNumber: i + 1,
    name: `Серия ${i + 1}`,
    overview: '',
    stillPath: null,
    airDate: null,
    runtime: null,
  }));
}

function SeasonsAndEpisodes({
  details,
  currentSeason,
  currentEpisode,
  hasProgress,
}: {
  details: MediaDetails;
  currentSeason: number;
  currentEpisode: number;
  hasProgress: boolean;
}) {
  const navigate = useNavigate();
  const seasons = useMemo(
    () => (details.seasons ?? []).filter((s) => s.seasonNumber > 0),
    [details.seasons]
  );
  const [season, setSeason] = useState(() =>
    seasons.some((s) => s.seasonNumber === currentSeason)
      ? currentSeason
      : seasons[0]?.seasonNumber ?? 1
  );
  // Переключение сезона при фокусе — с задержкой, чтобы не дёргать API на каждом шаге
  const pendingSeasonRef = useRef<number | null>(null);
  const seasonTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (seasonTimerRef.current !== null) window.clearTimeout(seasonTimerRef.current);
    },
    []
  );

  const scheduleSeason = (value: number) => {
    pendingSeasonRef.current = value;
    if (seasonTimerRef.current !== null) window.clearTimeout(seasonTimerRef.current);
    seasonTimerRef.current = window.setTimeout(() => {
      seasonTimerRef.current = null;
      if (pendingSeasonRef.current !== null) setSeason(pendingSeasonRef.current);
    }, 300);
  };

  const seasonInfo = seasons.find((s) => s.seasonNumber === season);
  const { data: episodesData, isLoading } = useQuery({
    queryKey: ['tv-season-episodes', details.id, season],
    queryFn: () => fetchTvSeasonEpisodes(details.id, season),
    staleTime: 1000 * 60 * 60,
  });

  const episodes =
    episodesData && episodesData.length > 0
      ? episodesData
      : buildFallbackEpisodes(seasonInfo?.episodeCount ?? 12);

  const preferredEpisodeKey =
    season === currentSeason ? `DETAILS-ep-${season}-${currentEpisode}` : undefined;

  return (
    <>
      {seasons.length > 1 && (
        <TvRow rowKey="DETAILS-seasons" title="Сезоны" className="tv-row--chips"
          preferredChildFocusKey={`DETAILS-season-${season}`}>
          {seasons.map((s) => (
            <TvButton
              key={s.seasonNumber}
              focusKey={`DETAILS-season-${s.seasonNumber}`}
              variant="chip"
              label={`${s.seasonNumber} сезон`}
              active={s.seasonNumber === season}
              onSelect={() => setSeason(s.seasonNumber)}
              onFocused={() => scheduleSeason(s.seasonNumber)}
            />
          ))}
        </TvRow>
      )}
      <TvRow
        rowKey="DETAILS-episodes"
        title={seasons.length > 1 ? `Серии · ${season} сезон` : 'Серии'}
        subtitle={isLoading ? 'загрузка…' : undefined}
        preferredChildFocusKey={preferredEpisodeKey}
      >
        {episodes.map((ep) => {
          const isCurrent =
            hasProgress && season === currentSeason && ep.episodeNumber === currentEpisode;
          const sub = [
            ep.runtime ? formatRuntime(ep.runtime) : null,
            ep.airDate ? formatReleaseDateRu(ep.airDate) : null,
          ]
            .filter(Boolean)
            .join(' · ');
          return (
            <TvCard
              key={`${season}-${ep.episodeNumber}`}
              focusKey={`DETAILS-ep-${season}-${ep.episodeNumber}`}
              variant="episode"
              title={ep.name}
              caption={`${ep.episodeNumber}. ${ep.name}`}
              subcaption={sub || undefined}
              imageUrl={tmdbImage(ep.stillPath, 'w300')}
              label={isCurrent ? 'Вы остановились здесь' : undefined}
              active={isCurrent}
              onSelect={() => navigate(playPath('tv', details.id, season, ep.episodeNumber))}
            />
          );
        })}
      </TvRow>
    </>
  );
}

export function TvDetailsPage() {
  const { type, id } = useParams<{ type: string; id: string }>();
  const mediaType: MediaType = type === 'tv' ? 'tv' : 'movie';
  const numericId = Number(id);
  const navigate = useNavigate();
  const goBack = useGoBack();
  const screenKey = `details-${mediaType}-${numericId}`;
  const [trailer, setTrailer] = useState<VideoTrailer | null>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const getHero = useCallback(() => heroRef.current, []);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['media-details', mediaType, numericId],
    queryFn: () => fetchMediaDetails(mediaType, numericId),
    enabled: Number.isFinite(numericId) && numericId > 0,
    staleTime: 1000 * 60 * 20,
  });
  const details = data?.details;

  const { data: ext } = useExternalRatings({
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

  const entry = useUserStore((s) => s.entries[makeMediaKey(mediaType, numericId)]);
  const setMediaStatus = useUserStore((s) => s.setMediaStatus);
  const toggleFavorite = useUserStore((s) => s.toggleFavorite);

  useInitialFocus(screenKey, 'DETAILS-play', Boolean(details));

  useBackHandler(() => {
    goBack();
    return true;
  }, !trailer);

  if (isError && !details) {
    return (
      <div className="tv-screen tv-details tv-center">
        <div className="tv-empty">
          <p>Не удалось загрузить информацию о тайтле.</p>
          <TvButton
            focusKey="DETAILS-play"
            variant="primary"
            icon={<RotateCcw size={28} />}
            label="Повторить"
            onSelect={() => void refetch()}
          />
        </div>
      </div>
    );
  }

  if (isLoading || !details) {
    return (
      <div className="tv-screen tv-details tv-center">
        <div className="tv-spinner" />
      </div>
    );
  }

  const mediaPayload = {
    id: details.id,
    mediaType: details.mediaType,
    title: details.title,
    originalTitle: details.originalTitle,
    posterPath: details.posterPath,
    releaseYear: details.releaseYear,
    imdbRating: ext?.imdbRating ?? null,
    kpRating: ext?.kpRating ?? null,
    tmdbRating: details.voteAverage,
  };

  const isUnreleased = isUnreleasedMedia(details);
  const isTv = details.mediaType === 'tv';
  const hasProgress = Boolean(entry && (entry.status === 'watching' || entry.status === 'on_hold'));
  const season = entry?.season ?? 1;
  const episode = entry?.episode ?? 1;
  const trailerVideo = pickTrailer(details.videos ?? []);
  const inWatchlist = entry?.status === 'watchlist';
  const isFavorite = Boolean(entry?.isFavorite);

  let playLabel = 'Смотреть';
  if (isTv) {
    playLabel = hasProgress
      ? `Продолжить · ${season} сезон, ${episode} серия`
      : 'Смотреть 1 серию';
  } else if (hasProgress) {
    playLabel = 'Продолжить просмотр';
  }

  const releaseText = formatReleaseDateRu(details.releaseDate);
  const seasonsCount = details.numberOfSeasons ?? details.seasons?.length ?? 0;
  const related = (details.recommendations.length > 0
    ? details.recommendations
    : details.similar
  ).slice(0, 20);
  const cast = details.cast.slice(0, 5).map((c) => c.name);

  return (
    <ScreenKeyContext.Provider value={screenKey}>
      <div className="tv-screen tv-details">
        <Backdrop
          url={tmdbImage(details.backdropPath, 'w1280') ?? tmdbImage(details.posterPath, 'w780')}
          delayMs={0}
          variant="details"
        />

        <ScrollColumn className="tv-details__scroll" anchorTop={80}>
          <div className="tv-details__hero" ref={heroRef}>
            <div className="tv-info__eyebrow">{mediaTypeLabel(details)}</div>
            <h1 className="tv-details__title">{details.title}</h1>
            {details.originalTitle && details.originalTitle !== details.title && (
              <div className="tv-details__original">{details.originalTitle}</div>
            )}

            <div className="tv-details__ratings">
              <RatingBadge source="IMDb" score={ext?.imdbRating ?? details.imdbRating} />
              <RatingBadge source="КП" score={ext?.kpRating ?? details.kpRating} />
              <RatingBadge source="TMDb" score={details.voteAverage} />
            </div>

            <MetaLine
              parts={[
                details.certification && (
                  <span className="tv-age">{details.certification}</span>
                ),
                details.releaseYear,
                details.countries.slice(0, 2).join(', '),
                isTv
                  ? seasonsCount > 0 &&
                    `${seasonsCount} ${pluralRu(seasonsCount, 'сезон', 'сезона', 'сезонов')}`
                  : formatRuntime(details.runtime),
                details.genres
                  .slice(0, 3)
                  .map((g) => g.name)
                  .join(', '),
              ]}
            />

            {details.overview && <p className="tv-details__overview">{details.overview}</p>}

            <div className="tv-details__people">
              {details.director && (
                <div>
                  <span>Режиссёр:</span> {details.director}
                </div>
              )}
              {cast.length > 0 && (
                <div>
                  <span>В ролях:</span> {cast.join(', ')}
                </div>
              )}
            </div>

            {isUnreleased && (
              <div className="tv-details__notice">
                Ещё не вышел{releaseText ? ` · премьера ${releaseText}` : ''}. Пока доступен
                только трейлер.
              </div>
            )}

            <TvRow
              rowKey="DETAILS-actions"
              fixed
              className="tv-row--actions"
              revealTarget={getHero}
            >
              {!isUnreleased && (
                <TvButton
                  focusKey="DETAILS-play"
                  variant="primary"
                  icon={<Play size={30} fill="currentColor" />}
                  label={playLabel}
                  onSelect={() =>
                    navigate(
                      playPath(
                        details.mediaType,
                        details.id,
                        isTv ? season : undefined,
                        isTv ? episode : undefined
                      )
                    )
                  }
                />
              )}
              {trailerVideo && (
                <TvButton
                  focusKey={isUnreleased ? 'DETAILS-play' : 'DETAILS-trailer'}
                  variant={isUnreleased ? 'primary' : 'secondary'}
                  icon={<Clapperboard size={28} />}
                  label="Трейлер"
                  onSelect={() => setTrailer(trailerVideo)}
                />
              )}
              <TvButton
                focusKey="DETAILS-watchlist"
                icon={inWatchlist ? <BookmarkCheck size={28} /> : <Bookmark size={28} />}
                label={inWatchlist ? 'В списке' : 'Буду смотреть'}
                active={inWatchlist}
                onSelect={() => setMediaStatus(mediaPayload, inWatchlist ? null : 'watchlist')}
              />
              <TvButton
                focusKey="DETAILS-favorite"
                icon={<Heart size={28} fill={isFavorite ? 'currentColor' : 'none'} />}
                label={isFavorite ? 'В избранном' : 'В избранное'}
                active={isFavorite}
                onSelect={() => toggleFavorite(mediaPayload)}
              />
            </TvRow>
          </div>

          {isTv && !isUnreleased && (
            <SeasonsAndEpisodes
              details={details}
              currentSeason={season}
              currentEpisode={episode}
              hasProgress={hasProgress}
            />
          )}

          <MediaRow
            rowKey="DETAILS-related"
            title={details.recommendations.length > 0 ? 'Рекомендуем' : 'Похожие'}
            items={related}
          />
        </ScrollColumn>

        {trailer && <TrailerOverlay trailer={trailer} onClose={() => setTrailer(null)} />}
      </div>
    </ScreenKeyContext.Provider>
  );
}
