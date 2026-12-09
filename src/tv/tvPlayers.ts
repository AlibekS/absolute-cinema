import type { RuPlayerSource } from '../services/ruPlayers';

/**
 * Строгая песочница для iframe плеера на ТВ:
 * разрешает воспроизведение видео, скрипты и fullscreen,
 * но физически блокирует всплывающие окна, кликандеры, новые вкладки,
 * alert-ловушки и редиректы родительской страницы.
 */
export const TV_PLAYER_SANDBOX =
  'allow-scripts allow-same-origin allow-forms allow-presentation';

export const BLOCKED_TV_RU_SOURCES = new Set(['turbo', 'vibix']);

const BLOCKED_TV_HOST_FRAGMENTS = [
  '2embed',
  'vidsrc',
  'vsembed',
  'kinohub',
  'kinobox.in',
];

export const TV_RU_SOURCE_PRIORITY: Record<string, number> = {
  collaps: 100,
  veoveo: 95,
  alloha: 90,
  lumex: 85,
  kodik: 80,
  kinodivbox: 75,
  hdvb: 70,
  videocdn: 65,
  cdnmovies: 60,
};

function isCleanTvEmbedUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    for (let i = 0; i < BLOCKED_TV_HOST_FRAGMENTS.length; i += 1) {
      if (host.indexOf(BLOCKED_TV_HOST_FRAGMENTS[i]) >= 0) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

function getTvSourcePriority(sourceId: string): number {
  const key = sourceId.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(TV_RU_SOURCE_PRIORITY, key)
    ? TV_RU_SOURCE_PRIORITY[key]
    : 50;
}

/**
 * Отбирает проверенные RU-балансеры для ТВ без спамных зеркал и сортирует
 * по стабильности и лёгкости на браузерах LG/Samsung.
 */
export function filterAndSortTvRuSources(sources: RuPlayerSource[]): RuPlayerSource[] {
  const filtered: RuPlayerSource[] = [];

  for (let i = 0; i < sources.length; i += 1) {
    const source = sources[i];
    if (!source || !source.id) continue;
    const idLower = source.id.trim().toLowerCase();
    if (BLOCKED_TV_RU_SOURCES.has(idLower)) continue;
    if (!isCleanTvEmbedUrl(source.iframeUrl)) continue;

    const cleanTranslations = Array.isArray(source.translations)
      ? source.translations.filter((t) => isCleanTvEmbedUrl(t.iframeUrl))
      : [];
    const distinctUrls = new Set<string>();
    for (let j = 0; j < cleanTranslations.length; j += 1) {
      distinctUrls.add(cleanTranslations[j].iframeUrl);
    }

    filtered.push({
      ...source,
      translations: cleanTranslations,
      hasSwitchableTranslations: distinctUrls.size > 1,
    });
  }

  filtered.sort((a, b) => getTvSourcePriority(b.id) - getTvSourcePriority(a.id));
  return filtered;
}
