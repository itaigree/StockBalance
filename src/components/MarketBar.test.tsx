import { act, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderApp, sample } from '../test-utils';

afterEach(() => vi.useRealTimers());

describe('MarketBar', () => {
  it('keeps the age of the prices true on a page left open', () => {
    vi.useFakeTimers({ now: new Date('2026-10-23T10:00:10Z') });
    renderApp('portfolio', sample());
    const bar = () => screen.getByRole('region', { name: 'Market data' }).textContent;
    expect(bar()).toContain('updated just now');
    act(() => void vi.advanceTimersByTime(5 * 60_000));
    expect(bar()).toContain('updated 5 min ago');
    // A phone stops the page's timers while it is away: right again as soon as it is shown.
    vi.setSystemTime(new Date('2026-10-24T06:00:10Z'));
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(bar()).toContain('updated 20 h ago');
  });
});
