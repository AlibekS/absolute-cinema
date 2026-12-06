import { useEffect, useRef, useState } from 'react';

interface BackdropProps {
  url: string | null;
  /** Задержка смены фона (мс): не грузим картинки, пока пользователь быстро листает. */
  delayMs?: number;
  variant?: 'home' | 'details';
}

interface Layer {
  id: number;
  url: string;
  visible: boolean;
}

/**
 * Полноэкранный фон с плавной сменой картинки (две «пластины» с crossfade).
 * Новая картинка показывается только после загрузки, чтобы не мигал чёрный экран.
 */
export function Backdrop({ url, delayMs = 350, variant = 'home' }: BackdropProps) {
  const [layers, setLayers] = useState<Layer[]>([]);
  const idRef = useRef(0);

  useEffect(() => {
    if (!url) return undefined;
    let cancelled = false;

    const timer = window.setTimeout(() => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        if (cancelled) return;
        idRef.current += 1;
        const id = idRef.current;
        setLayers((prev) => {
          if (prev.length > 0 && prev[prev.length - 1].url === url) return prev;
          // Держим максимум два слоя: уходящий и новый
          const kept = prev.slice(-1).map((l) => ({ ...l, visible: false }));
          return [...kept, { id, url, visible: false }];
        });
        // Включаем видимость кадром позже, чтобы сработал CSS-переход
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            if (cancelled) return;
            setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, visible: true } : l)));
          });
        });
      };
      img.src = url;
    }, delayMs);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [url, delayMs]);

  return (
    <div className={`tv-backdrop tv-backdrop--${variant}`} aria-hidden="true">
      {layers.map((layer) => (
        <div
          key={layer.id}
          className={`tv-backdrop__layer ${layer.visible ? 'is-visible' : ''}`}
          style={{ backgroundImage: `url("${layer.url}")` }}
        />
      ))}
      <div className="tv-backdrop__shade" />
    </div>
  );
}
