import type { ReactNode } from 'react';
import type { MediaItem } from '../../types/media';
import { genreLabels, mediaTypeLabel, ratingTone } from '../utils';

export function RatingBadge({
  source,
  score,
}: {
  source: string;
  score: number | null | undefined;
}) {
  const tone = ratingTone(score);
  return (
    <span className={`tv-rating tv-rating--${tone}`}>
      <span className="tv-rating__src">{source}</span>
      {tone === 'none' ? '—' : (score as number).toFixed(1)}
    </span>
  );
}

export function MetaLine({ parts }: { parts: Array<ReactNode | null | undefined | false> }) {
  const visible = parts.filter((p) => p !== null && p !== undefined && p !== false && p !== '');
  return (
    <div className="tv-meta">
      {visible.map((part, index) => (
        <span key={index} className="tv-meta__part">
          {part}
        </span>
      ))}
    </div>
  );
}

interface InfoPanelProps {
  item: MediaItem | null;
  /** Для «Продолжить просмотр» — строка с прогрессом вместо описания. */
  note?: string | null;
  eyebrow?: string | null;
}

/** Описание выбранного тайтла над рядами на главной (как в ТВ-приложениях кинотеатров). */
export function InfoPanel({ item, note, eyebrow }: InfoPanelProps) {
  if (!item) return <div className="tv-info" />;

  const genres = genreLabels(item.genreIds, 3);

  return (
    <div className="tv-info" key={`${item.mediaType}:${item.id}`}>
      {eyebrow && <div className="tv-info__eyebrow">{eyebrow}</div>}
      <h1 className="tv-info__title">{item.title}</h1>
      <MetaLine
        parts={[
          item.voteAverage > 0 && <RatingBadge source="TMDb" score={item.voteAverage} />,
          item.releaseYear,
          mediaTypeLabel(item),
          genres.length > 0 && genres.join(', '),
        ]}
      />
      {note ? (
        <p className="tv-info__note">{note}</p>
      ) : (
        item.overview && <p className="tv-info__overview">{item.overview}</p>
      )}
    </div>
  );
}
