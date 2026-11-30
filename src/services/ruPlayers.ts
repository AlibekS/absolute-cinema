import { RU_PLAYERS_API_MIRRORS } from '../config/players';
import type { MediaType } from '../types/media';

export interface RuPlayerTranslation {
  id: string;
  name: string;
  quality: string | null;
  iframeUrl: string;
}

export interface RuPlayerSource {
  id: string;
  name: string;
  iframeUrl: string;
  quality: string | null;
  translations: RuPlayerTranslation[];
  /** True when individual translations point to distinct iframeUrls (e.g. Alloha) */
  hasSwitchableTranslations: boolean;
  /** True when sourced from a static fallback embed (API unavailable) */
  isFallback?: boolean;
}

export interface FetchRuPlayersParams {
  mediaType: MediaType;
  kpId?: number | null;
  imdbId?: string | null;
  title?: string;
  originalTitle?: string;
  signal?: AbortSignal;
}

interface RawKinoboxTranslation {
  id?: number | string | null;
  name?: string | null;
  quality?: string | null;
  iframeUrl?: string | null;
}

interface RawKinoboxPlayer {
  type?: string | null;
  iframeUrl?: string | null;
  quality?: string | null;
  translations?: RawKinoboxTranslation[] | null;
}

interface RawKinoboxResponse {
  data?: RawKinoboxPlayer[];
  error?: { title?: string; message?: string };
}

const SOURCE_PRIORITY: Record<string, number> = {
  alloha: 100,
  collaps: 90,
  veoveo: 85,
  kinodivbox: 82,
  kodik: 80,
  lumex: 75,
  hdvb: 70,
  vibix: 65,
  videocdn: 60,
  cdnmovies: 55,
  turbo: 20,
};

const BLOCKED_PORTAL_HOSTS = new Set(['kinobox.in', 'on.kinohub.vip', 'kinohub.vip']);

const EPISODE_AWARE_SOURCES = new Set(['alloha', 'collaps', 'veoveo', 'kodik', 'lumex']);

function normalizeEmbedUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let candidate = raw.trim();
  if (!candidate) return null;
  if (candidate.startsWith('//')) {
    candidate = `https:${candidate}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (BLOCKED_PORTAL_HOSTS.has(parsed.hostname.toLowerCase())) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function getSourcePriority(sourceId: string): number {
  return SOURCE_PRIORITY[sourceId.toLowerCase()] ?? 50;
}

function normalizeDisplayName(rawType: string): string {
  const lower = rawType.trim().toLowerCase();
  if (lower === 'veoveo') return 'VeoVeo';
  if (lower === 'hdvb') return 'HDVB';
  if (lower === 'alloha') return 'Alloha';
  if (lower === 'collaps') return 'Collaps';
  if (lower === 'kodik') return 'Kodik';
  if (lower === 'lumex') return 'Lumex';
  if (lower === 'vibix') return 'Vibix';
  if (lower === 'turbo') return 'Turbo';
  return rawType.trim();
}

function parseRawPlayers(rawList: RawKinoboxPlayer[]): RuPlayerSource[] {
  const seen = new Set<string>();
  const parsed: RuPlayerSource[] = [];

  for (const item of rawList) {
    if (!item || typeof item.type !== 'string' || !item.type.trim()) continue;
    const baseUrl = normalizeEmbedUrl(item.iframeUrl);
    if (!baseUrl) continue;

    const id = item.type.trim().toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);

    const translations: RuPlayerTranslation[] = [];
    const seenTranslationKeys = new Set<string>();
    const rawTranslations = Array.isArray(item.translations) ? item.translations : [];

    for (let i = 0; i < rawTranslations.length; i += 1) {
      const t = rawTranslations[i];
      if (!t) continue;
      const tName = typeof t.name === 'string' ? t.name.trim() : '';
      const tUrl = normalizeEmbedUrl(t.iframeUrl) ?? baseUrl;
      if (!tName) continue;

      const tId = t.id !== null && t.id !== undefined ? String(t.id) : `${id}-${i}`;
      const dedupeKey = `${tName.toLowerCase()}::${tUrl}`;
      if (seenTranslationKeys.has(dedupeKey)) continue;
      seenTranslationKeys.add(dedupeKey);

      translations.push({
        id: tId,
        name: tName,
        quality: typeof t.quality === 'string' && t.quality.trim() ? t.quality.trim() : null,
        iframeUrl: tUrl,
      });
    }

    const distinctUrls = new Set(translations.map((t) => t.iframeUrl));
    const hasSwitchableTranslations = distinctUrls.size > 1;
    const quality =
      (typeof item.quality === 'string' && item.quality.trim() ? item.quality.trim() : null) ??
      translations.find((t) => Boolean(t.quality))?.quality ??
      null;

    parsed.push({
      id,
      name: normalizeDisplayName(item.type),
      iframeUrl: baseUrl,
      quality,
      translations,
      hasSwitchableTranslations,
    });
  }

  parsed.sort((a, b) => getSourcePriority(b.id) - getSourcePriority(a.id));
  return parsed;
}

async function queryMirror(
  mirrorBase: string,
  param: 'kinopoisk' | 'imdb' | 'title',
  value: string,
  outerSignal?: AbortSignal
): Promise<{ sources: RuPlayerSource[]; ok: boolean }> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 8000);

  const onOuterAbort = () => controller.abort();
  if (outerSignal) {
    if (outerSignal.aborted) {
      window.clearTimeout(timeoutId);
      return { sources: [], ok: false };
    }
    outerSignal.addEventListener('abort', onOuterAbort, { once: true });
  }

  try {
    const url = new URL(mirrorBase);
    url.searchParams.set(param, value);

    // Simple CORS GET request without custom headers (avoids preflight OPTIONS 405 on mirrors)
    const response = await fetch(url.toString(), {
      method: 'GET',
      signal: controller.signal,
    });

    if (!response.ok) return { sources: [], ok: false };

    const payload = (await response.json()) as RawKinoboxResponse | RawKinoboxPlayer[];
    if (Array.isArray(payload)) {
      return { sources: parseRawPlayers(payload), ok: true };
    }
    if (payload && typeof payload === 'object' && Array.isArray(payload.data)) {
      return { sources: parseRawPlayers(payload.data), ok: true };
    }
    return { sources: [], ok: true };
  } catch {
    return { sources: [], ok: false };
  } finally {
    window.clearTimeout(timeoutId);
    if (outerSignal) {
      outerSignal.removeEventListener('abort', onOuterAbort);
    }
  }
}

function buildKodikDirectSource(
  kpId?: number | null,
  imdbId?: string | null
): RuPlayerSource | null {
  const hasKp = Boolean(kpId && kpId > 0);
  const cleanImdb = imdbId?.trim() || '';

  if (!hasKp && !cleanImdb) return null;

  const url = new URL('https://kodikplayer.com/find-player');
  if (hasKp) {
    url.searchParams.set('kinopoiskID', String(kpId));
  } else {
    url.searchParams.set('imdbID', cleanImdb);
  }

  return {
    id: 'kodik',
    name: 'Kodik',
    iframeUrl: url.toString(),
    quality: 'Аниме / Сериалы',
    translations: [],
    hasSwitchableTranslations: false,
  };
}

/**
 * Resolves live RU direct embed balancers (Alloha, Collaps, VeoVeo, Kodik, Turbo, etc.).
 * Priority: exact Kinopoisk ID -> exact IMDb ID.
 * Avoids fuzzy title search when exact IDs exist so unreleased/missing titles never load wrong movies.
 */
export async function fetchRuPlayers(params: FetchRuPlayersParams): Promise<RuPlayerSource[]> {
  const { kpId, imdbId, title, originalTitle, signal } = params;

  const exactQueries: Array<{ param: 'kinopoisk' | 'imdb'; value: string }> = [];
  if (kpId && kpId > 0) {
    exactQueries.push({ param: 'kinopoisk', value: String(kpId) });
  }
  if (imdbId && imdbId.trim()) {
    exactQueries.push({ param: 'imdb', value: imdbId.trim() });
  }

  let resolved: RuPlayerSource[] = [];
  let anyMirrorRespondedOk = false;

  for (const query of exactQueries) {
    for (const mirror of RU_PLAYERS_API_MIRRORS) {
      if (signal?.aborted) return [];
      const result = await queryMirror(mirror, query.param, query.value, signal);
      if (result.ok) {
        anyMirrorRespondedOk = true;
      }
      if (result.sources.length > 0) {
        resolved = result.sources;
        break;
      }
    }
    if (resolved.length > 0) break;
  }

  // Only allow title search if we have NO external IDs at all (never override exact ID miss with fuzzy match!)
  if (resolved.length === 0 && exactQueries.length === 0) {
    const titleCandidates = Array.from(
      new Set([originalTitle?.trim(), title?.trim()].filter((v): v is string => Boolean(v)))
    );

    for (const candidate of titleCandidates) {
      for (const mirror of RU_PLAYERS_API_MIRRORS) {
        if (signal?.aborted) return [];
        const result = await queryMirror(mirror, 'title', candidate, signal);
        if (result.ok) {
          anyMirrorRespondedOk = true;
        }
        if (result.sources.length > 0) {
          resolved = result.sources;
          break;
        }
      }
      if (resolved.length > 0) break;
    }
  }

  const apiResolvedCount = resolved.length;

  // If mirrors answered cleanly with 0 streams for exact IDs, the title is genuinely not available yet.
  // Do not inject fallback embeds that may show a 404 or unrelated movie.
  if (apiResolvedCount === 0 && anyMirrorRespondedOk) {
    return [];
  }

  // Last-resort fallback embed only when JSON API mirrors were completely unreachable
  if (apiResolvedCount === 0 && kpId && kpId > 0) {
    resolved.push({
      id: 'kinodivbox',
      name: 'RU Агрегатор',
      iframeUrl: `https://kinodivbox.github.io/iframe?id=${encodeURIComponent(String(kpId))}`,
      quality: 'Резерв',
      translations: [],
      hasSwitchableTranslations: false,
      isFallback: true,
    });
  }

  // Append direct Kodik embed only when title already has verified streams or mirrors were unreachable
  const hasKodik = resolved.some((s) => s.id === 'kodik');
  if (!hasKodik && (apiResolvedCount > 0 || !anyMirrorRespondedOk)) {
    const kodikDirect = buildKodikDirectSource(kpId, imdbId);
    if (kodikDirect) {
      resolved = [...resolved, kodikDirect];
    }
  }

  // Keep reliable sources first and Turbo at the end
  resolved.sort((a, b) => getSourcePriority(b.id) - getSourcePriority(a.id));

  return resolved;
}

/**
 * Appends season & episode params cleanly to TV-aware RU embed URLs.
 */
export function applyEpisodeToRuIframeUrl(
  rawUrl: string,
  sourceId: string,
  mediaType: MediaType,
  season: number,
  episode: number
): string {
  if (mediaType !== 'tv') return rawUrl;
  if (!EPISODE_AWARE_SOURCES.has(sourceId.toLowerCase())) return rawUrl;

  try {
    const url = new URL(rawUrl);
    url.searchParams.set('season', String(Math.max(1, season)));
    url.searchParams.set('episode', String(Math.max(1, episode)));
    return url.toString();
  } catch {
    return rawUrl;
  }
}
