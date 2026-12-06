import { useEffect, useRef } from 'react';
import { getCurrentFocusKey, setFocus } from '@noriginmedia/norigin-spatial-navigation';
import { X } from 'lucide-react';
import type { VideoTrailer } from '../../types/media';
import { useBackHandler } from '../hooks';
import { FocusGroup, TvButton } from './Focusables';

/** Трейлер YouTube на весь экран. «Назад» или OK — закрыть. */
export function TrailerOverlay({ trailer, onClose }: { trailer: VideoTrailer; onClose: () => void }) {
  const previousFocusRef = useRef('');

  useEffect(() => {
    previousFocusRef.current = getCurrentFocusKey();
    const timer = window.setTimeout(() => setFocus('TRAILER-close'), 0);
    return () => {
      window.clearTimeout(timer);
      const previous = previousFocusRef.current;
      if (previous) window.setTimeout(() => setFocus(previous), 0);
    };
  }, []);

  useBackHandler(() => {
    onClose();
    return true;
  });

  const src = `https://www.youtube.com/embed/${encodeURIComponent(
    trailer.key
  )}?autoplay=1&rel=0&modestbranding=1&playsinline=1&hl=ru`;

  return (
    <div className="tv-trailer">
      <iframe
        className="tv-trailer__frame"
        src={src}
        title={trailer.name}
        allow="autoplay; encrypted-media; fullscreen"
        allowFullScreen
        tabIndex={-1}
      />
      <FocusGroup focusKey="TRAILER" isBoundary className="tv-trailer__bar">
        <span className="tv-trailer__name">{trailer.name}</span>
        <TvButton
          focusKey="TRAILER-close"
          icon={<X size={28} />}
          label="Закрыть"
          onSelect={onClose}
        />
      </FocusGroup>
    </div>
  );
}
