import { getEffectiveApiKeys } from '../config/api';
import { getMockMediaDetails, MOCK_MEDIA_ITEMS } from '../data/mockData';
import type {
  FranchiseSource,
  FranchiseWatchOrder,
  MediaDetails,
  MediaItem,
  MediaType,
  SeasonSummary,
  WatchOrderEntryKind,
  WatchOrderItem,
} from '../types/media';
import { isUnreleasedMedia } from '../utils/release';
import { checkRuPlayerAvailability } from './ruPlayers';
import {
  fetchTmdbImdbId,
  fetchTvSeasonsSummary,
  searchTmdbMultiCandidates,
} from './tmdb';

const LEGACY_FRANCHISE_CACHE_KEY = 'absolute_cinema_franchise_cache_v1';
const FRANCHISE_CACHE_KEY = 'absolute_cinema_franchise_cache_v2';
const FRANCHISE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const ANILIST_ENDPOINT = 'https://graphql.anilist.co';

const MAX_EXPANDED_SEASONS = 8;
const MAX_TV_SEASON_LOOKUPS = 3;
const MAX_KP_TMDB_LOOKUPS = 10;
const MAX_ANILIST_TMDB_LOOKUPS = 6;
const MAX_PLAYABILITY_CHECKS = 12;

// Drop v1 cache left from earlier builds (which could contain homonyms or unverified recaps)
try {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.removeItem(LEGACY_FRANCHISE_CACHE_KEY);
  }
} catch {
  // Ignore storage access errors
}

type FranchiseCacheStore = Record<string, FranchiseWatchOrder>;

function readCache(): FranchiseCacheStore {
  try {
    const raw = localStorage.getItem(FRANCHISE_CACHE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as FranchiseCacheStore;
  } catch {
    return {};
  }
}

function writeCache(store: FranchiseCacheStore): void {
  try {
    const now = Date.now();
    const pruned: FranchiseCacheStore = {};
    for (const [k, v] of Object.entries(store)) {
      if (v && typeof v.fetchedAt === 'number' && now - v.fetchedAt < FRANCHISE_TTL_MS) {
        pruned[k] = v;
      }
    }
    localStorage.setItem(FRANCHISE_CACHE_KEY, JSON.stringify(pruned));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearFranchiseCache(): void {
  try {
    localStorage.removeItem(LEGACY_FRANCHISE_CACHE_KEY);
    localStorage.removeItem(FRANCHISE_CACHE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function getCachedFranchise(cacheKey: string): FranchiseWatchOrder | null {
  const store = readCache();
  const entry = store[cacheKey];
  if (!entry) return null;
  if (Date.now() - entry.fetchedAt > FRANCHISE_TTL_MS) return null;
  return entry;
}

function saveCachedFranchise(cacheKey: string, data: FranchiseWatchOrder): void {
  const store = readCache();
  store[cacheKey] = data;
  writeCache(store);
}

const CJK_RE = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
const CYRILLIC_RE = /[а-яёА-ЯЁ]/;
const JP_MOVIE_PREFIX_RE = /^(?:劇場版総集編|劇場版|映画)\s*/;
const RECAP_TEXT_RE =
  /総集編|特別編集版|先行上映|総集|\brecap\b|\bcompilation\b|компиляц|рекап|пересказ/i;

export function isAnimeMedia(
  item: Pick<MediaItem, 'genreIds' | 'originalLanguage'> & { genres?: { id: number }[] }
): boolean {
  const isAnimation =
    item.genreIds.includes(16) || Boolean(item.genres?.some((g) => g.id === 16));
  return isAnimation && item.originalLanguage === 'ja';
}

export function isRecapText(text?: string | null): boolean {
  if (!text) return false;
  return RECAP_TEXT_RE.test(text);
}

export function isUntranslatedAnimeMovie(
  item: Pick<MediaItem, 'mediaType' | 'title'>
): boolean {
  return item.mediaType === 'movie' && CJK_RE.test(item.title) && !CYRILLIC_RE.test(item.title);
}

export function isRecapOrCompilationItem(
  item: Pick<MediaItem, 'mediaType' | 'title' | 'originalTitle' | 'overview'>
): boolean {
  return (
    isRecapText(item.title) ||
    isRecapText(item.originalTitle) ||
    isRecapText(item.overview) ||
    isUntranslatedAnimeMovie(item)
  );
}

export function stripJapaneseMediaPrefix(raw: string): string {
  return raw.trim().replace(JP_MOVIE_PREFIX_RE, '').trim();
}

export function normalizeTitleForCompare(raw: string): string {
  return stripJapaneseMediaPrefix(raw)
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractFranchiseRoot(raw: string): string {
  let text = stripJapaneseMediaPrefix(raw);
  if (!text) return '';

  // Remove trailing parenthetical annotations like "(2020)" or "(TV)"
  text = text.replace(/\s*[([][^()[\]]*[)\]]\s*$/g, '').trim();

  // Split at the earliest explicit subtitle delimiter
  const delimiterMatch = text.match(/^(.*?)(?:\s*[:：]\s*|\s+[—–-]\s+|\s*[/|]\s*)/);
  if (delimiterMatch && delimiterMatch[1]) {
    const candidate = delimiterMatch[1].trim();
    if (isValidFranchiseRoot(candidate)) {
      text = candidate;
    }
  }

  // Iteratively peel trailing movie / part / season / sequel / Japanese arc suffixes
  const trailingPatterns: RegExp[] = [
    /(?:\.?\s*(?:фильм|the\s+movie|movie|film|ova|ова|спешл|special))(?:\s+\d+)?$/iu,
    /\s+(?:часть|part|сезон|season)\s+[\p{L}\d]+$/iu,
    /\s+\d+(?:st|nd|rd|th)\s+season$/iu,
    /\s+(?:final\s+season|финальный\s+сезон)$/iu,
    /\s+\S+[編篇]$/u,
    /\s+(?:0|[1-9]\d*|ii|iii|iv|v|vi)$/iu,
  ];

  for (let pass = 0; pass < 3; pass += 1) {
    let changed = false;
    for (const pattern of trailingPatterns) {
      const stripped = text.replace(pattern, '').replace(/[.\s\-—–:/]+$/, '').trim();
      if (stripped !== text && isValidFranchiseRoot(stripped)) {
        text = stripped;
        changed = true;
      }
    }
    if (!changed) break;
  }

  return text.replace(/[.\s\-—–:/]+$/, '').trim();
}

export function isValidFranchiseRoot(root: string): boolean {
  const trimmed = root.trim();
  if (!trimmed) return false;
  if (CJK_RE.test(trimmed)) {
    return trimmed.length >= 2;
  }
  return trimmed.length >= 4;
}

function cleanForPrefixCheck(raw: string): string {
  return stripJapaneseMediaPrefix(raw)
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[「」『』]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchesFranchiseRoot(
  candidateTitle: string,
  root: string,
  requireExplicitDelimiter: boolean
): boolean {
  const cleanRoot = cleanForPrefixCheck(root);
  const cleanCandidate = cleanForPrefixCheck(candidateTitle);
  if (!cleanRoot || !cleanCandidate) return false;

  if (cleanCandidate === cleanRoot) return true;

  if (!cleanCandidate.startsWith(cleanRoot)) {
    const normRoot = normalizeTitleForCompare(root);
    const normCandidate = normalizeTitleForCompare(candidateTitle);
    if (!normRoot || normCandidate !== normRoot) {
      if (!requireExplicitDelimiter && normRoot && normCandidate.startsWith(`${normRoot} `)) {
        return true;
      }
      return false;
    }
    return true;
  }

  const rest = cleanCandidate.slice(cleanRoot.length);
  if (!rest) return true;

  if (CJK_RE.test(cleanRoot)) {
    return /^[\s:：\-—–/|.,!?·(（\d]|^[\u3040-\u30ff\u3400-\u9fff]/.test(rest);
  }

  if (!requireExplicitDelimiter) {
    return /^[\s:：\-—–/|.,!?·(（\d]/.test(rest);
  }

  return (
    /^[:：\-—–/|·(]/.test(rest) ||
    /^\s*[:：\-—–/|·(]/.test(rest) ||
    /^\s+(?:0|[1-9]\d*|ii|iii|iv|v|vi|часть|part|сезон|season|фильм|movie|film)(?:$|\s|[:.,\-—–])/i.test(
      rest
    )
  );
}

interface KpRelatedRawItem {
  filmId?: number;
  kinopoiskId?: number;
  nameRu?: string | null;
  nameEn?: string | null;
  nameOriginal?: string | null;
  relationType?: string | null;
}

interface KpRelatedEntry {
  kpId: number;
  nameRu: string;
  nameEn: string;
  nameOriginal: string;
  relationLabel: string;
}

function translateKpRelation(relationType?: string | null): string {
  switch ((relationType ?? '').toUpperCase()) {
    case 'PREQUEL':
      return 'предыстория';
    case 'SEQUEL':
      return 'продолжение';
    default:
      return '';
  }
}

async function fetchKpSequelsAndPrequels(
  kpId: number,
  apiKey: string
): Promise<{ items: KpRelatedEntry[]; ok: boolean }> {
  try {
    const res = await fetch(
      `https://kinopoiskapiunofficial.tech/api/v2.1/films/${encodeURIComponent(
        String(kpId)
      )}/sequels_and_prequels`,
      {
        headers: {
          'X-API-KEY': apiKey,
          'Content-Type': 'application/json',
        },
      }
    );

    if (res.status === 404) {
      return { items: [], ok: true };
    }
    if (!res.ok) {
      return { items: [], ok: false };
    }

    const payload = (await res.json()) as KpRelatedRawItem[] | { items?: KpRelatedRawItem[] };
    const rawList = Array.isArray(payload)
      ? payload
      : Array.isArray(payload?.items)
        ? payload.items
        : [];

    const items: KpRelatedEntry[] = [];
    const seenIds = new Set<number>();

    for (const raw of rawList) {
      const id = raw.filmId ?? raw.kinopoiskId;
      if (!id || seenIds.has(id)) continue;
      // Strictly exclude unrelated remakes / separate-era adaptations (e.g., Dune 1984, Odyssey 1997)
      if ((raw.relationType ?? '').toUpperCase() === 'REMAKE') continue;
      seenIds.add(id);
      items.push({
        kpId: id,
        nameRu: raw.nameRu?.trim() ?? '',
        nameEn: raw.nameEn?.trim() ?? '',
        nameOriginal: raw.nameOriginal?.trim() ?? '',
        relationLabel: translateKpRelation(raw.relationType),
      });
    }

    return { items, ok: true };
  } catch {
    return { items: [], ok: false };
  }
}

interface AniListDate {
  year?: number | null;
  month?: number | null;
  day?: number | null;
}

interface AniListTitle {
  romaji?: string | null;
  english?: string | null;
  native?: string | null;
}

interface AniListRawNode {
  id: number;
  type?: string | null;
  format?: string | null;
  status?: string | null;
  episodes?: number | null;
  startDate?: AniListDate | null;
  title?: AniListTitle | null;
  relations?: {
    edges?: Array<{
      relationType?: string | null;
      node?: AniListRawNode | null;
    }> | null;
  } | null;
}

interface AniListGraphNode {
  id: number;
  format: string;
  status: string;
  episodes: number | null;
  startDateIso: string;
  year: number | null;
  titles: {
    romaji: string;
    english: string;
    native: string;
  };
  relationLabel: string;
  isMainSequelChain: boolean;
}

const ANILIST_ALLOWED_FORMATS = new Set(['TV', 'TV_SHORT', 'MOVIE', 'ONA', 'OVA']);
// Exclude SUMMARY, COMPILATION, and ALTERNATIVE (recap movies / alternate re-edits)
const ANILIST_ALLOWED_RELATIONS = new Set([
  'PREQUEL',
  'SEQUEL',
  'PARENT',
  'SIDE_STORY',
  'SPIN_OFF',
  'CONTAINS',
]);
const ANILIST_RECAP_RELATIONS = new Set(['SUMMARY', 'COMPILATION']);

const ANILIST_FRANCHISE_QUERY = `
query ($search: String) {
  Page(page: 1, perPage: 6) {
    media(search: $search, type: ANIME, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
      id
      type
      format
      status
      episodes
      startDate { year month day }
      title { romaji english native }
      relations {
        edges {
          relationType
          node {
            id
            type
            format
            status
            episodes
            startDate { year month day }
            title { romaji english native }
            relations {
              edges {
                relationType
                node {
                  id
                  type
                  format
                  status
                  episodes
                  startDate { year month day }
                  title { romaji english native }
                }
              }
            }
          }
        }
      }
    }
  }
}
`;

function formatAniListDate(date?: AniListDate | null): { iso: string; year: number | null } {
  if (!date?.year || !Number.isFinite(date.year)) {
    return { iso: '', year: null };
  }
  const y = String(date.year).padStart(4, '0');
  const m = String(date.month && date.month >= 1 && date.month <= 12 ? date.month : 1).padStart(
    2,
    '0'
  );
  const d = String(date.day && date.day >= 1 && date.day <= 31 ? date.day : 1).padStart(2, '0');
  return { iso: `${y}-${m}-${d}`, year: date.year };
}

function scoreAniListCandidate(node: AniListRawNode, details: MediaDetails): number {
  const targetTitles = [details.originalTitle, details.englishTitle, details.title]
    .filter((v): v is string => Boolean(v && v.trim()))
    .map(normalizeTitleForCompare)
    .filter(Boolean);

  const nodeTitles = [node.title?.native, node.title?.english, node.title?.romaji]
    .filter((v): v is string => Boolean(v && v.trim()))
    .map(normalizeTitleForCompare)
    .filter(Boolean);

  let score = 0;
  for (const nt of nodeTitles) {
    for (const tt of targetTitles) {
      if (nt === tt) {
        score = Math.max(score, 60);
      } else if (nt.includes(tt) || tt.includes(nt)) {
        score = Math.max(score, 25);
      }
    }
  }

  const fmt = (node.format ?? '').toUpperCase();
  if (details.mediaType === 'tv' && (fmt === 'TV' || fmt === 'TV_SHORT' || fmt === 'ONA')) {
    score += 25;
  } else if (details.mediaType === 'movie' && (fmt === 'MOVIE' || fmt === 'OVA' || fmt === 'SPECIAL')) {
    score += 25;
  } else if (fmt) {
    score -= 10;
  }

  const detailYear = details.releaseYear ? Number(details.releaseYear) : null;
  const nodeYear = node.startDate?.year ?? null;
  if (detailYear && nodeYear) {
    const diff = Math.abs(detailYear - nodeYear);
    if (diff === 0) score += 30;
    else if (diff === 1) score += 15;
    else if (diff >= 3) score -= 25;
  }

  return score;
}

function translateAniListRelation(relationType: string, format: string): string {
  switch (relationType) {
    case 'PREQUEL':
      return 'предыстория';
    case 'SEQUEL':
      return format === 'MOVIE' ? 'продолжение' : '';
    case 'SIDE_STORY':
      return 'ответвление';
    case 'SPIN_OFF':
      return 'спин-офф';
    default:
      return '';
  }
}

function collectAniListNodeTitles(node: AniListRawNode): string[] {
  return [node.title?.native, node.title?.english, node.title?.romaji]
    .filter((v): v is string => Boolean(v && v.trim()))
    .map(normalizeTitleForCompare)
    .filter((t) => t.length >= 2);
}

function isAniListNodeRecapTitle(node: AniListRawNode): boolean {
  return (
    isRecapText(node.title?.native) ||
    isRecapText(node.title?.english) ||
    isRecapText(node.title?.romaji)
  );
}

async function fetchAniListGraph(details: MediaDetails): Promise<{
  nodes: AniListGraphNode[];
  blockedRecapTitles: Set<string>;
  ok: boolean;
}> {
  const queries = Array.from(
    new Set(
      [
        stripJapaneseMediaPrefix(details.originalTitle),
        extractFranchiseRoot(details.originalTitle),
        details.englishTitle?.trim(),
        extractFranchiseRoot(details.englishTitle ?? ''),
      ].filter((q): q is string => Boolean(q && q.length >= 2))
    )
  ).slice(0, 2);

  if (queries.length === 0) {
    return { nodes: [], blockedRecapTitles: new Set(), ok: true };
  }

  let anyRequestFailed = false;
  let matchedRoot: AniListRawNode | null = null;

  for (const search of queries) {
    try {
      const res = await fetch(ANILIST_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          query: ANILIST_FRANCHISE_QUERY,
          variables: { search },
        }),
      });

      if (!res.ok) {
        anyRequestFailed = true;
        continue;
      }

      const json = (await res.json()) as {
        data?: { Page?: { media?: AniListRawNode[] | null } | null } | null;
      };
      const candidates = json.data?.Page?.media ?? [];
      let best: { node: AniListRawNode; score: number } | null = null;
      for (const candidate of candidates) {
        const score = scoreAniListCandidate(candidate, details);
        if (!best || score > best.score) {
          best = { node: candidate, score };
        }
      }
      if (best && best.score >= 45) {
        matchedRoot = best.node;
        break;
      }
    } catch {
      anyRequestFailed = true;
    }
  }

  if (!matchedRoot) {
    return { nodes: [], blockedRecapTitles: new Set(), ok: !anyRequestFailed };
  }

  const rawNodes = new Map<number, AniListRawNode>();
  const blockedIds = new Set<number>();
  const primaryStoryIds = new Set<number>();
  const alternateRecapCandidates = new Map<number, AniListRawNode>();
  const blockedRecapTitles = new Set<string>();
  const directedEdges: Array<{ fromId: number; toId: number; relationType: string }> = [];

  const markAsRecap = (node: AniListRawNode) => {
    blockedIds.add(node.id);
    for (const t of collectAniListNodeTitles(node)) {
      blockedRecapTitles.add(t);
    }
  };

  const registerNode = (node: AniListRawNode): boolean => {
    const fmt = (node.format ?? '').toUpperCase();
    if (node.type && node.type !== 'ANIME') return false;
    if (isAniListNodeRecapTitle(node)) {
      markAsRecap(node);
      return false;
    }
    if (fmt && !ANILIST_ALLOWED_FORMATS.has(fmt)) {
      if (fmt === 'SPECIAL') markAsRecap(node);
      return false;
    }
    if (!rawNodes.has(node.id)) {
      rawNodes.set(node.id, node);
    }
    return true;
  };

  const rootIsRecap = isAniListNodeRecapTitle(matchedRoot);
  if (rootIsRecap) {
    markAsRecap(matchedRoot);
  } else {
    if (registerNode(matchedRoot)) {
      primaryStoryIds.add(matchedRoot.id);
    }
  }

  const walkEdges = (parent: AniListRawNode, depth: number) => {
    const edges = parent.relations?.edges ?? [];
    for (const edge of edges) {
      const rel = (edge.relationType ?? '').toUpperCase();
      if (!edge.node) continue;
      if (edge.node.type && edge.node.type !== 'ANIME') continue;

      const targetFmt = (edge.node.format ?? '').toUpperCase();
      const parentFmt = (parent.format ?? '').toUpperCase();
      const isAlternateRecapMovie =
        rel === 'ALTERNATIVE' &&
        (targetFmt === 'MOVIE' || targetFmt === 'SPECIAL') &&
        (parentFmt === 'TV' || parentFmt === 'TV_SHORT');

      if (ANILIST_RECAP_RELATIONS.has(rel)) {
        markAsRecap(edge.node);
        // If user opened a recap root itself, still allow stepping into its parent TV show
        if (parent.id === matchedRoot?.id && (targetFmt === 'TV' || targetFmt === 'TV_SHORT')) {
          if (registerNode(edge.node) && depth < 2) {
            primaryStoryIds.add(edge.node.id);
            walkEdges(edge.node, depth + 1);
          }
        }
        continue;
      }

      if (isAlternateRecapMovie) {
        alternateRecapCandidates.set(edge.node.id, edge.node);
        continue;
      }

      if (!ANILIST_ALLOWED_RELATIONS.has(rel)) continue;
      if (!registerNode(edge.node)) continue;
      if (
        rel === 'PREQUEL' ||
        rel === 'SEQUEL' ||
        rel === 'SIDE_STORY' ||
        rel === 'SPIN_OFF'
      ) {
        primaryStoryIds.add(edge.node.id);
      }
      directedEdges.push({ fromId: parent.id, toId: edge.node.id, relationType: rel });
      if (depth < 2) {
        walkEdges(edge.node, depth + 1);
      }
    }
  };

  walkEdges(matchedRoot, 1);

  // Only block ALTERNATIVE movies that were NOT reached via a real story edge (e.g. JJK Hidden Inventory Movie),
  // preserving original sequel movies that later got adapted into TV arcs (e.g. Demon Slayer: Mugen Train).
  for (const [id, node] of alternateRecapCandidates.entries()) {
    if (!primaryStoryIds.has(id)) {
      markAsRecap(node);
    }
  }

  // Remove any node that was flagged as a recap
  for (const id of blockedIds) {
    rawNodes.delete(id);
  }

  // Identify TV nodes connected via PREQUEL/SEQUEL chain (potential seasons of the main TV show)
  const mainTvChainIds = new Set<number>();
  const tvSeed =
    !blockedIds.has(matchedRoot.id) &&
    (matchedRoot.format === 'TV' || matchedRoot.format === 'TV_SHORT')
      ? matchedRoot.id
      : Array.from(rawNodes.values()).find(
          (n) => n.format === 'TV' || n.format === 'TV_SHORT'
        )?.id;

  if (tvSeed !== undefined) {
    mainTvChainIds.add(tvSeed);
    let expanded = true;
    while (expanded) {
      expanded = false;
      for (const edge of directedEdges) {
        if (edge.relationType !== 'PREQUEL' && edge.relationType !== 'SEQUEL') continue;
        const fromNode = rawNodes.get(edge.fromId);
        const toNode = rawNodes.get(edge.toId);
        if (!fromNode || !toNode) continue;
        const fromIsTv = fromNode.format === 'TV' || fromNode.format === 'TV_SHORT';
        const toIsTv = toNode.format === 'TV' || toNode.format === 'TV_SHORT';
        if (!fromIsTv || !toIsTv) continue;
        if (mainTvChainIds.has(edge.fromId) && !mainTvChainIds.has(edge.toId)) {
          mainTvChainIds.add(edge.toId);
          expanded = true;
        } else if (mainTvChainIds.has(edge.toId) && !mainTvChainIds.has(edge.fromId)) {
          mainTvChainIds.add(edge.fromId);
          expanded = true;
        }
      }
    }
  }

  const graphNodes: AniListGraphNode[] = [];
  for (const node of rawNodes.values()) {
    const fmt = (node.format ?? 'TV').toUpperCase();
    const { iso, year } = formatAniListDate(node.startDate);

    let relationLabel = '';
    const incomingFromTv = directedEdges.find(
      (e) =>
        e.toId === node.id &&
        (rawNodes.get(e.fromId)?.format === 'TV' ||
          rawNodes.get(e.fromId)?.format === 'TV_SHORT') &&
        e.relationType !== 'PARENT'
    );
    const outgoingToTv = directedEdges.find(
      (e) =>
        e.fromId === node.id &&
        (rawNodes.get(e.toId)?.format === 'TV' || rawNodes.get(e.toId)?.format === 'TV_SHORT')
    );

    if (incomingFromTv) {
      relationLabel = translateAniListRelation(incomingFromTv.relationType, fmt);
    } else if (outgoingToTv) {
      if (outgoingToTv.relationType === 'SEQUEL' && fmt === 'MOVIE') {
        relationLabel = 'предыстория';
      } else if (outgoingToTv.relationType === 'PREQUEL' && fmt === 'MOVIE') {
        relationLabel = 'продолжение';
      } else if (outgoingToTv.relationType === 'PARENT' && fmt === 'MOVIE') {
        relationLabel = 'ответвление';
      }
    }

    graphNodes.push({
      id: node.id,
      format: fmt,
      status: (node.status ?? '').toUpperCase(),
      episodes: typeof node.episodes === 'number' && node.episodes > 0 ? node.episodes : null,
      startDateIso: iso,
      year,
      titles: {
        romaji: node.title?.romaji?.trim() ?? '',
        english: node.title?.english?.trim() ?? '',
        native: node.title?.native?.trim() ?? '',
      },
      relationLabel,
      isMainSequelChain: mainTvChainIds.has(node.id),
    });
  }

  return { nodes: graphNodes, blockedRecapTitles, ok: true };
}

interface FranchiseEntity {
  item: MediaItem;
  relationLabel: string;
  kindOverride?: WatchOrderEntryKind;
  kpId?: number | null;
}

function isDocumentaryJunk(candidate: MediaItem, currentDetails: MediaDetails): boolean {
  const currentIsDoc =
    currentDetails.genreIds.includes(99) || currentDetails.genres.some((g) => g.id === 99);
  if (currentIsDoc) return false;
  return candidate.genreIds.includes(99);
}

function isLowQualityGhost(candidate: MediaItem): boolean {
  if (isUnreleasedMedia({ releaseDate: candidate.releaseDate })) return false;
  if (!candidate.releaseDate) return false;
  return candidate.voteCount < 5;
}

function matchesBlockedRecapTitle(item: MediaItem, blockedTitles: Set<string>): boolean {
  if (blockedTitles.size === 0) return false;
  const candTitles = [item.title, item.originalTitle]
    .filter(Boolean)
    .map(normalizeTitleForCompare)
    .filter((t) => t.length >= 2);
  for (const ct of candTitles) {
    if (blockedTitles.has(ct)) return true;
  }
  return false;
}

function matchTmdbItemToTitles(
  candidates: MediaItem[],
  queryTitles: string[],
  options: {
    expectedMediaType?: MediaType;
    expectedYear?: number | null;
    isAnime: boolean;
    currentDetails: MediaDetails;
  }
): MediaItem | null {
  const normQueries = queryTitles
    .filter(Boolean)
    .map(normalizeTitleForCompare)
    .filter((t) => t.length >= 2);
  if (normQueries.length === 0) return null;

  let best: { item: MediaItem; score: number } | null = null;

  for (const cand of candidates) {
    if (isDocumentaryJunk(cand, options.currentDetails)) continue;
    if (options.isAnime && !isAnimeMedia(cand)) continue;
    if (options.expectedMediaType && cand.mediaType !== options.expectedMediaType) continue;

    const candTitles = [cand.title, cand.originalTitle]
      .filter(Boolean)
      .map(normalizeTitleForCompare);

    let titleScore = 0;
    for (const ct of candTitles) {
      for (const qt of normQueries) {
        if (ct === qt) {
          titleScore = Math.max(titleScore, 80);
        } else if (ct.startsWith(`${qt} `) || qt.startsWith(`${ct} `)) {
          titleScore = Math.max(titleScore, 45);
        } else if (
          Math.min(ct.length, qt.length) >= 5 &&
          (ct.includes(qt) || qt.includes(ct))
        ) {
          titleScore = Math.max(titleScore, 30);
        }
      }
    }
    if (titleScore === 0) continue;

    let score = titleScore;
    if (options.expectedYear && cand.releaseYear) {
      const diff = Math.abs(options.expectedYear - Number(cand.releaseYear));
      if (diff === 0) score += 30;
      else if (diff === 1) score += 15;
      else if (diff >= 3) score -= 35;
    }

    if (cand.voteCount >= 20) score += 5;
    if (!best || score > best.score) {
      best = { item: cand, score };
    }
  }

  return best && best.score >= 55 ? best.item : null;
}

function isExplicitSeasonTitle(node: AniListGraphNode): boolean {
  const combined = `${node.titles.english} ${node.titles.romaji} ${node.titles.native}`.toLowerCase();
  return (
    /\b(?:season\s*\d|\d+(?:st|nd|rd|th)\s+season|part\s*\d|cour\s*\d)\b/i.test(combined) ||
    /第\d+期/.test(combined)
  );
}

function buildSeasonTitle(showTitle: string, season: SeasonSummary): string {
  const genericPattern = /^(?:сезон|season)\s*\d+$/i;
  const rawName = season.name?.trim() ?? '';
  if (!rawName || genericPattern.test(rawName)) {
    return `${showTitle} · Сезон ${season.seasonNumber}`;
  }
  const normShow = normalizeTitleForCompare(showTitle);
  const normSeason = normalizeTitleForCompare(rawName);
  if (normSeason.startsWith(normShow)) {
    return rawName;
  }
  return `${showTitle} · Сезон ${season.seasonNumber}`;
}

function buildSeasonSubtitle(showTitle: string, season: SeasonSummary): string {
  const parts: string[] = ['сезон'];
  const genericPattern = /^(?:сезон|season)\s*\d+$/i;
  const rawName = season.name?.trim() ?? '';
  const normShow = normalizeTitleForCompare(showTitle);
  const normSeason = normalizeTitleForCompare(rawName);
  const alreadyInTitle = Boolean(normShow && normSeason.startsWith(normShow));
  if (rawName && !genericPattern.test(rawName) && !alreadyInTitle) {
    parts.push(rawName);
  }
  if (season.episodeCount > 0) {
    parts.push(`${season.episodeCount} сер.`);
  }
  return parts.join(', ');
}

function buildEntitySubtitle(
  entity: FranchiseEntity,
  seasonCount?: number
): { kind: WatchOrderEntryKind; subtitle: string } {
  if (entity.item.mediaType === 'movie') {
    const kind = entity.kindOverride ?? 'movie';
    const baseLabel = kind === 'ova' ? 'OVA' : kind === 'special' ? 'спешл' : 'фильм';
    return {
      kind,
      subtitle: entity.relationLabel ? `${baseLabel}, ${entity.relationLabel}` : baseLabel,
    };
  }

  const parts: string[] = ['сериал'];
  if (entity.relationLabel) {
    parts.push(entity.relationLabel);
  }
  if (seasonCount && seasonCount > 1) {
    parts.push(`${seasonCount} сез.`);
  }
  return {
    kind: 'tv',
    subtitle: parts.join(', '),
  };
}

function sortWatchOrderItems(items: WatchOrderItem[]): WatchOrderItem[] {
  const kindRank: Record<WatchOrderEntryKind, number> = {
    tv: 0,
    season: 1,
    movie: 2,
    ova: 3,
    special: 4,
  };

  return [...items].sort((a, b) => {
    const aHasDate = /^\d{4}-\d{2}-\d{2}$/.test(a.releaseDate);
    const bHasDate = /^\d{4}-\d{2}-\d{2}$/.test(b.releaseDate);
    if (aHasDate && !bHasDate) return -1;
    if (!aHasDate && bHasDate) return 1;
    if (aHasDate && bHasDate && a.releaseDate !== b.releaseDate) {
      return a.releaseDate.localeCompare(b.releaseDate);
    }
    if (a.mediaType === b.mediaType && a.id === b.id) {
      return (a.seasonNumber ?? 0) - (b.seasonNumber ?? 0);
    }
    if (kindRank[a.kind] !== kindRank[b.kind]) {
      return kindRank[a.kind] - kindRank[b.kind];
    }
    return a.title.localeCompare(b.title, 'ru');
  });
}

function isEntityUnreleased(entity: MediaItem, currentDetails: MediaDetails): boolean {
  const status =
    entity.mediaType === currentDetails.mediaType && entity.id === currentDetails.id
      ? currentDetails.status
      : undefined;
  if (!entity.releaseDate?.trim()) return true;
  return isUnreleasedMedia({ releaseDate: entity.releaseDate, status });
}

function buildDemoFranchise(details: MediaDetails): FranchiseWatchOrder {
  const entities = new Map<string, FranchiseEntity>();
  entities.set(`${details.mediaType}:${details.id}`, {
    item: details,
    relationLabel: '',
  });

  if (
    details.collection &&
    details.collection.parts.length > 1 &&
    !isRecapText(details.collection.name)
  ) {
    for (const part of details.collection.parts) {
      entities.set(`${part.mediaType}:${part.id}`, {
        item: part,
        relationLabel: '',
      });
    }
  } else {
    const mockDetails = getMockMediaDetails(details.mediaType, details.id);
    if (
      mockDetails.collection &&
      mockDetails.collection.parts.length > 1 &&
      !isRecapText(mockDetails.collection.name)
    ) {
      for (const part of mockDetails.collection.parts) {
        entities.set(`${part.mediaType}:${part.id}`, {
          item: part,
          relationLabel: '',
        });
      }
    } else if (isAnimeMedia(details)) {
      const root = extractFranchiseRoot(details.title);
      if (isValidFranchiseRoot(root)) {
        for (const mock of MOCK_MEDIA_ITEMS) {
          if (isAnimeMedia(mock) && matchesFranchiseRoot(mock.title, root, false)) {
            entities.set(`${mock.mediaType}:${mock.id}`, {
              item: mock,
              relationLabel: '',
            });
          }
        }
      }
    }
  }

  for (const [key, entity] of Array.from(entities.entries())) {
    if (isEntityUnreleased(entity.item, details) || isRecapOrCompilationItem(entity.item)) {
      entities.delete(key);
    }
  }

  const distinctTitleCount = entities.size;
  if (distinctTitleCount < 2) {
    return {
      franchiseTitle: details.title,
      distinctTitleCount,
      items: [],
      sources: ['demo'],
      fetchedAt: Date.now(),
    };
  }

  const items: WatchOrderItem[] = Array.from(entities.values()).map((entity) => {
    const { kind, subtitle } = buildEntitySubtitle(entity);
    return {
      key: `${entity.item.mediaType}:${entity.item.id}`,
      mediaType: entity.item.mediaType,
      id: entity.item.id,
      title: entity.item.title,
      originalTitle: entity.item.originalTitle,
      posterPath: entity.item.posterPath,
      releaseDate: entity.item.releaseDate,
      releaseYear: entity.item.releaseYear,
      kind,
      subtitle,
      voteAverage: entity.item.voteAverage,
      isUpcoming: false,
    };
  });

  return {
    franchiseTitle: details.collection?.name || extractFranchiseRoot(details.title) || details.title,
    distinctTitleCount,
    items: sortWatchOrderItems(items),
    sources: ['demo'],
    fetchedAt: Date.now(),
  };
}

export interface FetchFranchiseParams {
  details: MediaDetails;
  kpId?: number | null;
}

export async function fetchFranchiseWatchOrder(
  params: FetchFranchiseParams
): Promise<FranchiseWatchOrder> {
  const { details } = params;
  const kpId = params.kpId ?? details.kpId ?? null;
  const { tmdbApiKey, kpApiKey } = getEffectiveApiKeys();

  if (!tmdbApiKey) {
    return buildDemoFranchise(details);
  }

  const cacheKey = `${details.mediaType}:${details.id}`;
  const cached = getCachedFranchise(cacheKey);
  const canUpgradeWithKp = Boolean(cached && kpApiKey && kpId && !cached.kpChecked);
  if (cached && !canUpgradeWithKp) {
    return cached;
  }

  const isAnime = isAnimeMedia(details);
  const entities = new Map<string, FranchiseEntity>();
  const sources = new Set<FranchiseSource>();
  let allSourcesSucceeded = true;

  const upsertEntity = (
    item: MediaItem,
    relationLabel = '',
    kindOverride?: WatchOrderEntryKind,
    entityKpId?: number | null
  ) => {
    const key = `${item.mediaType}:${item.id}`;
    const existing = entities.get(key);
    if (existing) {
      if (!existing.relationLabel && relationLabel) {
        existing.relationLabel = relationLabel;
      }
      if (!existing.kindOverride && kindOverride) {
        existing.kindOverride = kindOverride;
      }
      if (!existing.kpId && entityKpId) {
        existing.kpId = entityKpId;
      }
      return;
    }
    entities.set(key, { item, relationLabel, kindOverride, kpId: entityKpId ?? item.kpId ?? null });
  };

  // Seed with the current title (later filtered if it is itself unreleased/recap/unplayable)
  upsertEntity(details, '', undefined, kpId);

  // 1. TMDb Official Movie Collection — ignore anime recap/compilation collections (e.g. 鬼滅の刃 総集編)
  const hasValidCollection =
    Boolean(details.collection && details.collection.parts.length > 1) &&
    !isRecapText(details.collection?.name);

  if (hasValidCollection && details.collection) {
    sources.add('tmdb-collection');
    for (const part of details.collection.parts) {
      if (isAnime && isRecapOrCompilationItem(part)) continue;
      upsertEntity(part);
    }
  }

  // Prepare franchise roots (used ONLY for anime resolution — never for non-anime homonyms!)
  const ruRoot = extractFranchiseRoot(details.title);
  const origRoot = extractFranchiseRoot(details.originalTitle);
  const enRoot = details.englishTitle ? extractFranchiseRoot(details.englishTitle) : '';
  const validRoots = Array.from(
    new Set([origRoot, enRoot, ruRoot].filter(isValidFranchiseRoot))
  );

  // 2. Parallel upstream queries:
  //    - Non-anime: ONLY Kinopoisk sequels/prequels (no TMDb title search -> zero homonyms like Odyssey 1992!)
  //    - Anime: Kinopoisk + AniList graph + TMDb Japanese candidate pool for ID resolution
  const kpPromise =
    kpApiKey && kpId && kpId > 0
      ? fetchKpSequelsAndPrequels(kpId, kpApiKey)
      : Promise.resolve({ items: [] as KpRelatedEntry[], ok: true });

  const anilistPromise = isAnime
    ? fetchAniListGraph(details)
    : Promise.resolve({
        nodes: [] as AniListGraphNode[],
        blockedRecapTitles: new Set<string>(),
        ok: true,
      });

  const tmdbSearchQueries = isAnime
    ? Array.from(new Set([origRoot, ruRoot, enRoot].filter(isValidFranchiseRoot))).slice(0, 2)
    : [];

  const tmdbSearchPromise = Promise.all(
    tmdbSearchQueries.map((q) =>
      searchTmdbMultiCandidates(q)
        .then((items) => ({ items, ok: true }))
        .catch(() => ({ items: [] as MediaItem[], ok: false }))
    )
  );

  const [kpResult, anilistResult, tmdbSearchResults] = await Promise.all([
    kpPromise,
    anilistPromise,
    tmdbSearchPromise,
  ]);

  if (!kpResult.ok) allSourcesSucceeded = false;
  if (!anilistResult.ok) allSourcesSucceeded = false;
  if (tmdbSearchResults.some((r) => !r.ok)) allSourcesSucceeded = false;

  // Pool of raw TMDb search candidates (used to resolve AniList/KP nodes without extra calls)
  const rawTmdbPool: MediaItem[] = [];
  const rawTmdbSeen = new Set<string>();
  const addToRawPool = (item: MediaItem) => {
    const key = `${item.mediaType}:${item.id}`;
    if (!rawTmdbSeen.has(key)) {
      rawTmdbSeen.add(key);
      rawTmdbPool.push(item);
    }
  };
  addToRawPool(details);
  if (hasValidCollection && details.collection) {
    for (const part of details.collection.parts) {
      addToRawPool(part);
    }
  }
  for (const batch of tmdbSearchResults) {
    for (const item of batch.items) {
      addToRawPool(item);
    }
  }

  // 3. Resolve Kinopoisk direct sequels & prequels (excluding REMAKEs) to TMDb items
  if (kpResult.items.length > 0) {
    const kpToResolve = kpResult.items.slice(0, MAX_KP_TMDB_LOOKUPS);
    let addedFromKp = false;

    await Promise.all(
      kpToResolve.map(async (kpItem) => {
        const queryTitles = [kpItem.nameOriginal, kpItem.nameEn, kpItem.nameRu].filter(Boolean);
        let matched = matchTmdbItemToTitles(rawTmdbPool, queryTitles, {
          isAnime,
          currentDetails: details,
        });

        if (!matched) {
          const searchTerm = kpItem.nameOriginal || kpItem.nameEn || kpItem.nameRu;
          if (searchTerm) {
            try {
              const found = await searchTmdbMultiCandidates(searchTerm);
              for (const f of found) addToRawPool(f);
              matched = matchTmdbItemToTitles(found, queryTitles, {
                isAnime,
                currentDetails: details,
              });
              if (!matched && kpItem.nameRu && kpItem.nameRu !== searchTerm) {
                const ruFound = await searchTmdbMultiCandidates(kpItem.nameRu);
                for (const f of ruFound) addToRawPool(f);
                matched = matchTmdbItemToTitles(ruFound, queryTitles, {
                  isAnime,
                  currentDetails: details,
                });
              }
            } catch {
              allSourcesSucceeded = false;
            }
          }
        }

        if (matched) {
          if (isAnime && isRecapOrCompilationItem(matched)) return;
          upsertEntity(matched, kpItem.relationLabel, undefined, kpItem.kpId);
          addedFromKp = true;
        }
      })
    );

    if (addedFromKp) {
      sources.add('kinopoisk');
    }
  }

  // 4. Anime resolution:
  //    - Prefer AniList's curated non-recap graph when available.
  //    - Fall back to strict TMDb Japanese animation search ONLY if AniList returned no graph.
  const virtualSeasonsByTvId = new Map<number, AniListGraphNode[]>();

  if (isAnime && anilistResult.nodes.length > 0) {
    sources.add('anilist');

    const unmatchedMajorNodes: AniListGraphNode[] = [];
    const matchedTvByAniListId = new Map<number, number>();

    for (const node of anilistResult.nodes) {
      const expectedMediaType: MediaType | undefined =
        node.format === 'MOVIE'
          ? 'movie'
          : node.format === 'TV' || node.format === 'TV_SHORT' || node.format === 'ONA'
            ? 'tv'
            : undefined;
      const nodeTitles = [node.titles.native, node.titles.english, node.titles.romaji].filter(
        Boolean
      );

      const matched = matchTmdbItemToTitles(rawTmdbPool, nodeTitles, {
        expectedMediaType,
        expectedYear: node.year,
        isAnime: true,
        currentDetails: details,
      });

      if (matched) {
        if (isRecapOrCompilationItem(matched)) continue;
        const kindOverride: WatchOrderEntryKind | undefined =
          node.format === 'OVA' ? 'ova' : undefined;
        upsertEntity(matched, node.relationLabel, kindOverride);
        if (matched.mediaType === 'tv') {
          matchedTvByAniListId.set(node.id, matched.id);
        }
      } else if (
        node.format === 'MOVIE' ||
        ((node.format === 'TV' || node.format === 'TV_SHORT' || node.format === 'ONA') &&
          !isExplicitSeasonTitle(node))
      ) {
        unmatchedMajorNodes.push(node);
      }
    }

    const toLookup = unmatchedMajorNodes
      .sort((a, b) => {
        if (a.format === 'MOVIE' && b.format !== 'MOVIE') return -1;
        if (a.format !== 'MOVIE' && b.format === 'MOVIE') return 1;
        return (a.startDateIso || '9999').localeCompare(b.startDateIso || '9999');
      })
      .slice(0, MAX_ANILIST_TMDB_LOOKUPS);

    await Promise.all(
      toLookup.map(async (node) => {
        const searchQuery = node.titles.native || node.titles.english || node.titles.romaji;
        if (!searchQuery) return;
        const expectedMediaType: MediaType = node.format === 'MOVIE' ? 'movie' : 'tv';
        const nodeTitles = [node.titles.native, node.titles.english, node.titles.romaji].filter(
          Boolean
        );

        try {
          const found = await searchTmdbMultiCandidates(searchQuery);
          for (const f of found) addToRawPool(f);
          const matched = matchTmdbItemToTitles(found, nodeTitles, {
            expectedMediaType,
            expectedYear: node.year,
            isAnime: true,
            currentDetails: details,
          });
          if (matched && !isRecapOrCompilationItem(matched)) {
            upsertEntity(matched, node.relationLabel);
            if (matched.mediaType === 'tv') {
              matchedTvByAniListId.set(node.id, matched.id);
            }
          }
        } catch {
          allSourcesSucceeded = false;
        }
      })
    );

    const mainChainNodes = anilistResult.nodes
      .filter((n) => n.isMainSequelChain && (n.format === 'TV' || n.format === 'TV_SHORT'))
      .sort((a, b) => (a.startDateIso || '9999').localeCompare(b.startDateIso || '9999'));

    if (mainChainNodes.length >= 2 && mainChainNodes.length <= MAX_EXPANDED_SEASONS) {
      const resolvedTvIds = new Set<number>();
      for (const n of mainChainNodes) {
        const tvId = matchedTvByAniListId.get(n.id);
        if (tvId !== undefined) resolvedTvIds.add(tvId);
      }

      if (resolvedTvIds.size === 1) {
        const [singleTvId] = Array.from(resolvedTvIds);
        virtualSeasonsByTvId.set(singleTvId, mainChainNodes);
      }
    }
  } else if (isAnime) {
    // Fallback strict TMDb search for anime only when AniList had no match or failed
    let addedFromTmdbSearch = false;
    for (const cand of rawTmdbPool) {
      if (cand.mediaType === details.mediaType && cand.id === details.id) continue;
      if (entities.has(`${cand.mediaType}:${cand.id}`)) continue;
      if (isDocumentaryJunk(cand, details)) continue;
      if (!isAnimeMedia(cand)) continue;
      if (isLowQualityGhost(cand)) continue;
      if (isRecapOrCompilationItem(cand)) continue;
      if (matchesBlockedRecapTitle(cand, anilistResult.blockedRecapTitles)) continue;

      const matchesAnyRoot = validRoots.some(
        (root) =>
          matchesFranchiseRoot(cand.title, root, false) ||
          matchesFranchiseRoot(cand.originalTitle, root, false)
      );
      if (matchesAnyRoot) {
        upsertEntity(cand);
        addedFromTmdbSearch = true;
      }
    }
    if (addedFromTmdbSearch) {
      sources.add('tmdb-search');
    }
  }

  // 5. Remove unreleased titles, recaps/compilations, and AniList-blocked recaps before availability checks
  for (const [key, entity] of Array.from(entities.entries())) {
    if (isEntityUnreleased(entity.item, details)) {
      entities.delete(key);
      continue;
    }
    if (
      isAnime &&
      (isRecapOrCompilationItem(entity.item) ||
        matchesBlockedRecapTitle(entity.item, anilistResult.blockedRecapTitles))
    ) {
      entities.delete(key);
    }
  }

  const franchiseTitle =
    (hasValidCollection ? details.collection?.name : undefined) ||
    (isValidFranchiseRoot(ruRoot) ? ruRoot : details.title);

  // Early exit before external_ids / RU player availability checks if < 2 candidates remain
  if (entities.size < 2) {
    const emptyResult: FranchiseWatchOrder = {
      franchiseTitle,
      distinctTitleCount: entities.size,
      items: [],
      sources: Array.from(sources),
      kpChecked: Boolean(kpApiKey && kpId && kpResult.ok),
      fetchedAt: Date.now(),
    };
    if (allSourcesSucceeded) {
      saveCachedFranchise(cacheKey, emptyResult);
    }
    return emptyResult;
  }

  // 6. Verify real RU player availability for each remaining candidate (so Watch Order never leads to MEDIA NOT FOUND)
  const candidatesToVerify = Array.from(entities.entries()).slice(0, MAX_PLAYABILITY_CHECKS);

  const resolvedImdbByKey = new Map<string, string | null>();
  await Promise.all(
    candidatesToVerify.map(async ([key, entity]) => {
      if (entity.item.mediaType === details.mediaType && entity.item.id === details.id) {
        resolvedImdbByKey.set(key, details.imdbId ?? null);
        return;
      }
      if (entity.item.imdbId) {
        resolvedImdbByKey.set(key, entity.item.imdbId);
        return;
      }
      try {
        const imdbId = await fetchTmdbImdbId(entity.item.mediaType, entity.item.id);
        resolvedImdbByKey.set(key, imdbId);
      } catch {
        resolvedImdbByKey.set(key, null);
        allSourcesSucceeded = false;
      }
    })
  );

  // Run RU balancer availability checks sequentially via the shared throttled queue + 7d cache
  for (const [key, entity] of candidatesToVerify) {
    const entityImdbId = resolvedImdbByKey.get(key) ?? null;
    const entityKpId = entity.kpId ?? null;
    if (!entityImdbId && !entityKpId) {
      entities.delete(key);
      continue;
    }

    const available = await checkRuPlayerAvailability({
      imdbId: entityImdbId,
      kpId: entityKpId,
    });
    if (available === false) {
      entities.delete(key);
    } else if (available === null) {
      // Transient 429 / network failure: fail-open but do not cache unverified result
      allSourcesSucceeded = false;
    }
  }

  // Drop any excess candidates beyond MAX_PLAYABILITY_CHECKS that were not verified
  const verifiedKeys = new Set(candidatesToVerify.map(([k]) => k));
  for (const key of Array.from(entities.keys())) {
    if (!verifiedKeys.has(key)) {
      entities.delete(key);
    }
  }

  const distinctTitleCount = entities.size;
  if (distinctTitleCount < 2) {
    const emptyResult: FranchiseWatchOrder = {
      franchiseTitle,
      distinctTitleCount,
      items: [],
      sources: Array.from(sources),
      kpChecked: Boolean(kpApiKey && kpId && kpResult.ok),
      fetchedAt: Date.now(),
    };
    if (allSourcesSucceeded) {
      saveCachedFranchise(cacheKey, emptyResult);
    }
    return emptyResult;
  }

  // 7. Fetch seasons for playable TV entities so released seasons interleave chronologically with movies
  const tvEntities = Array.from(entities.values())
    .filter((e) => e.item.mediaType === 'tv')
    .sort((a, b) => {
      if (a.item.id === details.id && details.mediaType === 'tv') return -1;
      if (b.item.id === details.id && details.mediaType === 'tv') return 1;
      return (a.item.releaseDate || '9999').localeCompare(b.item.releaseDate || '9999');
    });

  const seasonsByTvId = new Map<number, SeasonSummary[]>();
  const tvIdsToFetch: number[] = [];

  for (const tvEntity of tvEntities.slice(0, MAX_TV_SEASON_LOOKUPS)) {
    if (details.mediaType === 'tv' && tvEntity.item.id === details.id && details.seasons) {
      seasonsByTvId.set(
        tvEntity.item.id,
        details.seasons.filter((s) => s.seasonNumber > 0)
      );
    } else {
      tvIdsToFetch.push(tvEntity.item.id);
    }
  }

  if (tvIdsToFetch.length > 0) {
    await Promise.all(
      tvIdsToFetch.map(async (tvId) => {
        try {
          const seasons = await fetchTvSeasonsSummary(tvId);
          seasonsByTvId.set(tvId, seasons);
        } catch {
          seasonsByTvId.set(tvId, []);
        }
      })
    );
  }

  // 8. Build chronological WatchOrderItem list (released & verified watchable items only)
  const watchItems: WatchOrderItem[] = [];

  for (const entity of entities.values()) {
    if (entity.item.mediaType === 'movie') {
      const { kind, subtitle } = buildEntitySubtitle(entity);
      watchItems.push({
        key: `movie:${entity.item.id}`,
        mediaType: 'movie',
        id: entity.item.id,
        title: entity.item.title,
        originalTitle: entity.item.originalTitle,
        posterPath: entity.item.posterPath,
        releaseDate: entity.item.releaseDate,
        releaseYear: entity.item.releaseYear,
        kind,
        subtitle,
        voteAverage: entity.item.voteAverage,
        isUpcoming: false,
      });
      continue;
    }

    const rawTmdbSeasons = seasonsByTvId.get(entity.item.id) ?? [];
    const releasedTmdbSeasons = rawTmdbSeasons.filter((s) => {
      const airDate = s.airDate?.trim() || (s.seasonNumber === 1 ? entity.item.releaseDate : '');
      return Boolean(airDate) && !isUnreleasedMedia({ releaseDate: airDate });
    });

    const rawVirtualSeasons = virtualSeasonsByTvId.get(entity.item.id) ?? [];
    const releasedVirtualSeasons = rawVirtualSeasons.filter((vSeason, idx) => {
      if (vSeason.status === 'NOT_YET_RELEASED') return false;
      const airDate = vSeason.startDateIso || (idx === 0 ? entity.item.releaseDate : '');
      return Boolean(airDate) && !isUnreleasedMedia({ releaseDate: airDate });
    });

    if (
      releasedTmdbSeasons.length >= 2 &&
      releasedTmdbSeasons.length <= MAX_EXPANDED_SEASONS
    ) {
      for (const s of releasedTmdbSeasons) {
        const releaseDate =
          s.airDate?.trim() || (s.seasonNumber === 1 ? entity.item.releaseDate : '');
        const releaseYear = releaseDate ? releaseDate.slice(0, 4) : '';
        watchItems.push({
          key: `tv:${entity.item.id}:s${s.seasonNumber}`,
          mediaType: 'tv',
          id: entity.item.id,
          seasonNumber: s.seasonNumber,
          title: buildSeasonTitle(entity.item.title, s),
          originalTitle: entity.item.originalTitle,
          posterPath: s.posterPath ?? entity.item.posterPath,
          releaseDate,
          releaseYear,
          kind: 'season',
          subtitle: buildSeasonSubtitle(entity.item.title, s),
          episodeCount: s.episodeCount > 0 ? s.episodeCount : undefined,
          voteAverage: entity.item.voteAverage,
          isUpcoming: false,
        });
      }
    } else if (releasedTmdbSeasons.length <= 1 && releasedVirtualSeasons.length >= 2) {
      releasedVirtualSeasons.forEach((vSeason, idx) => {
        const seasonNum = idx + 1;
        const releaseDate =
          vSeason.startDateIso || (seasonNum === 1 ? entity.item.releaseDate : '');
        const releaseYear = vSeason.year
          ? String(vSeason.year)
          : releaseDate
            ? releaseDate.slice(0, 4)
            : '';
        const subtitleParts = ['сезон'];
        if (vSeason.episodes) {
          subtitleParts.push(`${vSeason.episodes} сер.`);
        }

        watchItems.push({
          key: `tv:${entity.item.id}:s${seasonNum}`,
          mediaType: 'tv',
          id: entity.item.id,
          seasonNumber: seasonNum,
          title: `${entity.item.title} · Сезон ${seasonNum}`,
          originalTitle: entity.item.originalTitle,
          posterPath: entity.item.posterPath,
          releaseDate,
          releaseYear,
          kind: 'season',
          subtitle: subtitleParts.join(', '),
          episodeCount: vSeason.episodes ?? undefined,
          voteAverage: entity.item.voteAverage,
          isUpcoming: false,
        });
      });
    } else {
      const { kind, subtitle } = buildEntitySubtitle(entity, releasedTmdbSeasons.length);
      watchItems.push({
        key: `tv:${entity.item.id}`,
        mediaType: 'tv',
        id: entity.item.id,
        title: entity.item.title,
        originalTitle: entity.item.originalTitle,
        posterPath: entity.item.posterPath,
        releaseDate: entity.item.releaseDate,
        releaseYear: entity.item.releaseYear,
        kind,
        subtitle,
        voteAverage: entity.item.voteAverage,
        isUpcoming: false,
      });
    }
  }

  const result: FranchiseWatchOrder = {
    franchiseTitle,
    distinctTitleCount,
    items: sortWatchOrderItems(watchItems),
    sources: Array.from(sources),
    kpChecked: Boolean(kpApiKey && kpId && kpResult.ok),
    fetchedAt: Date.now(),
  };

  if (allSourcesSucceeded) {
    saveCachedFranchise(cacheKey, result);
  }

  return result;
}
