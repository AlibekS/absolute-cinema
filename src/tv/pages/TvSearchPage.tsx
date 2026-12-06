import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Delete, Languages, Space, Trash2 } from 'lucide-react';
import { useDebounce } from '../../hooks/useDebounce';
import { fetchHomePageData, searchMedia } from '../../services/tmdb';
import type { MediaItem } from '../../types/media';
import { FocusGroup, ScreenKeyContext, TvButton, TvCard } from '../components/Focusables';
import { mediaCardKey } from '../components/MediaRow';
import { ScrollColumn } from '../components/ScrollColumn';
import { useInitialFocus } from '../hooks';
import { mediaTypeLabel, ratingTone, tmdbImage, titlePath } from '../utils';

const SCREEN = 'search';

const RU_LETTERS = 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя'.split('');
const EN_LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');
const DIGITS = '1234567890'.split('');

/** Последний запрос живёт между заходами на экран (как в приложениях кинотеатров). */
let lastQuery = '';

function ResultsGrid({ items, title }: { items: MediaItem[]; title: string }) {
  const navigate = useNavigate();
  return (
    <div className="tv-search__results">
      <h2 className="tv-row__title">{title}</h2>
      <FocusGroup focusKey="SEARCH-results" className="tv-grid">
        {items.map((item) => (
          <TvCard
            key={`${item.mediaType}-${item.id}`}
            focusKey={mediaCardKey('SEARCH', item)}
            title={item.title}
            caption={item.title}
            subcaption={[item.releaseYear, mediaTypeLabel(item)].filter(Boolean).join(' · ')}
            imageUrl={tmdbImage(item.posterPath, 'w342')}
            badge={
              item.voteAverage > 0
                ? { text: item.voteAverage.toFixed(1), tone: ratingTone(item.voteAverage) }
                : null
            }
            onSelect={() => navigate(titlePath(item.mediaType, item.id))}
          />
        ))}
      </FocusGroup>
    </div>
  );
}

export function TvSearchPage() {
  const [query, setQueryState] = useState(lastQuery);
  const [layout, setLayout] = useState<'ru' | 'en'>('ru');
  const debounced = useDebounce(query.trim(), 450);

  const setQuery = (next: string) => {
    lastQuery = next;
    setQueryState(next);
  };

  const { data: home } = useQuery({
    queryKey: ['home-page'],
    queryFn: fetchHomePageData,
    staleTime: 1000 * 60 * 10,
  });

  const { data: results, isFetching } = useQuery({
    queryKey: ['tv-search', debounced],
    queryFn: () => searchMedia(debounced),
    enabled: debounced.length >= 2,
    staleTime: 1000 * 60 * 5,
  });

  useInitialFocus(SCREEN, 'SEARCH-key-а', true);

  const letters = layout === 'ru' ? RU_LETTERS : EN_LETTERS;
  const showResults = debounced.length >= 2;
  const items = showResults ? results?.items ?? [] : home?.trending ?? [];

  let resultsTitle = 'Популярное сейчас';
  if (showResults) {
    if (isFetching && !results) resultsTitle = 'Ищем…';
    else if (items.length === 0) resultsTitle = 'Ничего не нашлось';
    else resultsTitle = `Результаты по запросу «${debounced}»`;
  }

  return (
    <ScreenKeyContext.Provider value={SCREEN}>
      <div className="tv-screen tv-search">
        <div className="tv-search__keyboard">
          <div className={`tv-search__field ${query ? '' : 'is-empty'}`}>
            {query || 'Название, актёр…'}
            <span className="tv-search__caret" />
          </div>
          <FocusGroup focusKey="SEARCH-keys" className="tv-keyboard">
            {[...letters, ...DIGITS].map((ch) => (
              <TvButton
                key={ch}
                focusKey={`SEARCH-key-${ch}`}
                variant="key"
                label={ch}
                onSelect={() => setQuery(query + ch)}
              />
            ))}
            <TvButton
              focusKey="SEARCH-key-space"
              variant="key"
              className="tv-btn--wide"
              icon={<Space size={28} />}
              onSelect={() => setQuery(query.length > 0 && !/\s$/.test(query) ? `${query} ` : query)}
            />
            <TvButton
              focusKey="SEARCH-key-backspace"
              variant="key"
              icon={<Delete size={28} />}
              onSelect={() => setQuery(query.slice(0, -1))}
            />
            <TvButton
              focusKey="SEARCH-key-clear"
              variant="key"
              icon={<Trash2 size={26} />}
              onSelect={() => setQuery('')}
            />
            <TvButton
              focusKey="SEARCH-key-layout"
              variant="key"
              icon={<Languages size={26} />}
              label={layout === 'ru' ? 'EN' : 'RU'}
              onSelect={() => setLayout(layout === 'ru' ? 'en' : 'ru')}
            />
          </FocusGroup>
        </div>

        <ScrollColumn className="tv-search__scroll" anchorTop={40} keepTopUntil={200}>
          <ResultsGrid items={items} title={resultsTitle} />
        </ScrollColumn>
      </div>
    </ScreenKeyContext.Provider>
  );
}
