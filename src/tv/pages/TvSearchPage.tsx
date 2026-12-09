import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Delete, Keyboard, Languages, Space, Trash2 } from 'lucide-react';
import { useDebounce } from '../../hooks/useDebounce';
import { fetchHomePageData, searchMedia } from '../../services/tmdb';
import { TvMediaGrid, type TvMediaGridItem } from '../components/TvMediaGrid';

const RU_LETTERS = 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя'.split('');
const EN_LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');
const DIGITS = '1234567890'.split('');

export function TvSearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlQuery = searchParams.get('q') ?? '';
  const [inputValue, setInputValue] = useState(urlQuery);
  const [page, setPage] = useState(1);
  const [showKeyboard, setShowKeyboard] = useState(false);
  const [layout, setLayout] = useState<'ru' | 'en'>('ru');

  useEffect(() => {
    setInputValue(urlQuery);
    setPage(1);
  }, [urlQuery]);

  const debounced = useDebounce(inputValue.trim(), 350);

  const updateQuery = (next: string) => {
    setInputValue(next);
    setPage(1);
    const trimmed = next.trim();
    if (trimmed) {
      setSearchParams({ q: next }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  const { data: home } = useQuery({
    queryKey: ['home-page'],
    queryFn: fetchHomePageData,
    staleTime: 1000 * 60 * 10,
  });

  const isSearchActive = debounced.length >= 2;

  const { data: searchResults, isFetching } = useQuery({
    queryKey: ['tv-search', debounced, page],
    queryFn: () => searchMedia(debounced, page),
    enabled: isSearchActive,
    staleTime: 1000 * 60 * 5,
  });

  const rawItems = isSearchActive
    ? searchResults?.items ?? []
    : home?.trending ?? [];

  const gridItems: TvMediaGridItem[] = rawItems.map((item) => ({
    id: item.id,
    mediaType: item.mediaType,
    title: item.title,
    posterPath: item.posterPath,
    releaseYear: item.releaseYear,
    voteAverage: item.voteAverage,
    genreIds: item.genreIds,
    originalLanguage: item.originalLanguage,
  }));

  const letters = layout === 'ru' ? RU_LETTERS : EN_LETTERS;

  let headingText = 'Популярное сейчас';
  if (isSearchActive) {
    if (isFetching && !searchResults) {
      headingText = `Ищем «${debounced}»…`;
    } else if (searchResults?.matchedPerson) {
      headingText = `Фильмография: ${searchResults.matchedPerson.name}`;
    } else if (gridItems.length === 0) {
      headingText = `По запросу «${debounced}» ничего не найдено`;
    } else {
      headingText = `Результаты: «${debounced}»`;
    }
  }

  return (
    <main className="tv-page">
      <div className="tv-search-bar">
        <input
          type="search"
          className="tv-input tv-search-bar__input"
          value={inputValue}
          onChange={(e) => updateQuery(e.target.value)}
          placeholder="Введите название фильма, сериала или имя актёра…"
          aria-label="Поисковый запрос"
        />
        {inputValue.length > 0 && (
          <button
            type="button"
            className="tv-btn tv-btn--sm"
            onClick={() => updateQuery('')}
          >
            <Trash2 size={18} />
            <span className="tv-btn__text">Очистить</span>
          </button>
        )}
        <button
          type="button"
          className={`tv-btn tv-btn--sm ${showKeyboard ? 'is-active' : ''}`}
          onClick={() => setShowKeyboard((prev) => !prev)}
        >
          <Keyboard size={18} />
          <span className="tv-btn__text">Экранные буквы</span>
        </button>
      </div>

      {showKeyboard && (
        <div className="tv-vk" aria-label="Экранная клавиатура">
          <div className="tv-vk__keys">
            {[...letters, ...DIGITS].map((ch) => (
              <button
                key={ch}
                type="button"
                className="tv-vk__key"
                onClick={() => updateQuery(inputValue + ch)}
              >
                {ch}
              </button>
            ))}
            <button
              type="button"
              className="tv-vk__key tv-vk__key--wide"
              onClick={() =>
                updateQuery(
                  inputValue.length > 0 && !/\s$/.test(inputValue)
                    ? `${inputValue} `
                    : inputValue
                )
              }
              aria-label="Пробел"
            >
              <Space size={18} />
            </button>
            <button
              type="button"
              className="tv-vk__key tv-vk__key--wide"
              onClick={() => updateQuery(inputValue.slice(0, -1))}
              aria-label="Стереть символ"
            >
              <Delete size={18} />
            </button>
            <button
              type="button"
              className="tv-vk__key tv-vk__key--wide"
              onClick={() => setLayout(layout === 'ru' ? 'en' : 'ru')}
            >
              <Languages size={16} />
              <span>{layout === 'ru' ? 'EN' : 'RU'}</span>
            </button>
          </div>
        </div>
      )}

      <div className="tv-section__head">
        <h2 className="tv-section__title">{headingText}</h2>
      </div>

      <TvMediaGrid
        items={gridItems}
        page={isSearchActive ? page : 1}
        totalPages={isSearchActive ? searchResults?.totalPages ?? 1 : 1}
        onPageChange={isSearchActive ? setPage : undefined}
        isLoading={isSearchActive && isFetching}
        emptyText={
          isSearchActive
            ? 'Попробуйте другое название или проверьте раскладку.'
            : 'Введите минимум 2 символа для поиска.'
        }
        maxItems={20}
      />
    </main>
  );
}
