import { act, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AppData, Transaction } from '../types';
import { fmtDate } from '../lib/format';
import { clearFrom } from '../lib/washSale';
import { renderApp, sample, savedData } from '../test-utils';

const daysAgo = (n: number) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - n, 12).toISOString();
};
const fieldDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const order = (ticker: string, date: string, kind?: 'sale'): Transaction => ({
  id: `${kind ?? 'purchase'}-${ticker}-${date}`,
  ...(kind ? { kind } : {}),
  date,
  usdIls: 3.7,
  fxFeePercent: 0,
  orders: [{ ticker, shares: 2, priceUsd: 500 }],
  allocations: [{ categoryId: 'sample-pension', ticker, shares: 2, costUsd: 1000, priceUsd: 500 }],
  cash: [],
});
const withHistory = (...transactions: Transaction[]): AppData => ({ ...sample(), transactions });
const ordered = (t: string) => screen.queryByRole('button', { name: new RegExp(`^Copy \\S+ shares of ${t}$`) });
const invest = async (data: AppData) => {
  const app = renderApp('invest', data);
  await app.user.type(screen.getByLabelText('Amount to invest in ILS'), '20000');
  return app;
};

describe('wash sales', () => {
  it('leaves a stock just sold out of the next purchase, until the user buys it anyway', async () => {
    const { user, unmount } = renderApp('portfolio', sample());
    await user.click(screen.getByRole('button', { name: 'I sold shares' }));
    await user.selectOptions(screen.getByLabelText('Stock'), 'VOO');
    await user.type(screen.getByLabelText('Shares of VOO sold from Pension'), '1');
    const until = fmtDate(clearFrom(daysAgo(0)));
    expect(screen.getByRole('dialog')).toHaveTextContent(`Invest leaves VOO out until ${until}`);
    await user.click(screen.getByRole('button', { name: 'Record sale' }));
    await waitFor(() => expect(savedData().transactions).toHaveLength(1));

    act(() => {
      window.location.hash = '#/invest';
    });
    await user.type(await screen.findByLabelText('Amount to invest in ILS'), '20000');
    expect(ordered('VOO')).toBeNull();
    expect(ordered('BND')).not.toBeNull();
    const row = screen.getByRole('button', { name: 'Buy anyway: VOO' }).closest('tr')!;
    expect(row).toHaveTextContent(
      `Left out: sold on ${fmtDate(daysAgo(0))}. If that was at a loss, US tax won't count the loss when it is bought before ${until} (a "wash sale").`,
    );
    await user.click(within(row).getByRole('button'));
    expect(ordered('VOO')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Buy anyway: VOO' })).not.toBeInTheDocument();
    expect(screen.getByText('Possible wash sale.').parentElement).toHaveTextContent(`To avoid it, buy VOO from ${until}.`);

    // The answer is kept with the plan.
    const data = savedData();
    unmount();
    renderApp('invest', data);
    expect(ordered('VOO')).not.toBeNull();
  });

  it('buys a stock again on the 31st day after the sale', async () => {
    const first = await invest(withHistory(order('VOO', daysAgo(30), 'sale')));
    expect(ordered('VOO')).toBeNull();
    first.unmount();
    window.localStorage.clear();
    await invest(withHistory(order('VOO', daysAgo(31), 'sale')));
    expect(ordered('VOO')).not.toBeNull();
    expect(screen.queryByText('Possible wash sale.')).not.toBeInTheDocument();
  });

  it('says it when choosing stocks, and lets the user choose one that was sold', async () => {
    const { user } = await invest(withHistory(order('VOO', daysAgo(5), 'sale')));
    await user.click(screen.getByRole('button', { name: 'Choose which stocks to buy' }));
    const box = screen.getByRole('checkbox', { name: /^VOO/ });
    expect(box).not.toBeChecked();
    expect(box.closest('label')).toHaveTextContent(`Sold on ${fmtDate(daysAgo(5))}: possible wash sale if bought before ${fmtDate(clearFrom(daysAgo(5)))}`);
    await user.click(box);
    await user.click(screen.getByRole('button', { name: 'Buy these' }));
    expect(ordered('VOO')).not.toBeNull();
    expect(screen.getByText('Possible wash sale.')).toBeInTheDocument();
  });

  it('warns about a purchase that was made too close to the sale, by its date', async () => {
    const sale = daysAgo(5);
    const { user } = await invest(withHistory(order('AAPL', sale, 'sale')));
    await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).not.toHaveTextContent('wash sale');
    await user.click(within(dialog).getByLabelText('I bought something different'));
    await user.click(within(dialog).getByRole('button', { name: '+ Add a stock I bought instead' }));
    await user.type(within(dialog).getByLabelText('Added stock 1'), 'aapl');
    await user.type(within(dialog).getByLabelText('Shares of added stock 1'), '1');
    expect(dialog).toHaveTextContent(`AAPL was sold on ${fmtDate(sale)}, within 30 days of this purchase.`);
    const date = within(dialog).getByLabelText('Date');
    await user.clear(date);
    await user.type(date, fieldDate(daysAgo(36)));
    expect(dialog).not.toHaveTextContent('wash sale');
  });

  it('warns about selling a stock bought in the last 30 days, and not about older purchases', async () => {
    const { user } = renderApp('portfolio', withHistory(order('VOO', daysAgo(40)), order('VOO', daysAgo(10)), order('BND', daysAgo(31))));
    await user.click(screen.getByRole('button', { name: 'I sold shares' }));
    const dialog = screen.getByRole('dialog');
    await user.selectOptions(within(dialog).getByLabelText('Stock'), 'BND');
    expect(dialog).not.toHaveTextContent('Possible wash sale');
    await user.selectOptions(within(dialog).getByLabelText('Stock'), 'VOO');
    expect(dialog).toHaveTextContent(`VOO was bought on ${fmtDate(daysAgo(10))}, within 30 days of this sale.`);
    expect(dialog).not.toHaveTextContent(fmtDate(daysAgo(40)));
    expect(dialog).toHaveTextContent(`wait until ${fmtDate(clearFrom(daysAgo(10)))}`);
    // It is the user's decision: the sale can be recorded.
    await user.type(within(dialog).getByLabelText('Shares of VOO sold from Pension'), '1');
    expect(within(dialog).getByRole('button', { name: 'Record sale' })).toBeEnabled();
  });

  it('keeps the money as cash when the only stock a category wants was just sold', async () => {
    const data = withHistory(order('VOO', daysAgo(1), 'sale'));
    data.categories = [{ ...data.categories[0], targets: [{ ticker: 'VOO', percent: 100 }], contribution: { kind: 'remainder' } }];
    await invest(data);
    expect(ordered('VOO')).toBeNull();
    expect(screen.getByRole('button', { name: 'Buy anyway: VOO' }).closest('tr')).toHaveTextContent(/Left out: sold on/);
    expect(screen.getByRole('button', { name: 'Keep the money as cash for next time' })).toBeInTheDocument();
  });
});
