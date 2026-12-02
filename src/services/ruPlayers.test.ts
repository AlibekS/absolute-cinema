import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  checkRuPlayerAvailability,
  clearRuAvailabilityCache,
  fetchRuPlayers,
  getCachedRuAvailability,
} from './ruPlayers';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  clearRuAvailabilityCache();
});

afterEach(() => {
  clearRuAvailabilityCache();
  vi.unstubAllGlobals();
});

describe('checkRuPlayerAvailability', () => {
  it('returns true and caches when a RU mirror reports a playable iframeUrl', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        data: [{ type: 'Alloha', iframeUrl: 'https://alloha.example/embed/1', translations: [] }],
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const first = await checkRuPlayerAvailability({ imdbId: 'tt14331144', spacingMs: 0 });
    expect(first).toBe(true);
    expect(getCachedRuAvailability({ imdbId: 'tt14331144' })).toBe(true);

    // Second call must hit cache without making another network request
    const second = await checkRuPlayerAvailability({ imdbId: 'tt14331144', spacingMs: 0 });
    expect(second).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns false and caches when primary mirror cleanly reports 0 playable streams', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        data: [
          { type: 'Alloha', iframeUrl: null, translations: [] },
          { type: 'Turbo', iframeUrl: null, translations: [] },
        ],
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const available = await checkRuPlayerAvailability({ imdbId: 'tt14888874', spacingMs: 0 });
    expect(available).toBe(false);
    expect(getCachedRuAvailability({ imdbId: 'tt14888874' })).toBe(false);
    // Stops after primary mirror's clean empty answer instead of hitting dead fallbacks
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns null without caching when mirrors respond with 429 or network failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ message: 'Too Many Requests' }, 429))
    );

    const available = await checkRuPlayerAvailability({ imdbId: 'tt9999999', spacingMs: 0 });
    expect(available).toBeNull();
    expect(getCachedRuAvailability({ imdbId: 'tt9999999' })).toBeNull();
  });

  it('returns false immediately without network calls when neither imdbId nor kpId is known', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const available = await checkRuPlayerAvailability({ imdbId: null, kpId: null, spacingMs: 0 });
    expect(available).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reuses availability cached by interactive fetchRuPlayers without extra network calls', async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        data: [{ type: 'Collaps', iframeUrl: 'https://collaps.example/embed/42', translations: [] }],
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const sources = await fetchRuPlayers({
      mediaType: 'movie',
      imdbId: 'tt15239678',
      kpId: 4540126,
    });
    expect(sources.length).toBeGreaterThan(0);

    const callsBefore = fetchMock.mock.calls.length;
    const available = await checkRuPlayerAvailability({
      imdbId: 'tt15239678',
      kpId: 4540126,
      spacingMs: 0,
    });
    expect(available).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(callsBefore);
  });
});
