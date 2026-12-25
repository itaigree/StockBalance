import { act, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderApp, sample } from '../test-utils';

afterEach(() => vi.useRealTimers());

describe('MarketFold', () => {
  it('sums the prices up in one line below the categories, and opens to change them', async () => {
    const { user } = renderApp('portfolio', sample());
    const market = screen.getByRole('region', { name: 'Market data' });
    const fold = market.querySelector('details')!;
    expect(fold).not.toHaveAttribute('open');
    expect(fold.querySelector('summary')).toHaveTextContent(/^Prices ?updated .+ · USD\/ILS 3\.7000$/);
    const last = [...document.querySelectorAll('.category-card')].at(-1)!;
    expect(last.compareDocumentPosition(market) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await user.click(within(market).getByText('Prices'));
    expect(fold).toHaveAttribute('open');
    await user.click(within(market).getByRole('button', { name: 'edit' }));
    const rate = within(market).getByLabelText('USD/ILS rate');
    await user.clear(rate);
    await user.type(rate, '3.8{Enter}');
    expect(fold.querySelector('summary')).toHaveTextContent('USD/ILS 3.8000');
    expect(market).toHaveTextContent('USD/ILS rate entered manually, just now');
  });

  it('says in its line what is missing', () => {
    const data = sample();
    data.fx = null;
    delete data.prices.GLD;
    renderApp('portfolio', data);
    const line = screen.getByRole('region', { name: 'Market data' }).querySelector('summary')!;
    expect(line).toHaveTextContent('1 missing (GLD) · no USD/ILS rate');
  });
});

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
