import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';

if (typeof window !== 'undefined') {
  // jsdom does not implement scrolling; pages call it on navigation
  window.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
}

afterEach(() => {
  cleanup();
  try {
    window.localStorage.clear();
  } catch {
    // Non-DOM environments have no localStorage
  }
});
