import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { currentLocation, renderWithProviders } from '../test/render';
import { SearchPage } from './SearchPage';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
});

function typeAndPause(input: HTMLElement, value: string) {
  fireEvent.change(input, { target: { value } });
  act(() => {
    vi.advanceTimersByTime(400); // longer than the 350 ms debounce
  });
}

describe('SearchPage query input', () => {
  it('keeps a trailing space while the user is typing a multi-word title', () => {
    renderWithProviders(<SearchPage />, { url: '/search' });
    const input = screen.getByPlaceholderText(/Введите название/);

    typeAndPause(input, 'Во ');
    expect(input).toHaveProperty('value', 'Во ');
    expect(currentLocation.search).toBe(`?q=${encodeURIComponent('Во')}`);

    typeAndPause(input, 'Во все');
    expect(input).toHaveProperty('value', 'Во все');
  });

  it('still picks up a query that changes in the URL', () => {
    renderWithProviders(<SearchPage />, { url: '/search?q=Dune' });
    expect(screen.getByPlaceholderText(/Введите название/)).toHaveProperty('value', 'Dune');
  });

  it('keeps edited text when leaving person mode via typing/backspace', () => {
    renderWithProviders(<SearchPage />, {
      url: '/search?person=1190668&name=%D0%A2%D0%B8%D0%BC%D0%BE%D1%82%D0%B8',
    });
    const input = screen.getByPlaceholderText(/Введите название/);
    fireEvent.change(input, { target: { value: 'Тимот' } });
    expect(input).toHaveProperty('value', 'Тимот');
  });
});
