import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../services/tmdb', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/tmdb')>();
  return {
    ...actual,
    fetchHomePageData: vi.fn(),
    fetchHomePageDataLite: vi.fn(),
    fetchMediaDetails: vi.fn(),
    fetchCatalogPage: vi.fn(),
  };
});

vi.mock('../services/ratings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/ratings')>();
  return {
    ...actual,
    fetchExternalRatings: vi.fn(),
  };
});

vi.mock('../services/ruPlayers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/ruPlayers')>();
  return {
    ...actual,
    fetchRuPlayers: vi.fn(),
  };
});

import { fetchExternalRatings } from '../services/ratings';
import { fetchRuPlayers } from '../services/ruPlayers';
import {
  fetchCatalogPage,
  fetchHomePageData,
  fetchHomePageDataLite,
  fetchMediaDetails,
} from '../services/tmdb';
import { makeTvDetails } from '../test/fixtures';
import { currentLocation, renderWithProviders } from '../test/render';
import { TvWatchPage } from './pages/TvWatchPage';
import { TV_KEYS } from './platform/keys';
import { TV_PLAYER_SANDBOX } from './tvPlayers';
import { TV_USER_STORE_KEY, useTvStore } from './tvStore';
import { TvApp } from './TvApp';

const SAMPLE_RU_SOURCES = [
  {
    id: 'kodik',
    name: 'Kodik',
    iframeUrl: 'https://kodikplayer.com/find-player?kinopoiskID=464963',
    quality: '1080p',
    translations: [],
    hasSwitchableTranslations: false,
  },
  {
    id: 'turbo',
    name: 'Turbo',
    iframeUrl: 'https://turbo.example/embed/464963',
    quality: null,
    translations: [],
    hasSwitchableTranslations: false,
  },
  {
    id: 'vibix',
    name: 'Vibix',
    iframeUrl: 'https://vibix.example/embed/464963',
    quality: null,
    translations: [],
    hasSwitchableTranslations: false,
  },
  {
    id: 'vidsrc-mirror',
    name: 'VidSrc',
    iframeUrl: 'https://vidsrc.sh/embed/tv/1399/1/1',
    quality: null,
    translations: [],
    hasSwitchableTranslations: false,
  },
  {
    id: '2embed-mirror',
    name: '2Embed',
    iframeUrl: 'https://www.2embed.cc/embedtv/1399&s=1&e=1',
    quality: null,
    translations: [],
    hasSwitchableTranslations: false,
  },
  {
    id: 'alloha',
    name: 'Alloha',
    iframeUrl: 'https://alloha.example/embed/464963',
    quality: '1080p',
    translations: [],
    hasSwitchableTranslations: false,
  },
  {
    id: 'collaps',
    name: 'Collaps',
    iframeUrl: 'https://collaps.example/embed/464963',
    quality: '1080p',
    translations: [],
    hasSwitchableTranslations: false,
  },
];

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = '';
  useTvStore.setState({
    entries: {},
    pendingDeletes: {},
    syncedVersions: {},
    syncedUserId: null,
    preferredRuSource: '',
    user: null,
    isSyncing: false,
    syncError: null,
  });

  vi.mocked(fetchExternalRatings).mockResolvedValue({
    imdbRating: 9.2,
    kpRating: 9.0,
    kpId: 464963,
    tmdbRating: 8.4,
    fetchedAt: Date.now(),
  });
  vi.mocked(fetchRuPlayers).mockResolvedValue(SAMPLE_RU_SOURCES);
  vi.mocked(fetchCatalogPage).mockResolvedValue({
    items: [makeTvDetails()],
    page: 1,
    totalPages: 5,
    totalResults: 100,
    isDemoMode: false,
  });
  const homeData = {
    hero: makeTvDetails(),
    heroItems: [makeTvDetails()],
    digitalReleases: [],
    trending: [makeTvDetails()],
    nowPlaying: [],
    topTv: [makeTvDetails()],
    anime: [],
    topImdb: [],
    isDemoMode: true,
  };
  vi.mocked(fetchHomePageData).mockResolvedValue(homeData);
  vi.mocked(fetchHomePageDataLite).mockResolvedValue(homeData);
});

afterEach(() => {
  window.location.hash = '';
});

describe('TvWatchPage ad-free player and episode tracking', () => {
  it('mounts a sandboxed iframe, excludes ad-heavy sources, and orders clean RU balancers', async () => {
    vi.mocked(fetchMediaDetails).mockResolvedValue({
      details: makeTvDetails(),
      isDemoMode: false,
    });

    renderWithProviders(<TvWatchPage onOpenAdGuide={vi.fn()} />, {
      url: '/watch/tv/1399',
      path: '/watch/:type/:id',
    });

    const iframe = (await screen.findByTitle('Плеер: Тестовый сериал')) as HTMLIFrameElement;
    expect(iframe.getAttribute('sandbox')).toBe(TV_PLAYER_SANDBOX);
    expect(iframe.getAttribute('src')).toContain('collaps.example');

    const sourceButtons = ['Collaps', 'Alloha', 'Kodik'].map((name) =>
      screen.getByRole('button', { name })
    );
    expect(sourceButtons.length).toBe(3);

    expect(screen.queryByRole('button', { name: 'Turbo' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Vibix' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'VidSrc' })).toBeNull();
    expect(screen.queryByRole('button', { name: '2Embed' })).toBeNull();
  });

  it('advances episode with "След. серия" and persists progress to shared localStorage', async () => {
    vi.mocked(fetchMediaDetails).mockResolvedValue({
      details: makeTvDetails(),
      isDemoMode: false,
    });

    renderWithProviders(<TvWatchPage onOpenAdGuide={vi.fn()} />, {
      url: '/watch/tv/1399',
      path: '/watch/:type/:id',
    });

    await screen.findByTitle('Плеер: Тестовый сериал');
    expect(screen.getByText('Сезон 1 · Серия 1')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Следующая серия' }));

    expect(screen.getByText('Сезон 1 · Серия 2')).toBeTruthy();

    const stored = useTvStore.getState().entries['tv:1399'];
    expect(stored).toBeDefined();
    expect(stored.status).toBe('watching');
    expect(stored.season).toBe(1);
    expect(stored.episode).toBe(2);

    const persisted = JSON.parse(window.localStorage.getItem(TV_USER_STORE_KEY)!);
    expect(persisted.state.entries['tv:1399'].episode).toBe(2);
  });
});

describe('TvApp AdBlockGuideModal and legacy route redirects', () => {
  it('opens AdGuard DNS modal with LG/Samsung instructions and closes on Escape, LG Back (461), and Tizen Back (10009)', async () => {
    window.location.hash = '#/';
    render(<TvApp />);

    const adBtn = await screen.findByRole('button', { name: 'Без рекламы' });

    for (const keyCode of [TV_KEYS.ESCAPE, TV_KEYS.WEBOS_BACK, TV_KEYS.BACK]) {
      fireEvent.click(adBtn);
      expect(await screen.findByText('Защита от рекламы на ТВ')).toBeTruthy();
      expect(screen.getAllByText('94.140.14.14').length).toBeGreaterThan(0);
      expect(screen.getByText('Samsung (Tizen)')).toBeTruthy();
      expect(screen.getByText('LG (webOS)')).toBeTruthy();

      fireEvent.keyDown(window, { keyCode });
      await waitFor(() => {
        expect(screen.queryByText('Защита от рекламы на ТВ')).toBeNull();
      });
    }
  });

  it('redirects legacy #/play/... and #/title/... routes to #/watch/... preserving query params', async () => {
    vi.mocked(fetchMediaDetails).mockResolvedValue({
      details: makeTvDetails(),
      isDemoMode: false,
    });

    window.location.hash = '#/play/tv/1399?s=2&e=5';
    const { unmount } = render(<TvApp />);

    await screen.findByTitle('Плеер: Тестовый сериал');
    expect(window.location.hash).toBe('#/watch/tv/1399?s=2&e=5');
    expect(screen.getByText('Сезон 2 · Серия 5')).toBeTruthy();
    unmount();

    vi.mocked(fetchMediaDetails).mockResolvedValue({
      details: makeTvDetails({ id: 693134, mediaType: 'movie', title: 'Дюна: Часть вторая' }),
      isDemoMode: false,
    });

    window.location.hash = '#/title/movie/693134';
    render(<TvApp />);

    await screen.findByTitle('Плеер: Дюна: Часть вторая');
    expect(window.location.hash).toBe('#/watch/movie/693134');
  });
});

function renderWatch(url = '/watch/tv/1399') {
  return renderWithProviders(<TvWatchPage onOpenAdGuide={vi.fn()} />, {
    url,
    path: '/watch/:type/:id',
  });
}

function postFromPlayer(iframe: HTMLIFrameElement, data: unknown) {
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data, source: iframe.contentWindow }));
  });
}

describe('TvWatchPage remote-control fixes', () => {
  beforeEach(() => {
    vi.mocked(fetchMediaDetails).mockResolvedValue({
      details: makeTvDetails(),
      isDemoMode: false,
    });
  });

  it('requests lite details without similar/recommendations', async () => {
    renderWatch();
    await screen.findByTitle('Плеер: Тестовый сериал');
    expect(fetchMediaDetails).toHaveBeenCalledWith('tv', 1399, { lite: true });
  });

  it('does not block the player when external ratings hang', async () => {
    vi.mocked(fetchExternalRatings).mockReturnValue(new Promise(() => {}));
    renderWatch();

    const iframe = await screen.findByTitle('Плеер: Тестовый сериал', undefined, {
      timeout: 5000,
    });
    expect(iframe).toBeTruthy();
    expect(vi.mocked(fetchRuPlayers).mock.calls[0][0].kpId).toBe(464963);
  });

  it('sends play/pause to the player from the remote media keys and on-screen button', async () => {
    renderWatch();
    const iframe = (await screen.findByTitle('Плеер: Тестовый сериал')) as HTMLIFrameElement;
    const postSpy = vi.spyOn(iframe.contentWindow!, 'postMessage');

    fireEvent.keyDown(window, { keyCode: TV_KEYS.PLAY_PAUSE });
    expect(postSpy).toHaveBeenCalledWith(
      { key: 'kodik_player_api', value: { method: 'play' } },
      '*'
    );
    expect(postSpy).toHaveBeenCalledWith({ api: 'play' }, '*');

    fireEvent.click(screen.getByRole('button', { name: 'Пауза' }));
    expect(postSpy).toHaveBeenCalledWith({ api: 'pause' }, '*');

    postFromPlayer(iframe, { key: 'kodik_player_time_update', value: 100 });
    fireEvent.keyDown(window, { keyCode: TV_KEYS.FAST_FORWARD });
    expect(postSpy).toHaveBeenCalledWith({ api: 'seek', set: 130 }, '*');
  });

  it('keeps remote focus inside the fullscreen player and restores it on exit', async () => {
    renderWatch();
    await screen.findByTitle('Плеер: Тестовый сериал');

    const enterBtn = screen.getByRole('button', { name: 'На весь экран' });
    fireEvent.click(enterBtn);

    const stage = document.querySelector('.tv-watch__player-outer')!;
    expect(stage.getAttribute('data-tv-modal')).toBe('true');
    await waitFor(() => {
      expect(stage.contains(document.activeElement)).toBe(true);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Свернуть' }));
    expect(stage.getAttribute('data-tv-modal')).toBeNull();
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'На весь экран' }));
    });
  });

  it('writes the episode switched inside the player to the URL and reloads that episode on refresh', async () => {
    renderWatch();
    const iframe = (await screen.findByTitle('Плеер: Тестовый сериал')) as HTMLIFrameElement;
    expect(iframe.getAttribute('src')).toContain('episode=1');

    postFromPlayer(iframe, { key: 'kodik_player_current_episode', value: { season: 1, episode: 4 } });

    expect(await screen.findByText('Сезон 1 · Серия 4')).toBeTruthy();
    await waitFor(() => {
      expect(currentLocation.search).toContain('e=4');
    });
    // Плеер уже на 4-й серии — iframe не перезагружается
    expect(screen.getByTitle('Плеер: Тестовый сериал').getAttribute('src')).toContain('episode=1');

    fireEvent.click(screen.getByRole('button', { name: 'Обновить' }));
    await waitFor(() => {
      expect(screen.getByTitle('Плеер: Тестовый сериал').getAttribute('src')).toContain(
        'episode=4'
      );
    });
  });

  it('does not mark a title as watching just because the page stayed open', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.mocked(fetchMediaDetails).mockResolvedValue({
        details: makeTvDetails({ id: 693134, mediaType: 'movie', title: 'Дюна' }),
        isDemoMode: false,
      });
      renderWatch('/watch/movie/693134');
      await screen.findByTitle(/Плеер:/);

      act(() => {
        vi.advanceTimersByTime(25000);
      });
      expect(useTvStore.getState().entries['movie:693134']).toBeUndefined();

      fireEvent.click(screen.getByRole('button', { name: 'Смотреть' }));
      act(() => {
        vi.advanceTimersByTime(21000);
      });
      expect(useTvStore.getState().entries['movie:693134']?.status).toBe('watching');
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not render a stray 0 when TMDb runtime is 0', async () => {
    vi.mocked(fetchMediaDetails).mockResolvedValue({
      details: makeTvDetails({ runtime: 0 }),
      isDemoMode: false,
    });
    renderWatch();
    await screen.findByTitle('Плеер: Тестовый сериал');
    const facts = document.querySelector('.tv-watch__facts')!;
    expect(facts.textContent).not.toMatch(/^0|0$/);
    expect(facts.textContent).not.toContain('мин');
  });
});

describe('TvCatalogPage keeps filters and page in the URL', () => {
  it('restores genre and page from the address after Back', async () => {
    window.location.hash = '#/movies?genre=35&page=3';
    render(<TvApp />);

    await screen.findByText('Страница 3 из 5');
    const [filters, page] = vi.mocked(fetchCatalogPage).mock.calls[0];
    expect(page).toBe(3);
    expect(filters.genreIds).toEqual([35]);
    expect(screen.getByRole('button', { name: 'Комедии' }).className).toContain('is-active');

    fireEvent.click(screen.getByRole('button', { name: 'Следующая →' }));
    await waitFor(() => {
      expect(window.location.hash).toBe('#/movies?genre=35&page=4');
    });
  });
});
