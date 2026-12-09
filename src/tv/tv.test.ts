import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RuPlayerSource } from '../services/ruPlayers';
import { dispatchBack, isBackKey, pushBackHandler, TV_KEYS } from './platform/keys';
import { formatClock, sendPlayerCommand } from './platform/playerBridge';
import { fetchWithTimeout } from '../utils/fetchWithTimeout';
import { installAbortControllerPolyfill } from './polyfills';
import { findNextFocusable, type FocusCandidate } from './spatialNav';
import { filterAndSortTvRuSources, TV_PLAYER_SANDBOX } from './tvPlayers';
import { TV_USER_STORE_KEY, useTvStore } from './tvStore';
import { mediaTypeLabel, pluralRu, ratingTone, tmdbImage, watchPath } from './utils';

function keyEvent(keyCode: number, target?: Partial<HTMLElement>): KeyboardEvent {
  return { keyCode, target } as unknown as KeyboardEvent;
}

function makeCandidate(
  label: string,
  left: number,
  top: number,
  width = 180,
  height = 260
): FocusCandidate {
  const el = document.createElement('button');
  el.textContent = label;
  return {
    el,
    rect: {
      left,
      top,
      right: left + width,
      bottom: top + height,
      width,
      height,
    },
  };
}

describe('TV ad-blocking and clean RU balancer filtering', () => {
  it('enforces a strict sandbox without popups, modals, or top navigation', () => {
    expect(TV_PLAYER_SANDBOX).toContain('allow-scripts');
    expect(TV_PLAYER_SANDBOX).toContain('allow-same-origin');
    expect(TV_PLAYER_SANDBOX).toContain('allow-forms');
    expect(TV_PLAYER_SANDBOX).toContain('allow-presentation');

    expect(TV_PLAYER_SANDBOX).not.toContain('allow-popups');
    expect(TV_PLAYER_SANDBOX).not.toContain('allow-popups-to-escape-sandbox');
    expect(TV_PLAYER_SANDBOX).not.toContain('allow-top-navigation');
    expect(TV_PLAYER_SANDBOX).not.toContain('allow-modals');
  });

  it('filters out turbo, vibix, and spammy mirror hosts, and orders clean RU sources', () => {
    const raw: RuPlayerSource[] = [
      {
        id: 'kodik',
        name: 'Kodik',
        iframeUrl: 'https://kodikplayer.com/find-player?kinopoiskID=1',
        quality: '1080p',
        translations: [],
        hasSwitchableTranslations: false,
      },
      {
        id: 'turbo',
        name: 'Turbo',
        iframeUrl: 'https://turbo.example/embed/1',
        quality: null,
        translations: [],
        hasSwitchableTranslations: false,
      },
      {
        id: 'vibix',
        name: 'Vibix',
        iframeUrl: 'https://vibix.example/embed/1',
        quality: null,
        translations: [],
        hasSwitchableTranslations: false,
      },
      {
        id: 'bad-2embed',
        name: '2Embed',
        iframeUrl: 'https://www.2embed.cc/embed/123',
        quality: null,
        translations: [],
        hasSwitchableTranslations: false,
      },
      {
        id: 'bad-vidsrc',
        name: 'VidSrc',
        iframeUrl: 'https://vidsrc.sh/embed/movie/123',
        quality: null,
        translations: [],
        hasSwitchableTranslations: false,
      },
      {
        id: 'bad-vsembed',
        name: 'VsEmbed',
        iframeUrl: 'https://vsembed.ru/embed/movie/123',
        quality: null,
        translations: [],
        hasSwitchableTranslations: false,
      },
      {
        id: 'alloha',
        name: 'Alloha',
        iframeUrl: 'https://alloha.example/embed/1',
        quality: '1080p',
        translations: [
          {
            id: '1',
            name: 'Дубляж',
            quality: '1080p',
            iframeUrl: 'https://alloha.example/embed/1?tr=1',
          },
          {
            id: '2',
            name: 'Плохой',
            quality: null,
            iframeUrl: 'https://vidsrc.to/embed/bad',
          },
          {
            id: '3',
            name: 'HDRezka',
            quality: '1080p',
            iframeUrl: 'https://alloha.example/embed/1?tr=3',
          },
        ],
        hasSwitchableTranslations: true,
      },
      {
        id: 'lumex',
        name: 'Lumex',
        iframeUrl: 'https://lumex.example/embed/1',
        quality: null,
        translations: [],
        hasSwitchableTranslations: false,
      },
      {
        id: 'veoveo',
        name: 'VeoVeo',
        iframeUrl: 'https://veoveo.example/embed/1',
        quality: null,
        translations: [],
        hasSwitchableTranslations: false,
      },
      {
        id: 'collaps',
        name: 'Collaps',
        iframeUrl: 'https://collaps.example/embed/1',
        quality: null,
        translations: [],
        hasSwitchableTranslations: false,
      },
    ];

    const cleaned = filterAndSortTvRuSources(raw);
    expect(cleaned.map((s) => s.id)).toEqual([
      'collaps',
      'veoveo',
      'alloha',
      'lumex',
      'kodik',
    ]);

    const alloha = cleaned.find((s) => s.id === 'alloha')!;
    expect(alloha.translations.map((t) => t.id)).toEqual(['1', '3']);
    expect(alloha.hasSwitchableTranslations).toBe(true);
  });
});

describe('TV back button stack and LG/Samsung key codes', () => {
  it('lets the most recently registered screen handle Back first', () => {
    const calls: string[] = [];
    const removeOuter = pushBackHandler(() => {
      calls.push('outer');
      return true;
    });
    const removeInner = pushBackHandler(() => {
      calls.push('inner');
      return true;
    });

    expect(dispatchBack()).toBe(true);
    expect(calls).toEqual(['inner']);

    removeInner();
    expect(dispatchBack()).toBe(true);
    expect(calls).toEqual(['inner', 'outer']);

    removeOuter();
    expect(dispatchBack()).toBe(false);
  });

  it('recognizes Samsung Tizen Back (10009), LG webOS Back (461), Escape, and Backspace outside inputs', () => {
    expect(isBackKey(keyEvent(TV_KEYS.BACK))).toBe(true);
    expect(isBackKey(keyEvent(TV_KEYS.WEBOS_BACK))).toBe(true);
    expect(isBackKey(keyEvent(TV_KEYS.ESCAPE))).toBe(true);
    expect(isBackKey(keyEvent(TV_KEYS.BACKSPACE, { tagName: 'DIV' }))).toBe(true);
    expect(isBackKey(keyEvent(TV_KEYS.BACKSPACE, { tagName: 'INPUT' }))).toBe(false);
    expect(isBackKey(keyEvent(TV_KEYS.BACKSPACE, { tagName: 'SELECT' }))).toBe(false);
    expect(isBackKey(keyEvent(TV_KEYS.ENTER))).toBe(false);
  });
});

describe('Hybrid D-pad geometric navigation (findNextFocusable)', () => {
  it('moves cleanly across rows and preserves column alignment in a poster grid', () => {
    // 3x2 grid of poster cards
    const r0c0 = makeCandidate('r0c0', 20, 100);
    const r0c1 = makeCandidate('r0c1', 220, 100);
    const r0c2 = makeCandidate('r0c2', 420, 100);
    const r1c0 = makeCandidate('r1c0', 20, 400);
    const r1c1 = makeCandidate('r1c1', 220, 400);
    const r1c2 = makeCandidate('r1c2', 420, 400);

    const all = [r0c0, r0c1, r0c2, r1c0, r1c1, r1c2];

    expect(findNextFocusable(r0c0.rect, all, 'right')).toBe(r0c1.el);
    expect(findNextFocusable(r0c1.rect, all, 'left')).toBe(r0c0.el);
    expect(findNextFocusable(r0c1.rect, all, 'down')).toBe(r1c1.el);
    expect(findNextFocusable(r1c2.rect, all, 'up')).toBe(r0c2.el);
    expect(findNextFocusable(r0c2.rect, all, 'right')).toBeNull();
    expect(findNextFocusable(r0c0.rect, all, 'up')).toBeNull();
  });
});

describe('TV store shared localStorage persistence', () => {
  beforeEach(() => {
    window.localStorage.clear();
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
  });

  it('persists watchlist, favorite, and season/episode progress under the shared main-site storage key', () => {
    const sample = {
      id: 1399,
      mediaType: 'tv' as const,
      title: 'Игра престолов',
      originalTitle: 'Game of Thrones',
      posterPath: '/poster.jpg',
      releaseYear: '2011',
      tmdbRating: 8.4,
    };

    useTvStore.getState().setMediaStatus(sample, 'watchlist');
    useTvStore.getState().toggleFavorite(sample);
    useTvStore.getState().updateProgress(sample, {
      season: 3,
      episode: 9,
      voiceover: 'LostFilm',
      markWatching: true,
    });

    const entry = useTvStore.getState().entries['tv:1399'];
    expect(entry).toBeDefined();
    expect(entry.status).toBe('watching');
    expect(entry.isFavorite).toBe(true);
    expect(entry.season).toBe(3);
    expect(entry.episode).toBe(9);
    expect(entry.voiceover).toBe('LostFilm');

    const rawPersisted = window.localStorage.getItem(TV_USER_STORE_KEY);
    expect(rawPersisted).not.toBeNull();
    const parsed = JSON.parse(rawPersisted!);
    expect(parsed.state.entries['tv:1399'].season).toBe(3);
    expect(parsed.state.entries['tv:1399'].episode).toBe(9);
  });
});

describe('TV player bridge', () => {
  it('sends play/pause/seek in both Kodik and PlayerJS formats', () => {
    const postMessage = vi.fn();
    const target = { postMessage } as unknown as Window;

    sendPlayerCommand(target, { type: 'play' });
    sendPlayerCommand(target, { type: 'seek', seconds: 125.7 });

    expect(postMessage).toHaveBeenCalledWith(
      { key: 'kodik_player_api', value: { method: 'play' } },
      '*'
    );
    expect(postMessage).toHaveBeenCalledWith({ api: 'play' }, '*');
    expect(postMessage).toHaveBeenCalledWith(
      { key: 'kodik_player_api', value: { method: 'seek', seconds: 125 } },
      '*'
    );
    expect(postMessage).toHaveBeenCalledWith({ api: 'seek', set: 125 }, '*');
  });

  it('formats playback time', () => {
    expect(formatClock(5)).toBe('0:05');
    expect(formatClock(605)).toBe('10:05');
    expect(formatClock(3725)).toBe('1:02:05');
  });
});

describe('TV utils', () => {
  it('builds unified watch paths with season/episode only for series', () => {
    expect(watchPath('movie', 10)).toBe('/watch/movie/10');
    expect(watchPath('tv', 7, 2, 5)).toBe('/watch/tv/7?s=2&e=5');
    expect(watchPath('tv', 7)).toBe('/watch/tv/7');
  });

  it('uses the same rating colour thresholds as the website', () => {
    expect(ratingTone(7)).toBe('good');
    expect(ratingTone(6.9)).toBe('mid');
    expect(ratingTone(4.9)).toBe('bad');
    expect(ratingTone(0)).toBe('none');
    expect(ratingTone(null)).toBe('none');
  });

  it('labels anime separately from series and films', () => {
    expect(mediaTypeLabel({ mediaType: 'tv', genreIds: [16], originalLanguage: 'ja' })).toBe('Аниме');
    expect(mediaTypeLabel({ mediaType: 'tv', genreIds: [18], originalLanguage: 'en' })).toBe('Сериал');
    expect(mediaTypeLabel({ mediaType: 'movie', genreIds: [], originalLanguage: 'en' })).toBe('Фильм');
  });

  it('builds TMDb image URLs and keeps absolute URLs', () => {
    expect(tmdbImage('/a.jpg', 'w342')).toBe('https://image.tmdb.org/t/p/w342/a.jpg');
    expect(tmdbImage('https://x/y.jpg', 'w342')).toBe('https://x/y.jpg');
    expect(tmdbImage(null, 'w342')).toBeNull();
  });

  it('declines Russian nouns', () => {
    expect(pluralRu(1, 'сезон', 'сезона', 'сезонов')).toBe('сезон');
    expect(pluralRu(3, 'сезон', 'сезона', 'сезонов')).toBe('сезона');
    expect(pluralRu(11, 'сезон', 'сезона', 'сезонов')).toBe('сезонов');
    expect(pluralRu(22, 'сезон', 'сезона', 'сезонов')).toBe('сезона');
  });
});

describe('AbortController polyfill for Chromium < 66 TVs', () => {
  it('does nothing when the browser already has AbortController', () => {
    const target = { AbortController: function Native() {}, fetch: vi.fn() };
    expect(installAbortControllerPolyfill(target)).toBe(false);
  });

  it('installs a working controller and makes abort() reject a hanging fetch', async () => {
    const nativeFetch = vi.fn(() => new Promise<Response>(() => {}));
    const target: {
      AbortController?: unknown;
      AbortSignal?: unknown;
      fetch?: typeof fetch;
    } = { fetch: nativeFetch as unknown as typeof fetch };

    expect(installAbortControllerPolyfill(target)).toBe(true);
    const Controller = target.AbortController as new () => AbortController;
    const controller = new Controller();

    const onceListener = vi.fn();
    const listener = vi.fn();
    controller.signal.addEventListener('abort', onceListener, { once: true });
    controller.signal.addEventListener('abort', listener);

    const pending = target.fetch!('https://example.test/', { signal: controller.signal });
    // В нативный fetch старого браузера signal не передаём
    expect(nativeFetch).toHaveBeenCalledWith('https://example.test/', {});

    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(controller.signal.aborted).toBe(true);
    expect(onceListener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledTimes(1);

    // Повторный abort не вызывает обработчики ещё раз
    controller.abort();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('passes through fetch calls without a signal', async () => {
    const response = { ok: true } as Response;
    const nativeFetch = vi.fn(() => Promise.resolve(response));
    const target: { AbortController?: unknown; fetch?: typeof fetch } = {
      fetch: nativeFetch as unknown as typeof fetch,
    };
    installAbortControllerPolyfill(target);
    await expect(target.fetch!('https://example.test/')).resolves.toBe(response);
  });
});

describe('fetchWithTimeout', () => {
  it('rejects when the server never answers', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = vi.fn(() => new Promise<Response>(() => {})) as typeof fetch;
    try {
      await expect(fetchWithTimeout('https://example.test/', {}, 20)).rejects.toThrow(
        /timed out/
      );
    } finally {
      globalThis.fetch = original;
    }
  });
});
