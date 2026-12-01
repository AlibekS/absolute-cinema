import { describe, expect, it } from 'vitest';
import { buildMirrorUrl, buildPlayerUrl, PLAYER_BALANCERS } from './players';

const COMPROMISED_HOSTS = new Set(['moviesapi.to', 'www.moviesapi.to', 'vidsrc.to', 'www.vidsrc.to']);

describe('PLAYER_BALANCERS mirror hygiene', () => {
  it('excludes hijacked/adware mirror hosts (moviesapi.to, vidsrc.to) and resolves valid HTTPS URLs', () => {
    for (const balancer of PLAYER_BALANCERS) {
      const movieUrl = buildPlayerUrl(balancer, {
        mediaType: 'movie',
        tmdbId: 635302,
        imdbId: 'tt11032374',
        kpId: 1309570,
      });
      const tvUrl = buildPlayerUrl(balancer, {
        mediaType: 'tv',
        tmdbId: 95479,
        imdbId: 'tt12343534',
        kpId: 1338480,
        season: 2,
        episode: 3,
      });

      for (const raw of [movieUrl, tvUrl]) {
        const parsed = new URL(raw);
        expect(parsed.protocol).toBe('https:');
        expect(COMPROMISED_HOSTS.has(parsed.hostname.toLowerCase())).toBe(false);
      }

      for (const mirror of balancer.mirrors ?? []) {
        const mMovie = new URL(buildMirrorUrl(mirror, { mediaType: 'movie', tmdbId: 635302 }));
        const mTv = new URL(
          buildMirrorUrl(mirror, { mediaType: 'tv', tmdbId: 95479, season: 2, episode: 3 })
        );
        expect(COMPROMISED_HOSTS.has(mMovie.hostname.toLowerCase())).toBe(false);
        expect(COMPROMISED_HOSTS.has(mTv.hostname.toLowerCase())).toBe(false);
      }
    }
  });

  it('falls back cleanly to the first mirror when a removed mirror ID is saved in user preferences', () => {
    const orig = PLAYER_BALANCERS.find((b) => b.id === 'orig-vidsrc')!;
    const backup = PLAYER_BALANCERS.find((b) => b.id === 'backup-multiembed')!;

    expect(buildPlayerUrl(orig, { mediaType: 'movie', tmdbId: 635302 }, 'moviesapi-orig')).toBe(
      'https://vidsrc.sh/embed/movie/635302?ds_lang=ru'
    );
    expect(buildPlayerUrl(backup, { mediaType: 'movie', tmdbId: 635302 }, 'moviesapi-backup')).toBe(
      'https://www.2embed.cc/embed/635302'
    );
  });
});
