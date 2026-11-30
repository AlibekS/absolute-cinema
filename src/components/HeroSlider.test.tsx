import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useUserStore } from '../store/useUserStore';
import { renderWithProviders } from '../test/render';
import type { MediaItem } from '../types/media';
import { HeroSlider } from './HeroSlider';

vi.mock('../hooks/useExternalRatings', () => ({
  useExternalRatings: () => ({ data: null }),
}));

const SLIDES: MediaItem[] = [
  {
    id: 101,
    mediaType: 'movie',
    title: 'Цифровой блокбастер',
    originalTitle: 'Digital Blockbuster',
    overview: 'Описание первого фильма.',
    posterPath: '/p1.jpg',
    backdropPath: '/b1.jpg',
    releaseDate: '2026-01-10',
    releaseYear: '2026',
    voteAverage: 7.9,
    voteCount: 500,
    genreIds: [28, 878],
  },
  {
    id: 202,
    mediaType: 'tv',
    title: 'Главный сериал недели',
    originalTitle: 'Top Weekly Show',
    overview: 'Описание второго тайтла.',
    posterPath: '/p2.jpg',
    backdropPath: '/b2.jpg',
    releaseDate: '2026-02-15',
    releaseYear: '2026',
    voteAverage: 8.4,
    voteCount: 900,
    genreIds: [18],
  },
  {
    id: 303,
    mediaType: 'movie',
    title: 'Третья премьера',
    originalTitle: 'Third Premiere',
    overview: 'Описание третьего фильма.',
    posterPath: '/p3.jpg',
    backdropPath: '/b3.jpg',
    releaseDate: '2026-03-01',
    releaseYear: '2026',
    voteAverage: 7.3,
    voteCount: 300,
    genreIds: [53],
  },
];

beforeEach(() => {
  vi.useFakeTimers();
  useUserStore.setState(useUserStore.getInitialState(), true);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('HeroSlider', () => {
  it('renders slide badges ("Новинка в сети" vs "Горячая новинка") and switches slides via arrows and thumbnails', () => {
    renderWithProviders(
      <HeroSlider items={SLIDES} digitalIds={new Set(['movie:101'])} />
    );

    expect(screen.getByRole('heading', { name: 'Цифровой блокбастер' })).toBeTruthy();
    expect(screen.getByText('Новинка в сети')).toBeTruthy();

    // Next arrow advances to slide 2 (trending -> "Горячая новинка")
    fireEvent.click(screen.getByRole('button', { name: 'Следующий слайд' }));
    expect(screen.getByRole('heading', { name: 'Главный сериал недели' })).toBeTruthy();
    expect(screen.getByText('Горячая новинка')).toBeTruthy();

    // Clicking desktop mini-poster jumps directly to slide 3
    fireEvent.click(screen.getByRole('button', { name: 'Показать слайд: Третья премьера' }));
    expect(screen.getByRole('heading', { name: 'Третья премьера' })).toBeTruthy();

    // Previous arrow goes back to slide 2
    fireEvent.click(screen.getByRole('button', { name: 'Предыдущий слайд' }));
    expect(screen.getByRole('heading', { name: 'Главный сериал недели' })).toBeTruthy();
  });

  it('auto-advances every 8 seconds and pauses while hovered', () => {
    renderWithProviders(
      <HeroSlider items={SLIDES} digitalIds={new Set(['movie:101'])} />
    );

    expect(screen.getByRole('heading', { name: 'Цифровой блокбастер' })).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(8000);
    });
    expect(screen.getByRole('heading', { name: 'Главный сериал недели' })).toBeTruthy();

    // Hover pauses autoplay
    const sliderBox = screen.getByRole('heading', { name: 'Главный сериал недели' }).closest('.group')!;
    fireEvent.mouseEnter(sliderBox);

    act(() => {
      vi.advanceTimersByTime(16000);
    });
    expect(screen.getByRole('heading', { name: 'Главный сериал недели' })).toBeTruthy();

    // Leaving mouse resumes 8s autoplay
    fireEvent.mouseLeave(sliderBox);
    act(() => {
      vi.advanceTimersByTime(8000);
    });
    expect(screen.getByRole('heading', { name: 'Третья премьера' })).toBeTruthy();
  });

  it('supports horizontal touch swipes (>= 40px) without interfering with vertical scroll', () => {
    renderWithProviders(
      <HeroSlider items={SLIDES} digitalIds={new Set(['movie:101'])} />
    );
    const sliderBox = screen.getByRole('heading', { name: 'Цифровой блокбастер' }).closest('.group')!;

    // Vertical scroll gesture must NOT switch slides
    fireEvent.touchStart(sliderBox, { touches: [{ clientX: 200, clientY: 300 }] });
    fireEvent.touchEnd(sliderBox, { changedTouches: [{ clientX: 190, clientY: 120 }] });
    expect(screen.getByRole('heading', { name: 'Цифровой блокбастер' })).toBeTruthy();

    // Left swipe >= 40px advances to next slide
    fireEvent.touchStart(sliderBox, { touches: [{ clientX: 260, clientY: 200 }] });
    fireEvent.touchEnd(sliderBox, { changedTouches: [{ clientX: 180, clientY: 210 }] });
    expect(screen.getByRole('heading', { name: 'Главный сериал недели' })).toBeTruthy();

    // Right swipe >= 40px goes back
    fireEvent.touchStart(sliderBox, { touches: [{ clientX: 120, clientY: 200 }] });
    fireEvent.touchEnd(sliderBox, { changedTouches: [{ clientX: 210, clientY: 205 }] });
    expect(screen.getByRole('heading', { name: 'Цифровой блокбастер' })).toBeTruthy();
  });

  it('toggles watchlist status for the currently active slide', () => {
    renderWithProviders(
      <HeroSlider items={SLIDES} digitalIds={new Set(['movie:101'])} />
    );

    const watchlistBtn = screen.getByRole('button', { name: 'В список' });
    fireEvent.click(watchlistBtn);

    expect(useUserStore.getState().entries['movie:101']?.status).toBe('watchlist');
    expect(screen.getByRole('button', { name: 'В списке' })).toBeTruthy();
  });
});
