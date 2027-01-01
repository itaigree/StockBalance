import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppData } from '../types';
import { purchasesKey } from '../lib/investDraft';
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
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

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
    expect(screen.getByText('Kids overspent before by more than it gets now: ₪500.00 is still missing.')).toBeInTheDocument();
  });

  it('keeps the orders when another copy changes prices while they may be being placed', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(amount(), '10000');
    const before = orders();
    const other = savedData();
    other.prices.VOO.priceUsd = 400;
    saveFromOtherCopy(other);
    expect(orders()).toEqual(before);
    await user.click(screen.getByRole('button', { name: 'Use the newer prices' }));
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

/** What happened when the whole change was reviewed: each of these went wrong once. */
describe('a round that is not straightforward', () => {
  const start = async (text = '10000', data = sample()) => {
    const r = renderApp('invest', data);
    await r.user.type(amount(), text);
    return r;
  };
  const placed = (t: string) => screen.getByRole('button', { name: `Placed ${t}` });
  const record = async (user: User) => {
    await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
    return screen.getByRole('dialog', { name: 'Record the purchase' });
  };
  const press = (user: User, name: string | RegExp) => user.click(screen.getByRole('button', { name }));
  /** The rate the next refresh brings (the prices are typed by hand). */
  const rateIs = (rate: number | null) =>
    vi.stubGlobal('fetch', async () => {
      if (rate === null) throw new TypeError('offline');
      return new Response(JSON.stringify({ rates: { ILS: rate } }), { headers: { 'Content-Type': 'application/json' } });
    });

  it('records what is ticked after an undo, with the prices typed before', async () => {
    for (const [first, then] of [[['BND', 'VOO'], 'VOO'], [['BND'], 'VOO']] as const) {
      const { user, unmount } = await start();
      for (const t of first) await user.click(placed(t));
      const dialog = await record(user);
      await retype(user, within(dialog).getByLabelText('Price paid for BND'), '71.5');
      await user.click(within(dialog).getByRole('button', { name: 'Record purchase' }));
      await user.click(await screen.findByRole('button', { name: 'Undo' }));
      await user.click(placed(then)); // the tick is corrected: off, or on
      const again = await record(user);
      if (first.length === 2) expect(within(again).getByText(/VOO isn't ticked as placed/)).toBeInTheDocument();
      expect(within(again).getByLabelText('Price paid for BND')).toHaveValue('71.50');
      await user.click(within(again).getByRole('button', { name: 'Record purchase' }));
      await waitFor(() => expect(savedData().transactions).toHaveLength(1));
      const bought = savedData().transactions[0].orders.filter((o) => o.shares > 0).map((o) => o.ticker);
      expect(bought.sort()).toEqual(first.length === 2 ? ['BND'] : ['BND', 'VOO']);
      unmount();
      window.localStorage.clear();
    }
  });

  it('keeps the orders an undo brought back, also after leaving the page with other prices', async () => {
    const first = await start();
    const before = orders();
    await first.user.click(placed('BND'));
    const dialog = await record(first.user);
    await first.user.type(within(dialog).getByLabelText('Note (optional)'), 'x');
    await first.user.click(within(dialog).getByRole('button', { name: 'Record purchase' }));
    await press(first.user, 'Undo');
    await waitFor(() => expect(savedData().transactions).toHaveLength(0));
    first.unmount();
    const later = savedData();
    later.prices.BND.priceUsd = 60;
    renderApp('invest', later);
    expect(orders()).toEqual(before);
    expect(placed('BND')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText(/You already placed/)).not.toBeInTheDocument();
  });

  it('follows the rate corrected after an undo, and keeps one typed in the dialog', async () => {
    const { user } = await start();
    let dialog = await record(user);
    await user.type(within(dialog).getByLabelText('Note (optional)'), 'x');
    await user.click(within(dialog).getByRole('button', { name: 'Record purchase' }));
    await press(user, 'Undo');
    await press(user, 'Change');
    await retype(user, screen.getByLabelText('USD/ILS rate'), '3.69');
    await press(user, 'Save');
    dialog = await record(user);
    expect(within(dialog).getByLabelText('USD/ILS rate you got')).toHaveValue('3.69');
  });

  it('says what an undo brought back', async () => {
    const { user } = await start();
    await user.click(within(await record(user)).getByRole('button', { name: 'Record purchase' }));
    await press(user, 'Undo');
    expect(screen.getByText('The purchase was undone. Here are its orders again.')).toBeInTheDocument();
    await press(user, 'Start over');
    await user.click(screen.getByLabelText('Use the cash (or debt) from before'));
    await user.type(amount(), '30');
    await press(user, 'Keep the money as cash for next time');
    await press(user, 'Undo');
    expect(screen.getByText('The money is no longer kept as cash. Here is the round again.')).toBeInTheDocument();
  });

  it('keeps ticks and amounts after text that cannot be read gave way to "the rest"', async () => {
    const first = await start();
    await retype(first.user, screen.getByLabelText('New money for Pension'), '5,5');
    await press(first.user, 'Give the rest to Pension');
    await retype(first.user, screen.getByLabelText('New money for Investments'), '3000');
    await first.user.click(placed('BND'));
    first.unmount();
    renderApp('invest', sample());
    expect(screen.getByLabelText('New money for Investments')).toHaveValue('3,000');
    expect(screen.getByRole('button', { name: 'Pension gets the rest' })).toBeInTheDocument();
    expect(placed('BND')).toHaveAttribute('aria-pressed', 'true');
  });

  it('keeps a tick made while a number cannot be read', async () => {
    const first = await start();
    await first.user.click(placed('BND'));
    await retype(first.user, screen.getByLabelText('New money for Pension'), '5,5');
    first.unmount();
    renderApp('invest', sample());
    expect(placed('BND')).toHaveAttribute('aria-pressed', 'true');
  });

  it('lists what was placed when the amount buys nothing, and records it', async () => {
    const { user } = await start();
    await user.click(placed('VOO'));
    await user.click(screen.getByLabelText('Use the cash (or debt) from before'));
    await retype(user, amount(), '150');
    expect(screen.getByText(/You already placed 2 VOO, and this plan doesn't buy it\./)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Keep the money as cash/ })).not.toBeInTheDocument();
    const dialog = await record(user);
    expect(within(dialog).getByLabelText('Added stock 1')).toHaveValue('VOO');
    expect(within(dialog).getByLabelText('Shares of added stock 1')).toHaveValue('2');
    // Several categories have it: the person says which.
    expect(within(dialog).getByRole('button', { name: 'Record purchase' })).toBeDisabled();
    await user.selectOptions(within(dialog).getByLabelText('Category for added stock 1'), 'Pension');
    await user.click(within(dialog).getByRole('button', { name: 'Record purchase' }));
    await waitFor(() => expect(savedData().transactions).toHaveLength(1));
    expect(savedData().transactions[0].orders).toMatchObject([{ ticker: 'VOO', shares: 2 }]);
  });

  it('fills in only what was ticked, also when that stock left the plan', async () => {
    const { user } = await start('30000');
    await user.click(placed('BND'));
    await press(user, 'Skip BND…');
    await press(user, 'Skip BND anyway');
    const dialog = await record(user);
    for (const f of within(dialog).getAllByLabelText(/^Shares of [A-Z]+ bought$/)) expect(f).toHaveValue('0');
    expect(within(dialog).getByLabelText('Added stock 1')).toHaveValue('BND');
  });

  it('keeps the orders after a change in Settings, a tick and a reload', async () => {
    const first = await start('30000');
    const before = orders();
    await first.user.click(placed('BND'));
    first.unmount();
    const later = sample();
    later.settings = { ...later.settings, buyStrategy: 'fewest', maxTickersPerPurchase: 2 };
    const second = renderApp('invest', later);
    expect(orders()).toEqual(before);
    await second.user.click(placed('VOO'));
    second.unmount();
    renderApp('invest', later);
    expect(orders()).toEqual(before);
    expect(screen.getByText(/with the options from then\./)).toBeInTheDocument();
  });

  it('does not change ticked orders with a later refresh, after one that brought nothing new', async () => {
    const { user } = await start('30000', aged(2, (d) => (d.settings.priceProvider = 'manual')));
    const before = orders();
    await user.click(within(screen.getByRole('region', { name: 'Orders to place' })).getByRole('button', { name: 'Update prices' }));
    await press(user, 'Use these prices');
    for (const t of ['BND', 'VOO']) await user.click(placed(t));
    rateIs(3.15);
    await press(user, 'Refresh rate');
    expect(await screen.findByText(/^The exchange rate changed after these orders were worked out\./)).toBeInTheDocument();
    expect(orders()).toEqual(before);
    await press(user, 'Use the new rate');
    expect(orders()).not.toEqual(before);
  });

  it('works the orders out again when a price typed here is undone', async () => {
    const { user } = await start('10000', aged(0, (d) => (d.settings.priceProvider = 'manual')));
    const before = orders();
    await press(user, 'Update prices');
    await retype(user, screen.getByLabelText('Price of BND in USD'), '7.3');
    await press(user, 'Use these prices');
    expect(orders()).not.toEqual(before);
    await press(user, 'Undo');
    expect(orders()).toEqual(before);
    expect(screen.queryByText(/changed after these orders/)).not.toBeInTheDocument();
    await press(user, 'Redo');
    expect(orders()).not.toEqual(before);
  });

  it('works kept orders out again with "Use these prices", also when no number was changed there', async () => {
    const first = await start('10000', aged(0, (d) => (d.settings.priceProvider = 'manual')));
    const before = orders();
    first.unmount();
    const { user } = renderApp('invest', aged(0, (d) => {
      d.settings.priceProvider = 'manual';
      d.prices.BND.priceUsd = 100;
    }));
    expect(orders()).toEqual(before);
    await press(user, 'Update prices');
    await press(user, 'Use these prices');
    expect(orders()).not.toEqual(before);
  });

  it('starts a new round from the last change, and with the cash from before', async () => {
    const day = 86_400_000;
    vi.useFakeTimers({ now: Date.now() - 2 * day, toFake: ['Date'] });
    const first = await start();
    await first.user.click(screen.getByLabelText('Use the cash (or debt) from before'));
    first.unmount();
    vi.setSystemTime(Date.now() + 2 * day);
    const { user } = renderApp('invest', sample());
    // Going on with it today: what is set today stays when the amount changes.
    await press(user, 'Skip VOO…');
    await press(user, 'Skip VOO');
    await retype(user, amount(), '12000');
    expect(screen.getByRole('button', { name: 'Buy again: VOO' })).toBeInTheDocument();
    expect(screen.getByLabelText('Use the cash (or debt) from before')).not.toBeChecked();
    // The page stays open until another day.
    act(() => void vi.setSystemTime(Date.now() + 3 * day));
    await retype(user, amount(), '9000');
    expect(screen.queryByRole('button', { name: 'Buy again: VOO' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Use the cash (or debt) from before')).toBeChecked();
    expect(screen.getByText(/^A new round: what you changed on/)).toBeInTheDocument();
  });

  it('says why nothing is bought', async () => {
    const debt = sample();
    debt.categories[1].cashIls = -1700;
    debt.categories[0].cashIls = 0;
    const a = await start('800', debt);
    expect(screen.getByText(/All of this money covers what was overspent before/)).toBeInTheDocument();
    expect(screen.getByText(/₪900\.00 is still missing\./)).toBeInTheDocument();
    expect(screen.queryByText(/next time/)).not.toBeInTheDocument();
    await press(a.user, 'Record the money without buying');
    await waitFor(() => expect(savedData().categories[1].cashIls).toBe(-900));
    a.unmount();
    window.localStorage.clear();

    const big = sample();
    big.settings = { ...big.settings, wholeShares: false, minOrderUsd: 500 };
    const b = await start('1200', big);
    expect(screen.queryByText(/enough for a share/)).not.toBeInTheDocument();
    expect(screen.getByText(/Nothing is bought with these amounts this time\./)).toBeInTheDocument();
    b.unmount();
    window.localStorage.clear();

    const c = await start('5000');
    await press(c.user, 'Choose which stocks to buy');
    await press(c.user, 'Untick all');
    await c.user.click(screen.getByRole('checkbox', { name: /^QQQ/ }));
    await press(c.user, 'Use these');
    expect(screen.getByText(/The stocks you chose can't be bought this time/)).toBeInTheDocument();
  });

  it('counts what was placed and is not in the orders any more', async () => {
    for (const how of ['skip', 'less'] as const) {
      const { user, unmount } = await start();
      await user.click(placed('BND'));
      if (how === 'skip') {
        await press(user, 'Skip BND…');
        expect(screen.getByText(/that money would be planned again/)).toBeInTheDocument();
        await press(user, 'Skip BND anyway');
      } else await retype(user, amount(), '6000');
      const section = screen.getByText('Placed, and not in these orders').closest('.receipt-grand')! as HTMLElement;
      const over = Number(within(section).getByText('More than you have').nextElementSibling!.textContent!.replace(/[₪,]/g, ''));
      expect(screen.getByText(/which these orders don't count\./)).toHaveTextContent(/costs? ₪[\d,.]+ more than you have/);
      // Buying all of it anyway leaves exactly that much too little in the books.
      const dialog = await record(user);
      for (const f of within(dialog).queryAllByLabelText(/^Shares of [A-Z]+ bought$/)) {
        const row = f.closest('tr')!;
        if ((f as HTMLInputElement).value === '0') await retype(user, f, within(row).getAllByRole('cell')[1].textContent!);
      }
      if (how === 'skip') await user.selectOptions(within(dialog).getByLabelText('Category for added stock 1'), 'Pension');
      await user.click(within(dialog).getByRole('button', { name: 'Record purchase' }));
      await waitFor(() => expect(savedData().transactions).toHaveLength(1));
      const left = savedData().categories.reduce((sum, c) => sum + c.cashIls, 0);
      expect(left).toBeCloseTo(-over, 1);
      unmount();
      window.localStorage.clear();
    }
  });

  it('keeps the orders an undo brought back when a refresh that was on its way ends', async () => {
    const { user } = await start('30000', aged(0, (d) => (d.settings.priceProvider = 'manual')));
    const before = orders();
    let answer = (_: Response) => {};
    vi.stubGlobal('fetch', () => new Promise<Response>((resolve) => (answer = resolve)));
    await press(user, 'Refresh rate');
    await user.click(within(await record(user)).getByRole('button', { name: 'Record purchase' }));
    await press(user, 'Undo');
    await act(async () => answer(new Response(JSON.stringify({ rates: { ILS: 3.1 } }), { headers: { 'Content-Type': 'application/json' } })));
    await screen.findByRole('button', { name: 'Use the new rate' });
    expect(orders()).toEqual(before);
  });

  it('brings the round back each time its purchase is taken away here', async () => {
    const { user } = await start();
    await user.click(placed('BND'));
    await user.click(within(await record(user)).getByRole('button', { name: 'Record purchase' }));
    await press(user, 'Undo');
    await press(user, 'Undo'); // the notice's: the purchase is back
    expect(amount()).toHaveValue('');
    await waitFor(() => expect(savedData().transactions).toHaveLength(1));
    await press(user, 'Redo');
    expect(amount()).toHaveValue('10,000');
    expect(placed('BND')).toHaveAttribute('aria-pressed', 'true');
  });

  it('leaves alone what another tab saved for the next round', async () => {
    const { user } = await start();
    await user.click(placed('BND'));
    const typedKey = 'stockbalance:invest-typed';
    const data = savedData() ?? sample();
    const tx = { id: 'tx-other', date: '2026-10-24T10:00:00.000Z', orders: [], allocations: [], cash: [], usdIls: 3.7, fxFeePercent: 0 };
    const other = { ...data, transactions: [tx] } as unknown as AppData;
    const theirs = JSON.stringify({ ...JSON.parse(window.localStorage.getItem(typedKey)!), placed: ['VOO@3'], purchasesKey: purchasesKey(other.transactions) });
    window.localStorage.setItem(typedKey, theirs);
    saveFromOtherCopy(other);
    expect(amount()).toHaveValue('');
    expect(window.localStorage.getItem(typedKey)).toBe(theirs);
    // And what is typed here after that is saved again.
    await user.type(amount(), '7000');
    expect(JSON.parse(window.localStorage.getItem(typedKey)!).inputs.total).toBe(7000);
  });

  it('does not take a price that comes back by itself for an undo', async () => {
    const { user } = await start('30000', aged(0, (d) => (d.settings.priceProvider = 'manual')));
    const first = savedData() ?? sample();
    await press(user, 'Update prices');
    await retype(user, screen.getByLabelText('Price of BND in USD'), '90');
    await press(user, 'Use these prices');
    const before = orders();
    await user.click(placed('BND'));
    const back = savedData();
    back.prices.BND = { ...back.prices.BND, priceUsd: first.prices.BND.priceUsd === 90 ? 73 : first.prices.BND.priceUsd };
    saveFromOtherCopy(back);
    expect(orders()).toEqual(before);
    expect(screen.getByText(/^Prices changed after these orders were worked out/)).toBeInTheDocument();
  });

  it('opens the record dialog from the Portfolio page also after the cash was corrected, and says what was placed without an amount', async () => {
    const first = await start();
    await first.user.click(placed('BND'));
    first.unmount();
    const changed = sample();
    changed.categories[1].cashIls = 300;
    const second = renderApp('portfolio', changed);
    await second.user.click(screen.getByRole('button', { name: 'record the purchase' }));
    const dialog = await screen.findByRole('dialog', { name: 'Record the purchase' });
    await second.user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await second.user.clear(amount());
    expect(screen.getByText(/^You already placed \d+ BND\. Enter the amount you invest/)).toBeInTheDocument();
  });

  it('keeps the shares typed for a stock whose own tick did not change', async () => {
    const { user } = await start();
    await user.click(placed('BND'));
    const dialog = await record(user);
    await retype(user, within(dialog).getByLabelText('Shares of BND bought'), '17');
    await user.click(within(dialog).getByRole('button', { name: 'Record purchase' }));
    await press(user, 'Undo');
    await user.click(placed('VOO'));
    const again = await record(user);
    expect(within(again).getByLabelText('Shares of BND bought')).toHaveValue('17');
    expect(within(again).getByLabelText('Shares of VOO bought')).toHaveValue('2');
  });

  it('keeps the price and category typed for a stock that left the plan', async () => {
    const { user } = await start('30000');
    await user.click(placed('BND'));
    await press(user, 'Skip BND…');
    await press(user, 'Skip BND anyway');
    const dialog = await record(user);
    await user.selectOptions(within(dialog).getByLabelText('Category for added stock 1'), 'Kids');
    await user.type(within(dialog).getByLabelText('Price of added stock 1'), '71.25');
    await user.click(within(dialog).getByRole('button', { name: 'Record purchase' }));
    await press(user, 'Undo');
    await user.click(placed('VOO'));
    const again = await record(user);
    expect(within(again).getByLabelText('Price of added stock 1')).toHaveValue('71.25');
    expect(within(again).getByLabelText('Category for added stock 1')).toHaveDisplayValue('Kids');
  });

  it('keeps an added price that cannot be read, also after a reload', async () => {
    const first = await start();
    const dialog = await record(first.user);
    await first.user.click(within(dialog).getByLabelText('I bought something different'));
    await press(first.user, '+ Add a stock I bought instead');
    await first.user.type(within(dialog).getByLabelText('Added stock 1'), 'AAPL');
    await first.user.type(within(dialog).getByLabelText('Shares of added stock 1'), '10');
    await first.user.type(within(dialog).getByLabelText('Price of added stock 1'), '199,5');
    await first.user.click(within(dialog).getByLabelText('I bought the recommended shares'));
    await first.user.click(within(dialog).getByLabelText('I bought something different'));
    expect(within(dialog).getByLabelText('Price of added stock 1')).toHaveValue('199,5');
    first.unmount();
    renderApp('invest', sample());
    const again = screen.getByRole('dialog', { name: 'Record the purchase' });
    expect(within(again).getByLabelText('Price of added stock 1')).toHaveValue('199,5');
    expect(within(again).getByRole('button', { name: 'Record purchase' })).toBeDisabled();
  });

  it('warns about the orders only for their own old prices, and names another stock with one', async () => {
    const { user } = await start('10000', aged(0, (d) => (d.prices.AAPL.asOf = new Date(Date.now() - 30 * 86_400_000).toISOString())));
    expect(screen.queryByText(/These prices are from/)).not.toBeInTheDocument();
    expect(screen.getByText(/Prices from today/)).toBeInTheDocument();
    expect(screen.getByText(/The price of AAPL is from 30 days ago, so the balance may be a little off\./)).toBeInTheDocument();
    await press(user, 'Type it');
    await press(user, 'Use these prices');
    expect(screen.queryByText(/The price of AAPL/)).not.toBeInTheDocument();
  });

  it('says the money was recorded, not kept, when it only covered what was overspent', async () => {
    const debt = sample();
    debt.categories = [{ ...debt.categories[2], cashIls: -1900, contribution: { kind: 'remainder' } }];
    const { user } = await start('12000', debt);
    await press(user, 'Skip VOO…');
    await press(user, 'Skip VOO');
    await retype(user, amount(), '1200');
    // Buying VOO again wouldn't help.
    expect(screen.getByText(/All of this money covers what was overspent before/)).toBeInTheDocument();
    expect(screen.queryByText(/Buy one again/)).not.toBeInTheDocument();
    await press(user, 'Record the money without buying');
    expect(screen.getByRole('heading', { name: 'The money was recorded. It covers what was overspent before.' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Still missing' })).toBeInTheDocument();
    await press(user, 'Undo');
    expect(screen.getByText('The money is no longer recorded. Here is the round again.')).toBeInTheDocument();
  });
});
