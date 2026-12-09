/**
 * Helpers for typo-tolerant search on top of TMDb.
 *
 * TMDb `/search/multi` only matches (almost) exact words: it does not fold «ё» into «е»
 * and does not forgive typos, so «зеленая книга» finds nothing while «зелёная книга» does.
 * These helpers build alternative spellings of a query to send to TMDb and score the
 * returned titles against what the user actually typed, so the best matches come first.
 */

const PUNCTUATION_RE = /[.,:;!?'"«»„“”‘’`()[\]{}\-‐‑‒–—―_/\\&+*#№@~|<>=^%$]/g;

/** Lowercases, folds «ё» into «е», drops punctuation and collapses whitespace. */
export function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(PUNCTUATION_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Optimal string alignment distance (Levenshtein + adjacent transpositions). */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  let prevPrev: number[] = [];
  let prev: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);

  for (let i = 1; i <= a.length; i++) {
    const current: number[] = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(prev[j] + 1, current[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        value = Math.min(value, prevPrev[j - 2] + 1);
      }
      current.push(value);
    }
    prevPrev = prev;
    prev = current;
  }

  return prev[b.length];
}

function tokenSimilarity(queryToken: string, titleToken: string): number {
  if (queryToken === titleToken) return 1;

  // The user is still typing the word: «интерс» → «интерстеллар».
  if (queryToken.length >= 2 && titleToken.startsWith(queryToken)) return 0.95;

  const maxLen = Math.max(queryToken.length, titleToken.length);
  const full = 1 - editDistance(queryToken, titleToken) / maxLen;

  // A typo inside a word that is not finished yet: «интре» → «интерстеллар».
  let partial = 0;
  if (queryToken.length >= 4 && titleToken.length > queryToken.length) {
    const prefix = titleToken.slice(0, queryToken.length);
    partial = (1 - editDistance(queryToken, prefix) / queryToken.length) * 0.9;
  }

  const score = Math.max(full, partial);
  // Words that share only a couple of letters are different words, not typos.
  return score >= 0.5 ? score : 0;
}

/**
 * How well a title matches what the user typed, from 0 (unrelated) to 1 (same text).
 * Case, «ё»/«е», punctuation and word order do not matter; typos lower the score gradually.
 */
export function titleSimilarity(query: string, title: string): number {
  const normalizedQuery = normalizeSearchText(query);
  const normalizedTitle = normalizeSearchText(title);
  if (!normalizedQuery || !normalizedTitle) return 0;
  if (normalizedQuery === normalizedTitle) return 1;

  const queryTokens = normalizedQuery.split(' ');
  const titleTokens = normalizedTitle.split(' ');

  // Spaces typed in the wrong place: «человекпаук» → «Человек-паук».
  const joinedQuery = queryTokens.join('');
  const joinedTitle = titleTokens.join('');
  const joinedScore =
    joinedQuery.length >= 4 ? 1 - editDistance(joinedQuery, joinedTitle) / Math.max(joinedQuery.length, joinedTitle.length) : 0;

  let weighted = 0;
  let totalWeight = 0;
  for (const queryToken of queryTokens) {
    let best = 0;
    for (const titleToken of titleTokens) {
      best = Math.max(best, tokenSimilarity(queryToken, titleToken));
      if (best === 1) break;
    }
    // Longer words carry more meaning than prepositions like «в» or «и».
    const weight = Math.max(queryToken.length, 2);
    weighted += best * weight;
    totalWeight += weight;
  }
  let tokenScore = totalWeight ? weighted / totalWeight : 0;

  // A whole phrase found inside a longer title is a strong match: «во все тяжкие» in «Во все тяжкие: Фильм».
  if (normalizedTitle.includes(normalizedQuery)) tokenScore = Math.max(tokenScore, 0.97);

  return Math.min(1, Math.max(tokenScore, joinedScore));
}

/** Best similarity of the query against any of the given names (Russian title, original title…). */
export function bestTitleSimilarity(query: string, names: (string | null | undefined)[]): number {
  let best = 0;
  for (const name of names) {
    if (!name) continue;
    best = Math.max(best, titleSimilarity(query, name));
    if (best === 1) break;
  }
  return best;
}

const RU_LAYOUT = 'йцукенгшщзхъфывапролджэячсмитьбю';
const EN_LAYOUT = "qwertyuiop[]asdfghjkl;'zxcvbnm,.";

/**
 * Retypes the query as if the keyboard layout had been switched: «ltkjdfz» ↔ «деловая».
 * Returns null when the query is not written entirely in one layout.
 */
export function swapKeyboardLayout(query: string): string | null {
  const lower = query.toLowerCase();
  const hasCyrillic = /[а-яё]/.test(lower);
  const hasLatin = /[a-z]/.test(lower);
  if (hasCyrillic === hasLatin) return null;

  const from = hasLatin ? EN_LAYOUT : RU_LAYOUT;
  const to = hasLatin ? RU_LAYOUT : EN_LAYOUT;
  let result = '';
  for (const char of lower) {
    const source = char === 'ё' ? 'е' : char;
    const index = from.indexOf(source);
    result += index >= 0 ? to[index] : char;
  }
  const trimmed = result.replace(/\s+/g, ' ').trim();
  return trimmed && trimmed !== lower.trim() ? trimmed : null;
}

/**
 * Spellings of the query with one «е» turned into «ё» («зеленая книга» → «зелёная книга»),
 * plus the query with every «ё» turned into «е». TMDb treats these letters as different.
 */
export function yoVariants(query: string, limit = 6): string[] {
  const base = query.replace(/\s+/g, ' ').trim();
  const variants: string[] = [];

  if (/[ёЁ]/.test(base)) {
    variants.push(base.replace(/ё/g, 'е').replace(/Ё/g, 'Е'));
  }

  for (let i = 0; i < base.length; i++) {
    const char = base[i];
    if (char !== 'е' && char !== 'Е') continue;
    const replacement = char === 'е' ? 'ё' : 'Ё';
    variants.push(base.slice(0, i) + replacement + base.slice(i + 1));
  }

  return variants.slice(0, limit);
}

/** The words of the query worth searching on their own, longest first. */
export function significantWords(query: string, limit = 2): string[] {
  const words = query
    .replace(PUNCTUATION_RE, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3);
  if (words.length < 2) return [];
  const unique = Array.from(new Set(words.map((w) => w.toLowerCase())));
  return unique.sort((a, b) => b.length - a.length).slice(0, limit);
}

/**
 * The query with the endings of long words cut off, so that TMDb's prefix matching still finds
 * titles when the typo is near the end of a word: «ведьми лес» → «ведьм лес».
 */
export function stemmedQuery(query: string): string | null {
  const words = query.replace(/\s+/g, ' ').trim().split(' ');
  let changed = false;
  const stemmed = words.map((word) => {
    if (word.length < 5) return word;
    changed = true;
    return word.slice(0, Math.max(4, word.length - (word.length >= 7 ? 2 : 1)));
  });
  return changed ? stemmed.join(' ') : null;
}
