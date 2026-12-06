import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchCatalogPage } from '../../services/tmdb';
import type { CatalogCategory, CatalogFilters, MediaItem } from '../../types/media';
import { Backdrop } from '../components/Backdrop';
import { ScreenKeyContext } from '../components/Focusables';
import { InfoPanel } from '../components/InfoPanel';
import { MediaRow, SkeletonRow } from '../components/MediaRow';
import { ScrollColumn } from '../components/ScrollColumn';
import { useInitialFocus } from '../hooks';
import { tmdbImage } from '../utils';

type Section = 'movies' | 'series' | 'anime';

interface RowSpec {
  id: string;
  title: string;
  genreIds: number[];
  sortBy: CatalogFilters['sortBy'];
  minRating?: number;
}

const COMMON_ROWS: RowSpec[] = [
  { id: 'popular', title: 'Популярное', genreIds: [], sortBy: 'popularity.desc' },
  { id: 'top', title: 'Высокий рейтинг', genreIds: [], sortBy: 'vote_average.desc' },
];

const SECTION_CONFIG: Record<Section, { category: CatalogCategory; rows: RowSpec[] }> = {
  movies: {
    category: 'movie',
    rows: [
      ...COMMON_ROWS,
      { id: 'g28', title: 'Боевики', genreIds: [28], sortBy: 'popularity.desc' },
      { id: 'g35', title: 'Комедии', genreIds: [35], sortBy: 'popularity.desc' },
      { id: 'g878', title: 'Фантастика', genreIds: [878], sortBy: 'popularity.desc' },
      { id: 'g53', title: 'Триллеры', genreIds: [53], sortBy: 'popularity.desc' },
      { id: 'g18', title: 'Драмы', genreIds: [18], sortBy: 'popularity.desc' },
      { id: 'g27', title: 'Ужасы', genreIds: [27], sortBy: 'popularity.desc' },
      { id: 'g14', title: 'Фэнтези', genreIds: [14], sortBy: 'popularity.desc' },
      { id: 'g80', title: 'Криминал', genreIds: [80], sortBy: 'popularity.desc' },
      { id: 'g10749', title: 'Мелодрамы', genreIds: [10749], sortBy: 'popularity.desc' },
      { id: 'g10751', title: 'Для всей семьи', genreIds: [10751], sortBy: 'popularity.desc' },
      { id: 'g16', title: 'Мультфильмы', genreIds: [16], sortBy: 'popularity.desc' },
      { id: 'g99', title: 'Документальные', genreIds: [99], sortBy: 'popularity.desc' },
    ],
  },
  series: {
    category: 'tv',
    rows: [
      ...COMMON_ROWS,
      { id: 'g18', title: 'Драмы', genreIds: [18], sortBy: 'popularity.desc' },
      { id: 'g80', title: 'Криминал', genreIds: [80], sortBy: 'popularity.desc' },
      { id: 'g10765', title: 'Фантастика и фэнтези', genreIds: [10765], sortBy: 'popularity.desc' },
      { id: 'g35', title: 'Комедии', genreIds: [35], sortBy: 'popularity.desc' },
      { id: 'g10759', title: 'Боевики и приключения', genreIds: [10759], sortBy: 'popularity.desc' },
      { id: 'g9648', title: 'Детективы', genreIds: [9648], sortBy: 'popularity.desc' },
      { id: 'g99', title: 'Документальные', genreIds: [99], sortBy: 'popularity.desc' },
      { id: 'g10751', title: 'Для всей семьи', genreIds: [10751], sortBy: 'popularity.desc' },
    ],
  },
  anime: {
    category: 'anime',
    rows: [
      ...COMMON_ROWS,
      { id: 'fresh', title: 'Новые сезоны', genreIds: [], sortBy: 'primary_release_date.desc', minRating: 6 },
      { id: 'g10759', title: 'Экшен и приключения', genreIds: [10759], sortBy: 'popularity.desc' },
      { id: 'g10765', title: 'Фантастика и фэнтези', genreIds: [10765], sortBy: 'popularity.desc' },
      { id: 'g35', title: 'Комедии', genreIds: [35], sortBy: 'popularity.desc' },
      { id: 'g18', title: 'Драмы', genreIds: [18], sortBy: 'popularity.desc' },
      { id: 'g9648', title: 'Детективы и мистика', genreIds: [9648], sortBy: 'popularity.desc' },
    ],
  },
};

/** Сколько рядов ниже текущего подгружать заранее. */
const PRELOAD_ROWS_AHEAD = 2;

/** Запоминаем глубину прокрутки раздела, чтобы «Назад» из карточки фильма вернул на тот же ряд. */
const lastRowBySection = new Map<Section, number>();

function CatalogRow({
  section,
  category,
  spec,
  onFocusItem,
}: {
  section: Section;
  category: CatalogCategory;
  spec: RowSpec;
  onFocusItem: (item: MediaItem) => void;
}) {
  const filters: CatalogFilters = {
    category,
    genreIds: spec.genreIds,
    yearFrom: null,
    yearTo: null,
    minRating: spec.minRating ?? 0,
    sortBy: spec.sortBy,
  };

  const { data, isLoading } = useQuery({
    queryKey: ['tv-catalog-row', category, spec.id],
    queryFn: () => fetchCatalogPage(filters, 1),
    staleTime: 1000 * 60 * 30,
  });

  if (isLoading) return <SkeletonRow />;

  return (
    <MediaRow
      rowKey={`${section.toUpperCase()}-${spec.id}`}
      title={spec.title}
      items={data?.items ?? []}
      onFocusItem={onFocusItem}
    />
  );
}

export function TvCatalogPage({ section }: { section: Section }) {
  const config = SECTION_CONFIG[section];
  const screenKey = `catalog-${section}`;
  const [focusedItem, setFocusedItem] = useState<MediaItem | null>(null);
  const [focusedRow, setFocusedRow] = useState(() => lastRowBySection.get(section) ?? 0);

  const firstRowKey = `${section.toUpperCase()}-${config.rows[0].id}`;
  const { data: firstRowData } = useQuery({
    queryKey: ['tv-catalog-row', config.category, config.rows[0].id],
    queryFn: () =>
      fetchCatalogPage(
        {
          category: config.category,
          genreIds: [],
          yearFrom: null,
          yearTo: null,
          minRating: 0,
          sortBy: config.rows[0].sortBy,
        },
        1
      ),
    staleTime: 1000 * 60 * 30,
  });

  useInitialFocus(screenKey, firstRowKey, Boolean(firstRowData));

  const shown = focusedItem ?? firstRowData?.items?.[0] ?? null;
  const backdropUrl = shown
    ? tmdbImage(shown.backdropPath, 'w1280') ?? tmdbImage(shown.posterPath, 'w780')
    : null;

  return (
    <ScreenKeyContext.Provider value={screenKey}>
      <div className="tv-screen tv-home">
        <Backdrop url={backdropUrl} />
        <InfoPanel item={shown} />
        <ScrollColumn className="tv-home__rows" clampToEnd={false}>
          {config.rows.map((spec, index) =>
            index <= focusedRow + PRELOAD_ROWS_AHEAD ? (
              <CatalogRow
                key={`${section}-${spec.id}`}
                section={section}
                category={config.category}
                spec={spec}
                onFocusItem={(item) => {
                  setFocusedItem(item);
                  lastRowBySection.set(section, index);
                  if (index !== focusedRow) setFocusedRow(index);
                }}
              />
            ) : (
              <SkeletonRow key={`${section}-${spec.id}`} />
            )
          )}
        </ScrollColumn>
      </div>
    </ScreenKeyContext.Provider>
  );
}
