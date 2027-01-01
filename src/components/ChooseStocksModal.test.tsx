import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AppData } from '../types';
import { renderApp, sample, savedData } from '../test-utils';

/** "VOO 4" for each order on the Invest page. */
const orders = () =>
  screen.queryAllByRole('button', { name: /^Copy \S+ shares? of/ }).map((b) => {
    const [, n, t] = b.getAttribute('aria-label')!.match(/^Copy (\S+) shares? of (.+)$/)!;
    return `${t} ${n}`;
  });
const invest = async (data: AppData = sample(), amount = '20000') => {
  const app = renderApp('invest', data);
  await app.user.type(screen.getByLabelText('Amount to invest in ILS'), amount);
  return app;
};
const tick = (t: string) => screen.getByRole('checkbox', { name: new RegExp(`^${t}`) });

describe('choosing what to buy', () => {
  it('divides all the money of each category between the stocks chosen, and records it', async () => {
    const { user } = await invest();
    expect(orders()).toHaveLength(5);
    await user.click(screen.getByRole('button', { name: 'Choose which stocks to buy' }));
    const dialog = screen.getByRole('dialog', { name: 'Choose what to buy' });
    // It starts from what the app suggests.
    for (const box of within(dialog).getAllByRole('checkbox')) expect(box).toBeChecked();
    await user.click(within(dialog).getByRole('button', { name: 'Untick all' }));
    expect(within(dialog).getByRole('button', { name: 'Buy these' })).toBeDisabled();
    expect(dialog).toHaveTextContent('Tick at least one stock.');
    await user.click(tick('VOO'));
    await user.click(tick('GLD'));
    // ₪20,250 at 3.7: less than a share of either is left in any category that holds it.
    expect(dialog).toHaveTextContent('$5,340.00 (≈ ₪19,758.00) in 2 orders. ₪492.00 stays as cash.');
    await user.click(within(dialog).getByRole('button', { name: 'Buy these' }));
    expect(orders()).toEqual(['VOO 9', 'GLD 1']);

    await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
    await user.click(screen.getByRole('button', { name: 'Record purchase' }));
    await waitFor(() => expect(savedData().transactions).toHaveLength(1));
    expect(savedData().transactions[0].orders.map((o) => o.ticker)).toEqual(['VOO', 'GLD']);
    // The next round starts with the app choosing.
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '20000');
    expect(screen.getByRole('button', { name: 'Choose which stocks to buy' })).toBeInTheDocument();
  });

  it('keeps the choice after a reload and while amounts change, until the app is asked to choose', async () => {
    const first = await invest();
    const suggested = orders();
    await first.user.click(screen.getByRole('button', { name: 'Choose which stocks to buy' }));
    await first.user.click(tick('VXUS'));
    await first.user.click(tick('QQQ'));
    await first.user.click(screen.getByRole('button', { name: 'Buy these' }));
    const chosen = orders();
    expect(chosen.map((o) => o.split(' ')[0]).sort()).toEqual(['BND', 'GLD', 'VOO']);
    first.unmount();

    const { user } = renderApp('invest', sample());
    expect(orders()).toEqual(chosen);
    const amount = screen.getByLabelText('Amount to invest in ILS');
    await user.clear(amount);
    await user.type(amount, '30000');
    expect(orders()).not.toEqual(chosen);
    expect(orders().map((o) => o.split(' ')[0]).sort()).toEqual(['BND', 'GLD', 'VOO']);
    await user.clear(amount);
    await user.type(amount, '20000');
    await user.click(screen.getByRole('button', { name: 'Let the app choose' }));
    expect(orders()).toEqual(suggested);
  });

  it('is not held to the fewest orders, the number of stocks or the minimum order', async () => {
    const data = sample();
    data.settings = { ...data.settings, buyStrategy: 'fewest', maxTickersPerPurchase: 1, minOrderUsd: 2000 };
    const { user } = await invest(data);
    expect(orders()).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Choose which stocks to buy' }));
    await user.click(screen.getByRole('button', { name: 'Tick all' }));
    await user.click(screen.getByRole('button', { name: 'Buy these' }));
    expect(orders()).toHaveLength(5);
  });

  it('says which chosen stock gets nothing, and what changes in orders already placed', async () => {
    const data = sample();
    // Kids hold far too much VOO, so BND takes all the money.
    data.categories = data.categories.filter((c) => c.name === 'Kids').map((c) => ({ ...c, holdings: { VOO: 100, BND: 0 }, cashIls: 0 }));
    data.settings = { ...data.settings, wholeShares: false };
    const { user } = await invest(data, '1000');
    expect(orders().map((o) => o.split(' ')[0])).toEqual(['BND']);
    await user.click(screen.getByRole('button', { name: 'Placed BND' }));
    await user.click(screen.getByRole('button', { name: 'Choose which stocks to buy' }));
    const dialog = screen.getByRole('dialog');
    expect(tick('VOO')).not.toBeChecked();
    await user.click(tick('VOO'));
    // BND took all the money, and that is spent: also without its tick nothing is left for VOO.
    await user.click(tick('BND'));
    expect(dialog).toHaveTextContent('VOO gets nothing with the money that is left.');
    expect(dialog).toHaveTextContent(/You already placed [\d.]+ BND\. That stays, ticked here or not/);
    await user.click(within(dialog).getByRole('button', { name: 'Use these' }));
    expect(orders().map((o) => o.split(' ')[0])).toEqual(['BND']);
    // It wasn't placed after all. Alone, VOO takes all the money although it is above its target.
    await user.click(screen.getByRole('button', { name: 'Placed BND' }));
    expect(orders().map((o) => o.split(' ')[0])).toEqual(['VOO']);
  });

  it('can still skip one of the chosen stocks', async () => {
    const { user } = await invest();
    await user.click(screen.getByRole('button', { name: 'Choose which stocks to buy' }));
    await user.click(tick('GLD'));
    await user.click(screen.getByRole('button', { name: 'Buy these' }));
    const chosen = orders();
    expect(chosen.map((o) => o.split(' ')[0]).sort()).toEqual(['BND', 'QQQ', 'VOO', 'VXUS']);
    await user.click(screen.getByRole('button', { name: 'Skip VXUS…' }));
    await user.click(screen.getByRole('button', { name: 'Skip VXUS' }));
    expect(orders().map((o) => o.split(' ')[0]).sort()).toEqual(['BND', 'QQQ', 'VOO']);
    await user.click(screen.getByRole('button', { name: 'Put it back: VXUS' }));
    expect(orders()).toEqual(chosen);
  });
});
