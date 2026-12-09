import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Delete, Keyboard, Languages, Space, Trash2 } from 'lucide-react';
import { useDebounce } from '../../hooks/useDebounce';
import { fetchHomePageDataLite, searchMedia } from '../../services/tmdb';
import { TvMediaGrid, type TvMediaGridItem } from '../components/TvMediaGrid';

const RU_LETTERS = 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя'.split('');
const EN_LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');
const DIGITS = '1234567890'.split('');

export function TvSearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlQuery = searchParams.get('q') ?? '';
  const rawPage = searchParams.get('page');
  const page = rawPage && /^\d+$/.test(rawPage) && Number(rawPage) >= 1 ? Number(rawPage) : 1;
  const [inputValue, setInputValue] = useState(urlQuery);
  const [showKeyboard, setShowKeyboard] = useState(false);
  const [layout, setLayout] = useState<'ru' | 'en'>('ru');

  useEffect(() => {
    setInputValue(urlQuery);
  }, [urlQuery]);

  const debounced = useDebounce(inputValue.trim(), 350);

  // Страница поиска хранится в адресе, чтобы «Назад» из фильма возвращал на неё.
  const setPage = (nextPage: number) => {
    const params: Record<string, string> = {};
    if (urlQuery) params.q = urlQuery;
    if (nextPage > 1) params.page = String(nextPage);
    setSearchParams(params, { replace: true });
  };

  const updateQuery = (next: string) => {
    setInputValue(next);
    const trimmed = next.trim();
    if (trimmed) {
      setSearchParams({ q: next }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  const { data: home } = useQuery({
    queryKey: ['home-page'],
    queryFn: fetchHomePageDataLite,
    staleTime: 1000 * 60 * 10,
  });

  const isSearchActive = debounced.length >= 2;

  const {
    data: searchResults,
    isFetching,
    isPlaceholderData,
  } = useQuery({
    queryKey: ['tv-search', debounced, page],
    queryFn: () => searchMedia(debounced, page),
    enabled: isSearchActive,
    staleTime: 1000 * 60 * 5,
    // Пока грузится следующая страница, оставляем текущую на экране,
    // чтобы не пропадала пагинация и фокус пульта.
    placeholderData: keepPreviousData,
  });
  // Результаты прошлого запроса (другого текста) не показываем как найденные.
  const resolvedQueryRef = useRef('');
  if (searchResults && !isPlaceholderData) {
    resolvedQueryRef.current = debounced;
  }
  const placeholderFromOtherQuery = isPlaceholderData && resolvedQueryRef.current !== debounced;
  const visibleResults = placeholderFromOtherQuery ? undefined : searchResults;

  const rawItems = isSearchActive
    ? visibleResults?.items ?? []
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
    if (isFetching && !visibleResults) {
      headingText = `Ищем «${debounced}»…`;
    } else if (visibleResults?.matchedPerson) {
      headingText = `Фильмография: ${visibleResults.matchedPerson.name}`;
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
        totalPages={isSearchActive ? visibleResults?.totalPages ?? 1 : 1}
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
