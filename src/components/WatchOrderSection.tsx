import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ListOrdered } from 'lucide-react';
import { WATCH_STATUS_META, WATCH_STATUS_ORDER } from '../config/genres';
import { makeMediaKey, useUserStore } from '../store/useUserStore';
import type {
  FranchiseWatchOrder,
  MediaType,
  UserMediaEntry,
  WatchOrderItem,
  WatchStatus,
} from '../types/media';

interface WatchOrderSectionProps {
  franchise: FranchiseWatchOrder | undefined;
  currentMediaType: MediaType;
  currentId: number;
  activeSeason?: number;
  onSelectSeason?: (seasonNumber: number) => void;
}

const STATUS_DOT_CLASS: Record<WatchStatus, string> = {
  completed: 'bg-emerald-400 border-emerald-300 shadow-[0_0_8px_rgba(52,211,153,0.55)]',
  watching: 'bg-sky-400 border-sky-300 shadow-[0_0_8px_rgba(56,189,248,0.5)]',
  watchlist: 'bg-amber-400 border-amber-300',
  on_hold: 'bg-zinc-400 border-zinc-300',
  dropped: 'bg-rose-400 border-rose-300',
};

function pluralizePartsRu(count: number): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  if (mod100 >= 11 && mod100 <= 14) return `${count} частей`;
  if (mod10 === 1) return `${count} часть`;
  if (mod10 >= 2 && mod10 <= 4) return `${count} части`;
  return `${count} частей`;
}

function getEffectiveRowStatus(
  item: WatchOrderItem,
  entry: UserMediaEntry | undefined
): WatchStatus | null {
  if (!entry?.status) return null;
  if (item.kind !== 'season' || !item.seasonNumber) {
    return entry.status;
  }
  if (entry.status === 'completed') return 'completed';
  if (entry.status === 'watching') {
    if (item.seasonNumber < entry.season) return 'completed';
    if (item.seasonNumber === entry.season) return 'watching';
    return null;
  }
  return entry.status;
}

function buildStorePayload(item: WatchOrderItem, existing: UserMediaEntry | undefined) {
  const cleanTitle =
    existing?.title ||
    (item.kind === 'season'
      ? item.title.replace(/\s*·\s*Сезон\s*\d+$/i, '').trim()
      : item.title);

  return {
    id: item.id,
    mediaType: item.mediaType,
    title: cleanTitle || item.title,
    originalTitle: existing?.originalTitle || item.originalTitle,
    posterPath: existing?.posterPath ?? item.posterPath,
    releaseYear: existing?.releaseYear || item.releaseYear,
    tmdbRating: item.voteAverage ?? existing?.tmdbRating ?? null,
  };
}

export function WatchOrderSection({
  franchise,
  currentMediaType,
  currentId,
  activeSeason = 1,
  onSelectSeason,
}: WatchOrderSectionProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [openStatusKey, setOpenStatusKey] = useState<string | null>(null);

  const entries = useUserStore((s) => s.entries);
  const setMediaStatus = useUserStore((s) => s.setMediaStatus);
  const updateProgress = useUserStore((s) => s.updateProgress);

  // Reset accordion and popover when navigating to another title
  useEffect(() => {
    setIsOpen(false);
    setOpenStatusKey(null);
  }, [currentMediaType, currentId]);

  useEffect(() => {
    if (!openStatusKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenStatusKey(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openStatusKey]);

  if (!franchise || franchise.distinctTitleCount < 2 || franchise.items.length < 2) {
    return null;
  }

  const items = franchise.items;
  const shouldScroll = items.length > 10;

  const completedCount = items.reduce((acc, item) => {
    const entry = entries[makeMediaKey(item.mediaType, item.id)];
    return acc + (getEffectiveRowStatus(item, entry) === 'completed' ? 1 : 0);
  }, 0);

  const handleStatusPick = (item: WatchOrderItem, nextStatus: WatchStatus | null) => {
    const entry = entries[makeMediaKey(item.mediaType, item.id)];
    const payload = buildStorePayload(item, entry);

    if (item.kind === 'season' && item.seasonNumber && nextStatus === 'watching') {
      setMediaStatus(payload, 'watching');
      updateProgress(payload, { season: item.seasonNumber, episode: 1 });
    } else {
      setMediaStatus(payload, nextStatus);
    }
    setOpenStatusKey(null);
  };

  return (
    <div className="mt-5">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls="franchise-watch-order-panel"
        onClick={() => {
          setIsOpen((prev) => !prev);
          setOpenStatusKey(null);
        }}
        className="inline-flex min-h-[44px] items-center gap-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-4 text-sm font-bold text-emerald-200 transition-colors hover:border-emerald-400/55 hover:bg-emerald-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
      >
        <ListOrdered className="h-4 w-4 shrink-0 text-emerald-300" />
        <span>Порядок просмотра</span>
        <span className="rounded-md bg-emerald-400/15 px-1.5 py-0.5 text-xs font-extrabold tabular-nums text-emerald-200">
          {items.length}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-emerald-300 transition-transform duration-200 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          id="franchise-watch-order-panel"
          className="mt-3 rounded-xl border border-white/[0.08] bg-[#141821]/95 shadow-xl shadow-black/45"
        >
          {/* Compact header with franchise name & watched progress */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-2.5 text-xs text-zinc-400">
            <span className="font-semibold text-zinc-200">
              {franchise.franchiseTitle} · {pluralizePartsRu(items.length)}
            </span>
            {completedCount > 0 && (
              <span className="font-semibold text-emerald-300">
                Просмотрено {completedCount} из {items.length}
              </span>
            )}
          </div>

          <ol
            className={`divide-y divide-white/[0.05] ${
              shouldScroll ? 'max-h-[420px] overflow-y-auto' : ''
            }`}
          >
            {items.map((item, index) => {
              const isSameEntity =
                item.mediaType === currentMediaType && item.id === currentId;
              const isCurrentRow =
                isSameEntity &&
                (item.kind !== 'season' ||
                  !item.seasonNumber ||
                  item.seasonNumber === activeSeason);
              const isOtherSeasonOfCurrent =
                isSameEntity &&
                item.kind === 'season' &&
                Boolean(item.seasonNumber) &&
                item.seasonNumber !== activeSeason;

              const entry = entries[makeMediaKey(item.mediaType, item.id)];
              const effectiveStatus = getEffectiveRowStatus(item, entry);
              const statusMeta = effectiveStatus ? WATCH_STATUS_META[effectiveStatus] : null;
              const isMenuOpen = openStatusKey === item.key;
              const openUpward = shouldScroll && index >= items.length - 4;

              const metaParts = [item.subtitle, item.releaseYear].filter(Boolean).join(', ');
              const targetHref =
                item.seasonNumber && item.mediaType === 'tv'
                  ? `/watch/${item.mediaType}/${item.id}?season=${item.seasonNumber}`
                  : `/watch/${item.mediaType}/${item.id}`;

              return (
                <li
                  key={item.key}
                  className={`relative flex items-center gap-2.5 px-3 py-2 transition-colors sm:px-4 ${
                    isCurrentRow ? 'bg-white/[0.05]' : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <span className="w-6 shrink-0 text-right font-mono text-xs tabular-nums text-zinc-500">
                    {index + 1}.
                  </span>

                  <div className="min-w-0 flex-1 text-sm leading-snug">
                    {isCurrentRow ? (
                      <span className="font-bold text-white">{item.title}</span>
                    ) : isOtherSeasonOfCurrent && onSelectSeason && item.seasonNumber ? (
                      <button
                        type="button"
                        onClick={() => onSelectSeason(item.seasonNumber!)}
                        className="text-left font-semibold text-[#F46A67] transition-colors hover:text-[#FF8A87] hover:underline"
                      >
                        {item.title}
                      </button>
                    ) : (
                      <Link
                        to={targetHref}
                        className="font-semibold text-[#F46A67] transition-colors hover:text-[#FF8A87] hover:underline"
                      >
                        {item.title}
                      </Link>
                    )}

                    {metaParts && (
                      <span className="text-zinc-400">
                        {' — '}
                        {metaParts}
                      </span>
                    )}

                    {isCurrentRow && (
                      <span className="ml-2 inline-flex items-center rounded-md border border-emerald-500/35 bg-emerald-500/15 px-1.5 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wide text-emerald-300">
                        Сейчас
                      </span>
                    )}

                    {item.isUpcoming && (
                      <span className="ml-1.5 inline-flex items-center rounded-md border border-amber-500/35 bg-amber-500/15 px-1.5 py-0.5 align-middle text-[10px] font-bold text-amber-300">
                        Скоро
                      </span>
                    )}
                  </div>

                  {/* Clickable Watch Status Indicator Dot */}
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenStatusKey((prev) => (prev === item.key ? null : item.key))
                      }
                      title={
                        statusMeta
                          ? `Статус: ${statusMeta.label} (нажмите, чтобы изменить)`
                          : 'Отметить статус просмотра'
                      }
                      aria-label={
                        statusMeta
                          ? `Изменить статус «${item.title}»: ${statusMeta.label}`
                          : `Отметить статус «${item.title}»`
                      }
                      aria-expanded={isMenuOpen}
                      className="group/dot flex h-10 w-10 items-center justify-center rounded-lg transition-colors hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                    >
                      <span
                        className={`h-3.5 w-3.5 rounded-full border-2 transition-transform group-hover/dot:scale-110 ${
                          effectiveStatus
                            ? STATUS_DOT_CLASS[effectiveStatus]
                            : 'border-zinc-600 bg-transparent group-hover/dot:border-zinc-300'
                        }`}
                      />
                    </button>

                    {isMenuOpen && (
                      <>
                        <div
                          className="fixed inset-0 z-20"
                          onClick={() => setOpenStatusKey(null)}
                          aria-hidden="true"
                        />
                        <div
                          role="menu"
                          className={`absolute right-0 z-30 w-52 overflow-hidden rounded-xl border border-white/10 bg-[#141821] p-1 shadow-2xl shadow-black/80 ${
                            openUpward ? 'bottom-full mb-1' : 'top-full mt-1'
                          }`}
                        >
                          {WATCH_STATUS_ORDER.map((status) => {
                            const meta = WATCH_STATUS_META[status];
                            const isActive = effectiveStatus === status;
                            const label =
                              item.kind === 'season' &&
                              item.seasonNumber &&
                              status === 'watching'
                                ? `Смотрю (Сезон ${item.seasonNumber})`
                                : meta.label;
                            return (
                              <button
                                key={status}
                                type="button"
                                role="menuitem"
                                onClick={() =>
                                  handleStatusPick(item, isActive ? null : status)
                                }
                                className={`flex min-h-[40px] w-full items-center justify-between gap-2 rounded-lg px-3 text-left text-xs font-semibold transition-colors ${
                                  isActive
                                    ? 'bg-white/10 text-white'
                                    : 'text-zinc-300 hover:bg-white/5 hover:text-white'
                                }`}
                              >
                                <span className="inline-flex items-center gap-2">
                                  <span
                                    className={`h-2.5 w-2.5 rounded-full border ${STATUS_DOT_CLASS[status]}`}
                                  />
                                  <span className={meta.colorClass}>{label}</span>
                                </span>
                                {isActive && <span className="text-zinc-400">✓</span>}
                              </button>
                            );
                          })}
                          {entry?.status && (
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => handleStatusPick(item, null)}
                              className="mt-1 flex min-h-[38px] w-full items-center rounded-lg border-t border-white/[0.06] px-3 text-left text-xs font-medium text-zinc-400 hover:bg-white/5 hover:text-rose-300"
                            >
                              Убрать из списков
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );
}
