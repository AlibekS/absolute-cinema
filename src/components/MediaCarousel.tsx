import { useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { MediaItem } from '../types/media';
import { MediaCard, type MediaCardWatchingActions } from './MediaCard';

interface MediaCarouselProps {
  title: string;
  subtitle?: string;
  items: MediaItem[];
  seeAllTo?: string;
  icon?: ReactNode;
  getCardExtras?: (item: MediaItem) => {
    progressLabel?: string;
    voiceoverLabel?: string;
    linkTo?: string;
    watchingActions?: MediaCardWatchingActions;
  };
}

export function MediaCarousel({
  title,
  subtitle,
  items,
  seeAllTo,
  icon,
  getCardExtras,
}: MediaCarouselProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  if (items.length === 0) return null;

  const scrollByAmount = (direction: 'left' | 'right') => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = Math.max(el.clientWidth * 0.78, 320);
    el.scrollBy({
      left: direction === 'left' ? -distance : distance,
      behavior: 'smooth',
    });
  };

  return (
    <section className="relative">
      <div className="mb-3.5 flex items-end justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {icon}
            <h2 className="font-display text-lg font-bold tracking-tight text-white sm:text-xl">
              {title}
            </h2>
          </div>
          {subtitle && <p className="mt-0.5 text-xs text-zinc-400 sm:text-sm">{subtitle}</p>}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {seeAllTo && (
            <Link
              to={seeAllTo}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-zinc-300 transition-colors hover:bg-white/5 hover:text-white sm:text-sm"
            >
              <span>Все</span>
              <ChevronRight className="h-4 w-4" />
            </Link>
          )}
          <div className="hidden items-center gap-1 md:flex">
            <button
              type="button"
              onClick={() => scrollByAmount('left')}
              aria-label={`Прокрутить «${title}» влево`}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#141821] text-zinc-300 transition-colors hover:border-white/20 hover:bg-[#1B2130] hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollByAmount('right')}
              aria-label={`Прокрутить «${title}» вправо`}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#141821] text-zinc-300 transition-colors hover:border-white/20 hover:bg-[#1B2130] hover:text-white"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="carousel-scroll flex gap-3 overflow-x-auto px-4 pb-2 sm:gap-4 sm:px-6 lg:px-8"
      >
        {items.map((item) => {
          const extras = getCardExtras?.(item);
          return (
            <div
              key={`${item.mediaType}-${item.id}`}
              className="carousel-item w-[44vw] shrink-0 xs:w-[164px] sm:w-[180px] md:w-[196px] lg:w-[208px]"
            >
              <MediaCard
                item={item}
                progressLabel={extras?.progressLabel}
                voiceoverLabel={extras?.voiceoverLabel}
                linkTo={extras?.linkTo}
                watchingActions={extras?.watchingActions}
                className="h-full"
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}
