import { describe, expect, it, vi } from 'vitest';
import { dispatchBack, isBackKey, pushBackHandler, TV_KEYS } from './platform/keys';
import { formatClock, sendPlayerCommand } from './platform/playerBridge';
import { mediaTypeLabel, playPath, pluralRu, ratingTone, tmdbImage } from './utils';

function keyEvent(keyCode: number, target?: Partial<HTMLElement>): KeyboardEvent {
  return { keyCode, target } as unknown as KeyboardEvent;
}

describe('TV back button stack', () => {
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

  it('passes Back further down when a handler returns false', () => {
    const outer = vi.fn(() => true);
    const removeOuter = pushBackHandler(outer);
    const removeInner = pushBackHandler(() => false);

    expect(dispatchBack()).toBe(true);
    expect(outer).toHaveBeenCalledTimes(1);

    removeInner();
    removeOuter();
  });

  it('treats the Tizen Return key and Escape as Back, but not Backspace inside inputs', () => {
    expect(isBackKey(keyEvent(TV_KEYS.BACK))).toBe(true);
    expect(isBackKey(keyEvent(TV_KEYS.ESCAPE))).toBe(true);
    expect(isBackKey(keyEvent(TV_KEYS.BACKSPACE, { tagName: 'DIV' }))).toBe(true);
    expect(isBackKey(keyEvent(TV_KEYS.BACKSPACE, { tagName: 'INPUT' }))).toBe(false);
    expect(isBackKey(keyEvent(TV_KEYS.ENTER))).toBe(false);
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

  it('ignores a missing player window', () => {
    expect(() => sendPlayerCommand(null, { type: 'pause' })).not.toThrow();
  });

  it('formats playback time', () => {
    expect(formatClock(5)).toBe('0:05');
    expect(formatClock(605)).toBe('10:05');
    expect(formatClock(3725)).toBe('1:02:05');
  });
});

describe('TV utils', () => {
  it('builds player paths with season/episode only for series', () => {
    expect(playPath('movie', 10)).toBe('/play/movie/10');
    expect(playPath('tv', 7, 2, 5)).toBe('/play/tv/7?s=2&e=5');
    expect(playPath('tv', 7)).toBe('/play/tv/7');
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
