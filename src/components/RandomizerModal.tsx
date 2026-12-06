import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Film, Play, RefreshCw, Shuffle, Star, X } from 'lucide-react';
import { FILTER_GENRES } from '../config/genres';
import { fetchRandomRecommendation, getMediaKey, getPosterUrl } from '../services/tmdb';
import { useUserStore } from '../store/useUserStore';
import type { MediaItem } from '../types/media';
import { formatRating, getRatingBadgeClasses } from '../utils/rating';

export function RandomizerModal() {
  const isOpen = useUserStore((s) => s.isRandomizerOpen);
  const close = useUserStore((s) => s.closeRandomizer);
  const navigate = useNavigate();

  const [category, setCategory] = useState<'movie' | 'tv' | 'anime'>('movie');
  const [genreId, setGenreId] = useState<number | null>(null);
  const [minRating, setMinRating] = useState<number>(7);
  const [result, setResult] = useState<MediaItem | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Titles already suggested since the modal was opened: no repeats within one session.
  const seenKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (isOpen) {
      seenKeysRef.current = new Set();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleRoll = async () => {
    setLoading(true);
    setError(null);
    try {
      const seen = seenKeysRef.current;
      if (result) seen.add(getMediaKey(result));
      const picked = await fetchRandomRecommendation({
        category,
        genreId,
        minRating,
        excludeKeys: seen,
      });
      if (!picked) {
        setError(
          seen.size > 0
            ? 'Новых вариантов по этим критериям больше нет. Попробуйте сменить жанр или снизить минимальный рейтинг.'
            : 'По заданным критериям ничего не нашлось. Попробуйте снизить минимальный рейтинг.'
        );
        setResult(null);
      } else {
        seen.add(getMediaKey(picked));
        setResult(picked);
      }
    } catch {
      setError('Не удалось получить случайный фильм. Попробуйте ещё раз.');
    } finally {
      setLoading(false);
    }
  };

  const handleWatch = () => {
    if (!result) return;
    close();
    navigate(`/watch/${result.mediaType}/${result.id}`);
  };

  const posterUrl = result ? getPosterUrl(result.posterPath, 'w500') : null;
  const rating = result ? result.imdbRating ?? result.voteAverage : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="randomizer-title"
    >
      <div className="relative max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/10 bg-[#141821] p-5 shadow-2xl sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E53935]/15 text-[#E53935]">
              <Shuffle className="h-5 w-5" />
            </span>
            <div>
              <h2 id="randomizer-title" className="font-display text-lg font-bold text-white">
                Что посмотреть?
              </h2>
              <p className="text-xs text-zinc-400">
                Случайный выбор по жанру и рейтингу
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Закрыть"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Criteria Controls */}
        <div className="mt-5 space-y-4">
          {/* Category */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Тип контента
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'movie', label: 'Фильмы' },
                  { id: 'tv', label: 'Сериалы' },
                  { id: 'anime', label: 'Аниме' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategory(tab.id)}
                  className={`h-11 rounded-xl border text-sm font-semibold transition-colors ${
                    category === tab.id
                      ? 'border-[#E53935] bg-[#E53935] text-white'
                      : 'border-white/10 bg-[#0B0D12] text-zinc-300 hover:border-white/20'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Genre */}
          <div>
            <label
              htmlFor="randomizer-genre"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-zinc-400"
            >
              Жанр
            </label>
            <select
              id="randomizer-genre"
              value={genreId ?? ''}
              onChange={(e) => setGenreId(e.target.value ? Number(e.target.value) : null)}
              className="h-11 w-full rounded-xl border border-white/10 bg-[#0B0D12] px-3 text-sm text-zinc-100 focus:border-[#E53935] focus:outline-none"
            >
              <option value="">Любой жанр</option>
              {FILTER_GENRES.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>

          {/* Min Rating */}
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-semibold uppercase tracking-wider text-zinc-400">
                Минимальный рейтинг IMDb / TMDb
              </span>
              <span className="inline-flex items-center gap-1 font-bold text-[#F5C518]">
                <Star className="h-3.5 w-3.5 fill-current" />
                от {minRating}.0
              </span>
            </div>
            <input
              type="range"
              min={5}
              max={9}
              step={0.5}
              value={minRating}
              onChange={(e) => setMinRating(parseFloat(e.target.value))}
              className="h-2 w-full cursor-pointer accent-[#E53935]"
            />
            <div className="mt-1 flex justify-between text-[11px] text-zinc-500">
              <span>5.0</span>
              <span>6.0</span>
              <span>7.0</span>
              <span>8.0</span>
              <span>9.0</span>
            </div>
          </div>
        </div>

        {/* Result Card */}
        {error && (
          <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        {result && (
          <div className="mt-5 flex gap-4 rounded-xl border border-white/10 bg-[#0B0D12] p-3.5">
            <div className="h-36 w-24 shrink-0 overflow-hidden rounded-lg bg-[#141821]">
              {posterUrl ? (
                <img
                  src={posterUrl}
                  alt={result.title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-zinc-600">
                  <Film className="h-6 w-6" />
                </div>
              )}
            </div>
            <div className="flex min-w-0 flex-1 flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-white line-clamp-2">
                    {result.title}
                  </h3>
                  {rating > 0 && (
                    <span
                      className={`shrink-0 rounded-md border px-1.5 py-0.5 text-xs font-bold ${getRatingBadgeClasses(
                        rating
                      )}`}
                    >
                      {formatRating(rating)}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-zinc-400">
                  {result.releaseYear || '—'} ·{' '}
                  {result.mediaType === 'tv' ? 'Сериал' : 'Фильм'}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-zinc-300 line-clamp-3">
                  {result.overview || 'Описание отсутствует.'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleWatch}
                className="mt-3 inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#E53935] px-4 text-xs font-bold text-white transition-colors hover:bg-[#F44336]"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Перейти к просмотру</span>
              </button>
            </div>
          </div>
        )}

        {/* Primary Action */}
        <div className="mt-5 flex gap-2.5">
          <button
            type="button"
            onClick={handleRoll}
            disabled={loading}
            className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-[#E53935] px-5 text-sm font-bold text-white transition-colors hover:bg-[#F44336] disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>{result ? 'Подобрать другой вариант' : 'Подобрать случайный тайтл'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
