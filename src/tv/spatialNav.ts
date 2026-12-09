export type NavDirection = 'left' | 'right' | 'up' | 'down';

export interface RectLike {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface FocusCandidate {
  el: HTMLElement;
  rect: RectLike;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

const DIRECTION_BY_KEYCODE: Record<number, NavDirection> = {
  37: 'left',
  38: 'up',
  39: 'right',
  40: 'down',
};

function isSameRect(a: RectLike, b: RectLike): boolean {
  return (
    Math.abs(a.left - b.left) < 1 &&
    Math.abs(a.top - b.top) < 1 &&
    Math.abs(a.width - b.width) < 1 &&
    Math.abs(a.height - b.height) < 1
  );
}

/**
 * Находит ближайший подходящий элемент в заданном направлении по геометрии.
 * Чистая функция для предсказуемой D-pad навигации и unit-тестирования.
 */
export function findNextFocusable(
  currentRect: RectLike,
  candidates: FocusCandidate[],
  direction: NavDirection
): HTMLElement | null {
  const cx = currentRect.left + currentRect.width / 2;
  const cy = currentRect.top + currentRect.height / 2;
  const EPS = 2;

  let bestEl: HTMLElement | null = null;
  let bestScore = Infinity;

  for (let i = 0; i < candidates.length; i += 1) {
    const candidate = candidates[i];
    const r = candidate.rect;
    if (r.width <= 0 || r.height <= 0 || isSameRect(currentRect, r)) continue;

    const tx = r.left + r.width / 2;
    const ty = r.top + r.height / 2;

    if (direction === 'right' && !(tx > cx + EPS && r.right > currentRect.right - 2)) continue;
    if (direction === 'left' && !(tx < cx - EPS && r.left < currentRect.left + 2)) continue;
    if (direction === 'down' && !(ty > cy + EPS && r.bottom > currentRect.bottom - 2)) continue;
    if (direction === 'up' && !(ty < cy - EPS && r.top < currentRect.top + 2)) continue;

    let primary = 0;
    let cross = 0;

    if (direction === 'left' || direction === 'right') {
      const gap =
        direction === 'right'
          ? Math.max(0, r.left - currentRect.right)
          : Math.max(0, currentRect.left - r.right);
      primary = gap + Math.abs(tx - cx) * 0.25;

      const yOverlap =
        Math.min(currentRect.bottom, r.bottom) - Math.max(currentRect.top, r.top);
      if (yOverlap > 0) {
        cross = Math.abs(ty - cy) * 0.2;
      } else {
        const yGap = Math.min(
          Math.abs(r.top - currentRect.bottom),
          Math.abs(currentRect.top - r.bottom)
        );
        cross = yGap + Math.abs(ty - cy) * 0.4;
      }
    } else {
      const gap =
        direction === 'down'
          ? Math.max(0, r.top - currentRect.bottom)
          : Math.max(0, currentRect.top - r.bottom);
      primary = gap + Math.abs(ty - cy) * 0.25;

      const xOverlap =
        Math.min(currentRect.right, r.right) - Math.max(currentRect.left, r.left);
      if (xOverlap > 0) {
        cross = Math.abs(tx - cx) * 0.2;
      } else {
        const xGap = Math.min(
          Math.abs(r.left - currentRect.right),
          Math.abs(currentRect.left - r.right)
        );
        cross = xGap + Math.abs(tx - cx) * 0.4;
      }
    }

    const score = primary + cross * 3.2;
    if (score < bestScore) {
      bestScore = score;
      bestEl = candidate.el;
    }
  }

  return bestEl;
}

export function getFocusableCandidates(root?: ParentNode): HTMLElement[] {
  let scope: ParentNode | undefined = root;
  if (!scope && typeof document !== 'undefined') {
    const modals = document.querySelectorAll('[data-tv-modal="true"]');
    scope = modals.length > 0 ? modals[modals.length - 1] : document;
  }
  if (!scope) return [];

  const nodes = scope.querySelectorAll(FOCUSABLE_SELECTOR);
  const result: HTMLElement[] = [];

  for (let i = 0; i < nodes.length; i += 1) {
    const el = nodes[i] as HTMLElement;
    if (el.getAttribute('data-tv-skip-focus') === 'true') continue;
    if (el.offsetWidth <= 0 || el.offsetHeight <= 0) continue;
    if (typeof window !== 'undefined' && window.getComputedStyle) {
      const style = window.getComputedStyle(el);
      if (style.visibility === 'hidden' || style.display === 'none') continue;
    }
    result.push(el);
  }

  return result;
}

export function focusAndReveal(el: HTMLElement): void {
  try {
    el.focus({ preventScroll: true });
  } catch {
    el.focus();
  }

  if (typeof window === 'undefined' || typeof el.getBoundingClientRect !== 'function') {
    return;
  }

  const rect = el.getBoundingClientRect();
  const vh = window.innerHeight || document.documentElement.clientHeight || 720;
  const topPad = 92;
  const bottomPad = 64;

  if (rect.top < topPad) {
    window.scrollBy(0, rect.top - topPad);
  } else if (rect.bottom > vh - bottomPad) {
    window.scrollBy(0, rect.bottom - (vh - bottomPad));
  }
}

function getCandidateList(excludeEl?: Element | null): FocusCandidate[] {
  const elements = getFocusableCandidates();
  const list: FocusCandidate[] = [];
  for (let i = 0; i < elements.length; i += 1) {
    const el = elements[i];
    if (el === excludeEl) continue;
    list.push({ el, rect: el.getBoundingClientRect() });
  }
  return list;
}

function pickInitialCandidate(): HTMLElement | null {
  const elements = getFocusableCandidates();
  if (elements.length === 0) return null;

  const vh = window.innerHeight || document.documentElement.clientHeight || 720;
  const isInViewport = (el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    return rect.bottom > 0 && rect.top < vh;
  };

  // После перехода между экранами фокус теряется (кнопка размонтирована).
  // Сначала ставим его на видимый контент страницы, а не на логотип в шапке.
  for (let i = 0; i < elements.length; i += 1) {
    const el = elements[i];
    if (typeof el.closest === 'function' && el.closest('.tv-main') && isInViewport(el)) {
      return el;
    }
  }
  for (let i = 0; i < elements.length; i += 1) {
    if (isInViewport(elements[i])) {
      return elements[i];
    }
  }
  return elements[0];
}

/**
 * Подключает D-pad навигацию стрелками пульта поверх нативных HTML-элементов,
 * не мешая курсору LG Magic Remote, виртуальной мыши Samsung и колёсику прокрутки.
 */
export function installSpatialNavigation(): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const direction = DIRECTION_BY_KEYCODE[event.keyCode];
    if (!direction) return;

    const active = document.activeElement as HTMLElement | null;
    const activeTag = active?.tagName;

    if (activeTag === 'IFRAME') {
      return;
    }

    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
      const input = active as HTMLInputElement;
      if (direction === 'left' || direction === 'right') {
        if (input.value && input.value.length > 0) {
          return;
        }
      }
      if (direction === 'up') {
        const nextUp = findNextFocusable(
          input.getBoundingClientRect(),
          getCandidateList(input),
          'up'
        );
        if (!nextUp) return;
        event.preventDefault();
        focusAndReveal(nextUp);
        return;
      }
    }

    if (activeTag === 'SELECT') {
      return;
    }

    const candidates = getFocusableCandidates();
    const isActiveCandidate = Boolean(active && candidates.indexOf(active) >= 0);

    if (!active || !isActiveCandidate) {
      const first = pickInitialCandidate();
      if (first) {
        event.preventDefault();
        focusAndReveal(first);
      }
      return;
    }

    const next = findNextFocusable(
      active.getBoundingClientRect(),
      getCandidateList(active),
      direction
    );
    if (next) {
      event.preventDefault();
      focusAndReveal(next);
    }
  };

  window.addEventListener('keydown', onKeyDown, false);
  return () => window.removeEventListener('keydown', onKeyDown, false);
}
