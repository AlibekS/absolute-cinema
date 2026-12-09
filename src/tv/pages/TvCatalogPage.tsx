import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import { fetchCatalogPage } from '../../services/tmdb';
import type { CatalogCategory, CatalogFilters } from '../../types/media';
import { TvMediaGrid, type TvMediaGridItem } from '../components/TvMediaGrid';

type Section = 'movies' | 'series' | 'anime';
type SortOption = CatalogFilters['sortBy'];

interface GenreChip {
  id: number | null;
  label: string;
}

const SORT_OPTIONS: Array<{ value: SortOption; label: string }> = [
  { value: 'popularity.desc', label: 'Популярные' },
  { value: 'vote_average.desc', label: 'Высокий рейтинг' },
  { value: 'primary_release_date.desc', label: 'Новинки' },
];

const SECTION_META: Record<
  Section,
  { title: string; category: CatalogCategory; genres: GenreChip[] }
> = {
  movies: {
    title: 'Фильмы',
    category: 'movie',
    genres: [
      { id: null, label: 'Все жанры' },
      { id: 28, label: 'Боевики' },
      { id: 35, label: 'Комедии' },
      { id: 878, label: 'Фантастика' },
      { id: 53, label: 'Триллеры' },
      { id: 18, label: 'Драмы' },
      { id: 27, label: 'Ужасы' },
      { id: 14, label: 'Фэнтези' },
      { id: 80, label: 'Криминал' },
      { id: 16, label: 'Мультфильмы' },
    ],
  },
  series: {
    title: 'Сериалы',
    category: 'tv',
    genres: [
      { id: null, label: 'Все жанры' },
      { id: 18, label: 'Драмы' },
      { id: 80, label: 'Криминал' },
      { id: 10765, label: 'Фантастика и фэнтези' },
      { id: 35, label: 'Комедии' },
      { id: 10759, label: 'Боевики и приключения' },
      { id: 9648, label: 'Детективы' },
      { id: 99, label: 'Документальные' },
    ],
  },
  anime: {
    title: 'Аниме',
    category: 'anime',
    genres: [
      { id: null, label: 'Все жанры' },
      { id: 10759, label: 'Экшен и приключения' },
      { id: 10765, label: 'Фантастика и фэнтези' },
      { id: 35, label: 'Комедии' },
      { id: 18, label: 'Драмы' },
      { id: 9648, label: 'Детективы и мистика' },
    ],
  },
};

const DEFAULT_SORT: SortOption = 'popularity.desc';
const MAX_PAGE = 500;

function parsePage(raw: string | null): number {
  if (!raw || !/^\d+$/.test(raw)) return 1;
  const num = Number(raw);
  return num >= 1 && num <= MAX_PAGE ? num : 1;
}

export function TvCatalogPage({ section }: { section: Section }) {
  const meta = SECTION_META[section];
  // Фильтры и страница хранятся в адресе, чтобы «Назад» из фильма возвращал туда же.
  const [searchParams, setSearchParams] = useSearchParams();
  const rawSort = searchParams.get('sort');
  const sortBy: SortOption =
    SORT_OPTIONS.find((opt) => opt.value === rawSort)?.value ?? DEFAULT_SORT;
  const rawGenre = searchParams.get('genre');
  const genreId: number | null =
    meta.genres.find((g) => g.id !== null && String(g.id) === rawGenre)?.id ?? null;
  const page = parsePage(searchParams.get('page'));

  const updateParams = (next: { sort?: SortOption; genre?: number | null; page?: number }) => {
    const nextSort = next.sort ?? sortBy;
    const nextGenre = next.genre !== undefined ? next.genre : genreId;
    const nextPage = next.page ?? page;
    const params: Record<string, string> = {};
    if (nextSort !== DEFAULT_SORT) params.sort = nextSort;
    if (nextGenre !== null) params.genre = String(nextGenre);
    if (nextPage > 1) params.page = String(nextPage);
    setSearchParams(params, { replace: true });
  };

  const filters: CatalogFilters = {
    category: meta.category,
    genreIds: genreId !== null ? [genreId] : [],
    yearFrom: null,
    yearTo: null,
    minRating: 0,
    sortBy,
  };

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['tv-catalog', meta.category, sortBy, genreId ?? 'all', page],
    queryFn: () => fetchCatalogPage(filters, page),
    staleTime: 1000 * 60 * 20,
    // Пока грузится новая страница, показываем старую: кнопки пагинации
    // не исчезают и фокус пульта не теряется.
    placeholderData: keepPreviousData,
  });

  const gridItems: TvMediaGridItem[] = (data?.items ?? []).map((item) => ({
    id: item.id,
    mediaType: item.mediaType,
    title: item.title,
    posterPath: item.posterPath,
    releaseYear: item.releaseYear,
    voteAverage: item.voteAverage,
    genreIds: item.genreIds,
    originalLanguage: item.originalLanguage,
  }));

  return (
    <main className="tv-page">
      <div className="tv-page-head">
        <h1>{meta.title}</h1>
        <div className="tv-filter-group" aria-label="Сортировка">
          {SORT_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`tv-chip ${sortBy === opt.value ? 'is-active' : ''}`}
              onClick={() => updateParams({ sort: opt.value, page: 1 })}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="tv-tabs" aria-label="Жанры">
        {meta.genres.map((g) => (
          <button
            key={g.id ?? 'all'}
            type="button"
            className={`tv-chip tv-chip--subtle ${genreId === g.id ? 'is-active' : ''}`}
            onClick={() => updateParams({ genre: g.id, page: 1 })}
          >
            {g.label}
          </button>
        ))}
      </div>

      {isError && !data ? (
        <div className="tv-empty">
          <p>Не удалось загрузить каталог.</p>
          <button type="button" className="tv-btn tv-btn--primary" onClick={() => void refetch()}>
            <RotateCcw size={18} />
            <span className="tv-btn__text">Повторить</span>
          </button>
        </div>
      ) : (
        <TvMediaGrid
          items={gridItems}
          page={page}
          totalPages={data?.totalPages ?? 1}
          onPageChange={(nextPage) => updateParams({ page: nextPage })}
          isLoading={isLoading}
          maxItems={20}
        />
      )}
    </main>
  );
}
