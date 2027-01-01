import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppData } from '../types';
import { renderApp, sample, saveFromOtherCopy, savedData } from '../test-utils';

type User = ReturnType<typeof renderApp>['user'];
const amount = () => screen.getByLabelText('Amount to invest in ILS');
const orders = () =>
  within(screen.getByRole('region', { name: 'Orders to place' }))
    .getAllByRole('row')
    .filter((r) => r.classList.contains('order-row'))
    .map((r) => `${r.querySelector('.order-ticker')!.textContent} ${within(r).getAllByRole('cell')[2].textContent}`);
const line = (ticker: string) => screen.getByRole('button', { name: `Placed ${ticker}` }).closest('tr')!.nextElementSibling as HTMLElement;
const retype = async (user: User, field: HTMLElement, text: string) => {
  await user.clear(field);
  await user.type(field, text);
};
/** The same data with every price this many days old. */
const aged = (days: number, patch: (d: AppData) => void = () => {}): AppData => {
  const data = sample();
  const asOf = new Date(Date.now() - days * 86_400_000).toISOString();
  for (const q of Object.values(data.prices)) q.asOf = asOf;
  patch(data);
  return data;
};
afterEach(() => vi.useRealTimers());

describe('an order that was placed', () => {
  it('is remembered when the amount changes: only the rest is left to buy', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(amount(), '10000');
    const before = Number(orders().find((o) => o.startsWith('BND'))!.split(' ')[1]);
    await user.click(screen.getByRole('button', { name: 'Placed BND' }));
    expect(screen.getByText(/^1 of \d placed$/)).toBeInTheDocument();

    await retype(user, amount(), '14000');
    const now = Number(orders().find((o) => o.startsWith('BND'))!.split(' ')[1]);
    expect(now).toBeGreaterThan(before);
    expect(line('BND')).toHaveTextContent(`You already placed ${before}. Buy ${now - before} more.`);
    // The number to carry to the broker is the rest, never all of it again.
    expect(screen.getByRole('button', { name: new RegExp(`^Copy ${now - before} shares? of BND$`) })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: new RegExp(`^Copy ${now} shares of BND$`) })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Placed BND' }));
    expect(screen.getByRole('button', { name: 'Placed BND' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
    expect(screen.getByLabelText('Shares of BND bought')).toHaveValue(String(now));
  });

  it('says so when the plan now buys less of it, or none', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(amount(), '14000');
    await user.click(screen.getByRole('button', { name: 'Placed BND' }));
    await retype(user, amount(), '10000');
    expect(line('BND')).toHaveTextContent(/You placed \d+, \d+ more than this plan buys\./);
    expect(screen.getByRole('button', { name: 'Placed BND' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Skip BND…' }));
    await user.click(screen.getByRole('button', { name: 'Skip BND anyway' }));
    expect(screen.getByText(/You already placed \d+ BND, and this plan doesn't buy it\./)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Not placed: BND' }));
    expect(screen.queryByText(/You already placed/)).not.toBeInTheDocument();
  });

  it('asks before starting over forgets it', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(amount(), '10000');
    await user.click(screen.getByRole('button', { name: 'Placed BND' }));
    await user.click(screen.getByRole('button', { name: 'Start over' }));
    const ask = screen.getByRole('alert');
    expect(ask).toHaveTextContent('You ticked orders as placed.');
    await user.click(within(ask).getByRole('button', { name: 'Keep this round' }));
    expect(amount()).toHaveValue('10,000');
    await user.click(screen.getByRole('button', { name: 'Start over' }));
    await user.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Start over' }));
    expect(amount()).toHaveValue('');
    expect(screen.queryByRole('region', { name: 'Orders to place' })).not.toBeInTheDocument();
  });
});

describe('how old the prices are', () => {
  it('is said above the orders, in amber once they are more than a day old, with a way to type new ones', async () => {
    const { user } = renderApp('invest', aged(30, (d) => (d.settings.priceProvider = 'manual')));
    await user.type(amount(), '10000');
    const before = orders();
    expect(screen.getByText(/These prices are from 30 days ago, so the number of shares may be off\./)).toBeInTheDocument();
    await user.click(within(screen.getByRole('region', { name: 'Orders to place' })).getByRole('button', { name: 'Update prices' }));
    const dialog = screen.getByRole('dialog', { name: 'Update prices' });
    await retype(user, within(dialog).getByLabelText('Price of BND in USD'), '40');
    await user.click(within(dialog).getByRole('button', { name: 'Use these prices' }));
    // The orders follow at once, and every price was looked at: none is old now.
    expect(orders()).not.toEqual(before);
    expect(screen.queryByText(/Prices changed after/)).not.toBeInTheDocument();
    expect(screen.queryByText(/These prices are from/)).not.toBeInTheDocument();
    expect(screen.getByText(/Prices from today, \d\d:\d\d\.$/)).toBeInTheDocument();
    await waitFor(() => expect(savedData().prices.BND).toMatchObject({ priceUsd: 40, source: 'manual' }));
  });

  it('is not a warning for prices of today', async () => {
    const { user } = renderApp('invest', aged(0));
    await user.type(amount(), '10000');
    expect(screen.getByText(/Prices from today/)).toBeInTheDocument();
  });
});

describe('money that no category gets', () => {
  it('stops the orders, and one press gives it to a category', async () => {
    const data = sample();
    data.categories[2].contribution = { kind: 'none' };
    const { user } = renderApp('invest', data);
    await user.type(amount(), '12000');
    expect(screen.getByRole('alert')).toHaveTextContent("₪3,300.00 of the ₪12,000.00 isn't in any category yet. Give it to:");
    expect(screen.queryByRole('region', { name: 'Orders to place' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Give ₪3,300.00 to Investments' }));
    expect(screen.getByLabelText('New money for Investments')).toHaveValue('3,300');
    expect(screen.getByLabelText('New money for Pension')).toHaveValue('7,700');
    expect(screen.getByRole('region', { name: 'Orders to place' })).toBeInTheDocument();
  });

  it('takes what is too much off a category that has it', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(amount(), '10000');
    for (const [name, n] of [['Pension', '8000'], ['Kids', '1000'], ['Investments', '3000']]) await retype(user, screen.getByLabelText(`New money for ${name}`), n);
    expect(screen.getByRole('alert')).toHaveTextContent('₪2,000.00 more than the ₪10,000.00 you entered. Take it off:');
    expect(screen.queryByRole('button', { name: /off Kids$/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Take ₪2,000.00 off Investments' }));
    expect(screen.getByLabelText('New money for Investments')).toHaveValue('1,000');
    expect(screen.getByLabelText('New money for Pension')).toHaveValue('8,000');
  });
});

describe('what was typed', () => {
  it('is still there after leaving while a price is missing', async () => {
    const data = sample();
    delete data.prices.VXUS;
    const first = renderApp('invest', data);
    await first.user.type(amount(), '10000');
    await retype(first.user, screen.getByLabelText('New money for Pension'), '5000');
    expect(screen.getByRole('alert')).toHaveTextContent('Some prices are missing.');
    first.unmount();
    renderApp('invest', data);
    expect(amount()).toHaveValue('10,000');
    expect(screen.getByLabelText('New money for Pension')).toHaveValue('5,000');
  });

  it('comes back unfinished as it was, not as the last amounts that added up', async () => {
    const first = renderApp('invest', sample());
    await first.user.type(amount(), '10000');
    await retype(first.user, screen.getByLabelText('New money for Investments'), '2000');
    await retype(first.user, screen.getByLabelText('New money for Pension'), '5000');
    first.unmount();
    renderApp('invest', sample());
    expect(screen.getByLabelText('New money for Investments')).toHaveValue('2,000');
    expect(screen.getByRole('alert')).toHaveTextContent("isn't in any category yet");
  });

  it('starts a new round when a new amount is typed on another day, unless orders were ticked', async () => {
    const yesterday = new Date(Date.now() - 2 * 86_400_000);
    for (const ticked of [false, true]) {
      vi.useFakeTimers({ now: yesterday, toFake: ['Date'] });
      const first = renderApp('invest', sample());
      await first.user.type(amount(), '10000');
      await retype(first.user, screen.getByLabelText('New money for Pension'), '5000');
      if (ticked) await first.user.click(screen.getByRole('button', { name: 'Placed VOO' }));
      first.unmount();
      vi.useRealTimers();
      const { user, unmount } = renderApp('invest', sample());
      expect(screen.getByText(/^These orders are from/)).toBeInTheDocument();
      await retype(user, amount(), '8000');
      if (ticked) expect(screen.getByLabelText('New money for Pension')).toHaveValue('5,000');
      else {
        expect(screen.getByLabelText('New money for Pension')).toHaveValue('4,900');
        expect(screen.getByText(/^A new round: what you changed on/)).toBeInTheDocument();
      }
      unmount();
      window.localStorage.clear();
    }
  });

  it('shows no banner when the orders brought back are the ones of now', async () => {
    const first = renderApp('invest', sample());
    await first.user.type(amount(), '10000');
    const before = orders();
    first.unmount();
    renderApp('invest', sample());
    expect(orders()).toEqual(before);
    expect(screen.queryByText(/These orders are from/)).not.toBeInTheDocument();
  });

  it('does not move the other amounts while one cannot be read', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(amount(), '10000');
    await retype(user, screen.getByLabelText('New money for Pension'), '12,5');
    expect(screen.getByLabelText('New money for Kids')).toHaveValue('1,000');
    expect(within(screen.getByRole('region', { name: 'Money in' })).getByText('—')).toBeInTheDocument();
  });
});

describe('before and after a round', () => {
  it('offers the last amount again, and only the cash from before', async () => {
    const { user } = renderApp('invest', sample());
    expect(screen.queryByText('To invest')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Invest only the ₪250.00 from before' }));
    expect(amount()).toHaveValue('0');
    await retype(user, amount(), '10000');
    await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
    await user.click(screen.getByRole('button', { name: 'Record purchase' }));
    await user.click(await screen.findByRole('button', { name: 'Same as last time: ₪10,000' }));
    expect(amount()).toHaveValue('10,000');
  });

  it('says what a category still misses when it overspent more than it gets', async () => {
    const data = sample();
    data.categories[1].cashIls = -1500;
    const { user } = renderApp('invest', data);
    await user.type(amount(), '10000');
    expect(screen.getByText('Kids overspent before by more than it gets now: -₪500.00 is still missing.')).toBeInTheDocument();
  });

  it('keeps the orders when another copy changes prices while they may be being placed', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(amount(), '10000');
    const before = orders();
    const other = savedData();
    other.prices.VOO.priceUsd = 400;
    saveFromOtherCopy(other);
    expect(orders()).toEqual(before);
    await user.click(screen.getByRole('button', { name: "Use today's prices" }));
    expect(orders()).not.toEqual(before);
  });
});

describe('recording the purchase', () => {
  const openRecord = async (user: User) => {
    await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
    return screen.getByRole('dialog', { name: 'Record the purchase' });
  };

  it('takes the rate the broker gave also for the recommended shares', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(amount(), '10000');
    const dialog = await openRecord(user);
    await retype(user, within(dialog).getByLabelText('USD/ILS rate you got'), '3.6');
    await user.click(within(dialog).getByRole('button', { name: 'Record purchase' }));
    await waitFor(() => expect(savedData().transactions).toHaveLength(1));
    expect(savedData().transactions[0].usdIls).toBe(3.6);
  });

  it('opens again after a reload with what was typed, and not once it was discarded', async () => {
    const first = renderApp('invest', sample());
    await first.user.type(amount(), '10000');
    await retype(first.user, within(await openRecord(first.user)).getByLabelText('Price paid for BND'), '73.33');
    first.unmount();

    const second = renderApp('invest', sample());
    const dialog = screen.getByRole('dialog', { name: 'Record the purchase' });
    expect(within(dialog).getByLabelText('Price paid for BND')).toHaveValue('73.33');
    await second.user.click(within(dialog).getByRole('button', { name: 'Close' }));
    await second.user.click(within(dialog).getByRole('button', { name: 'Discard' }));
    second.unmount();
    const { user } = renderApp('invest', sample());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(await openRecord(user)).getByLabelText('Price paid for BND')).toHaveValue('73.00');
  });

  it('has the prices typed before ready again after an undo', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(amount(), '10000');
    const dialog = await openRecord(user);
    await retype(user, within(dialog).getByLabelText('Price paid for BND'), '7.33');
    await user.click(within(dialog).getByRole('button', { name: 'Record purchase' }));
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(await openRecord(user)).getByLabelText('Price paid for BND')).toHaveValue('7.33');
  });

  it('is asked for on the Portfolio page while orders are ticked and not recorded', async () => {
    const first = renderApp('invest', sample());
    await first.user.type(amount(), '10000');
    await first.user.click(screen.getByRole('button', { name: 'Placed BND' }));
    first.unmount();
    const { user } = renderApp('portfolio', sample());
    await user.click(screen.getByRole('button', { name: 'record the purchase' }));
    const dialog = await screen.findByRole('dialog', { name: 'Record the purchase' });
    await user.click(within(dialog).getByRole('button', { name: 'Record purchase' }));
    await waitFor(() => expect(savedData().transactions).toHaveLength(1));
    window.location.hash = '#/portfolio';
    expect(await screen.findByRole('heading', { level: 1, name: 'Portfolio' })).toBeInTheDocument();
    expect(screen.queryByText(/You ticked/)).not.toBeInTheDocument();
  });
});
