/**
 * Color indicator per technical specification:
 * green >= 7.0, gray 5.0–6.9, red < 5.0
 */
export function getRatingTextColor(score: number | null | undefined): string {
  if (score === null || score === undefined || Number.isNaN(score) || score <= 0) {
    return 'text-zinc-400';
  }
  if (score >= 7.0) return 'text-emerald-400';
  if (score >= 5.0) return 'text-zinc-300';
  return 'text-rose-400';
}

export function getRatingBadgeClasses(score: number | null | undefined): string {
  if (score === null || score === undefined || Number.isNaN(score) || score <= 0) {
    return 'bg-zinc-800/90 text-zinc-400 border-zinc-700/60';
  }
  if (score >= 7.0) {
    return 'bg-emerald-950/85 text-emerald-300 border-emerald-500/35';
  }
  if (score >= 5.0) {
    return 'bg-zinc-800/90 text-zinc-200 border-zinc-600/50';
  }
  return 'bg-rose-950/85 text-rose-300 border-rose-500/35';
}

export function formatRating(score: number | null | undefined): string {
  if (score === null || score === undefined || Number.isNaN(score) || score <= 0) {
    return '—';
  }
  return score.toFixed(1);
}

export function formatRuntime(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return '';
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) return `${mins} мин`;
  if (mins === 0) return `${hours} ч`;
  return `${hours} ч ${mins} мин`;
}
