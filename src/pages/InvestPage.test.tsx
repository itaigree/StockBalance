import { act, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { applyTransaction, planPurchase, transactionFromSale } from '../engine';
import { priceMap } from '../state/AppState';
import { renderApp, sample, saveFromOtherCopy, savedData } from '../test-utils';

const orderRows = () =>
  within(screen.getByRole('region', { name: /^(Orders to place|Nothing to buy)$/ }))
    .getAllByRole('row')
    .filter((r) => r.classList.contains('order-row'))
    .map((r) => {
      const cells = within(r).getAllByRole('cell');
      return `${cells[1].querySelector('.order-ticker')?.textContent} ${cells[2].textContent}`;
    });

/** The "To invest" subtotal under the categories' amounts. */
const toInvest = () =>
  within(screen.getByRole('region', { name: 'Money in' })).getByText('To invest').nextElementSibling?.textContent;

describe('InvestPage', () => {
  it('splits the money and lists one order per stock', async () => {
    const data = sample();
    const { user } = renderApp('invest', data);
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');

    expect(screen.getByLabelText('New money for Pension')).toHaveValue('6,300');
    expect(screen.getByLabelText('New money for Kids')).toHaveValue('1,000');
    expect(screen.getByLabelText('New money for Investments')).toHaveValue('2,700');

    // Same inputs as the page: rules split + Kids' ₪250 carried-over cash.
    const expected = planPurchase({
      categories: data.categories,
      prices: priceMap(data.prices),
      usdIls: 3.7,
      fxFeePercent: 0,
      budgetsIls: { 'sample-pension': 6300, 'sample-kids': 1250, 'sample-investments': 2700 },
      options: { wholeShares: true, minOrderUsd: 0, maxTickers: null },
    });
    expect(expected.orders.length).toBeGreaterThan(0);
    const orders = screen.getByRole('region', { name: 'Orders to place' });
    const rows = within(orders)
      .getAllByRole('row')
      .filter((r) => r.classList.contains('order-row'));
    expect(rows.map((r) => within(r).getAllByRole('cell')[1].querySelector('.order-ticker')?.textContent)).toEqual(
      expected.orders.map((o) => o.ticker),
    );
    rows.forEach((r, i) => expect(within(r).getAllByRole('cell')[2].textContent).toBe(String(expected.orders[i].shares)));
    expect(rows).toHaveLength(expected.orders.length);
  });

  it('lets the user change one category amount and reset to the rules', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    const kids = screen.getByLabelText('New money for Kids');
    await user.clear(kids);
    await user.type(kids, '2000');
    expect(screen.getByText(/^changed from ₪1,000/)).toBeInTheDocument();
    // The other categories share what is left by their rules: 70% of ₪8,000, and whatever is left.
    expect(screen.getByLabelText('New money for Pension')).toHaveValue('5,600');
    expect(screen.getByLabelText('New money for Investments')).toHaveValue('2,400');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Orders to place' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Back to the usual split' }));
    expect(screen.getByLabelText('New money for Kids')).toHaveValue('1,000');
    expect(screen.queryByText(/^changed from/)).not.toBeInTheDocument();
  });

  it('plans nothing while the categories add up to more than the amount, and can make the amount match', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    const kids = screen.getByLabelText('New money for Kids');
    await user.clear(kids);
    await user.type(kids, '12000');
    expect(screen.queryByRole('button', { name: /^Take .* off Pension/ })).not.toBeInTheDocument(); // it has nothing to give
    // Kids alone is ₪12,000 of the ₪10,000: no orders for money that wasn't entered.
    expect(screen.getByRole('alert')).toHaveTextContent('more than the ₪10,000.00 you entered');
    expect(screen.queryByRole('region', { name: 'Orders to place' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'I made a purchase' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Or change the amount to invest to ₪12,000.00' }));
    // Every category keeps its amount; only the total changes.
    expect(screen.getByLabelText('Amount to invest in ILS')).toHaveValue('12,000');
    expect(screen.getByLabelText('New money for Pension')).toHaveValue('0');
    expect(screen.getByLabelText('New money for Kids')).toHaveValue('12,000');
    expect(screen.getByLabelText('New money for Investments')).toHaveValue('0');
    expect(screen.getByRole('region', { name: 'Orders to place' })).toBeInTheDocument();
  });

  it('marks orders as placed without changing the plan, and keeps them marked after a reload', async () => {
    const first = renderApp('invest', sample());
    await first.user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    const before = orderRows();
    const ticker = before[0].split(' ')[0];
    await first.user.click(screen.getByRole('button', { name: `Placed ${ticker}` }));
    expect(screen.getByRole('button', { name: `Placed ${ticker}` })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(`1 of ${before.length} placed`)).toBeInTheDocument();
    expect(orderRows()).toEqual(before);
    first.unmount();
    renderApp('invest', savedData());
    expect(orderRows()).toEqual(before);
    expect(screen.getByRole('button', { name: `Placed ${ticker}` })).toHaveAttribute('aria-pressed', 'true');
  });

  it('keeps the orders shown when prices change, and offers to recalculate', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    const before = orderRows();
    // Prices drop by a fifth (e.g. "Refresh prices", here saved by another tab).
    const changed = savedData();
    changed.prices = Object.fromEntries(
      Object.entries(changed.prices).map(([t, p]) => [t, { ...p, priceUsd: Math.round(p.priceUsd * 80) / 100 }]),
    );
    saveFromOtherCopy(changed);
    expect(orderRows()).toEqual(before);
    expect(screen.getByText(/Prices changed after these orders were worked out/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Use the newer prices' }));
    expect(screen.queryByText(/Prices changed after these orders/)).not.toBeInTheDocument();
    expect(orderRows()).not.toEqual(before);
  });

  it('restores and records the orders that were on screen when prices changed, not recalculated ones', async () => {
    const first = renderApp('invest', sample());
    await first.user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    const before = orderRows();
    const tickers = before.map((r) => r.split(' ')[0]);
    for (const t of tickers) await first.user.click(screen.getByRole('button', { name: `Placed ${t}` }));
    const changed = savedData();
    changed.prices = Object.fromEntries(
      Object.entries(changed.prices).map(([t, p]) => [t, { ...p, priceUsd: Math.round(p.priceUsd * 80) / 100 }]),
    );
    saveFromOtherCopy(changed);
    expect(orderRows()).toEqual(before);
    first.unmount();

    // The phone closed the app, or another page was opened, while the orders were being placed.
    const { user } = renderApp('invest', savedData());
    // All of them are placed: there is nothing to work out again, only to record.
    expect(screen.queryByText(/These orders are from/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Use / })).not.toBeInTheDocument();
    expect(orderRows()).toEqual(before);
    for (const t of tickers) expect(screen.getByRole('button', { name: `Placed ${t}` })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
    await user.click(screen.getByRole('button', { name: 'Record purchase' }));
    await waitFor(() => expect(savedData().transactions).toHaveLength(1));
    expect(savedData().transactions[0].orders.map((o) => `${o.ticker} ${o.shares}`)).toEqual(before);
  });

  it('saves the recalculated plan once the user asks for it after prices changed', async () => {
    const first = renderApp('invest', sample());
    await first.user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    const changed = savedData();
    changed.prices = Object.fromEntries(
      Object.entries(changed.prices).map(([t, p]) => [t, { ...p, priceUsd: Math.round(p.priceUsd * 80) / 100 }]),
    );
    saveFromOtherCopy(changed);
    await first.user.click(screen.getByRole('button', { name: 'Use the newer prices' }));
    const recalculated = orderRows();
    first.unmount();
    renderApp('invest', savedData());
    expect(orderRows()).toEqual(recalculated);
  });

  it('records the price actually paid for the recommended shares', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    const ticker = orderRows()[0].split(' ')[0];
    await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
    const dialog = screen.getByRole('dialog', { name: 'Record the purchase' });
    expect(within(dialog).getByRole('radio', { name: 'I bought the recommended shares' })).toBeChecked();
    const price = within(dialog).getByLabelText(`Price paid for ${ticker}`);
    await user.clear(price);
    // The button says why it can't be pressed.
    expect(within(dialog).getByRole('button', { name: 'Record purchase' })).toBeDisabled();
    expect(within(dialog).getByText(`Enter the price you paid for ${ticker}.`)).toBeInTheDocument();
    expect(price).toHaveAttribute('aria-invalid', 'true');
    await user.type(price, '50.25');
    await user.click(within(dialog).getByRole('button', { name: 'Record purchase' }));
    await waitFor(() => expect(savedData().transactions).toHaveLength(1));
    expect(savedData().transactions[0].orders.find((o) => o.ticker === ticker)!.priceUsd).toBe(50.25);
  });

  it('keeps the record dialog open on a tap outside once something was changed, and keeps Tab inside it', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
    const dialog = screen.getByRole('dialog', { name: 'Record the purchase' });
    await user.click(within(dialog).getByLabelText('I bought something different'));
    await user.type(within(dialog).getByLabelText('Note (optional)'), 'x');
    await user.click(document.querySelector('.modal-backdrop')!);
    expect(screen.getByRole('dialog', { name: 'Record the purchase' })).toBeInTheDocument();
    // Tab from the last control goes round to the first, never to the page behind.
    within(dialog).getByRole('button', { name: 'Record purchase' }).focus();
    await user.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('names placed orders a skip would change, and says what changed afterwards', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    const [first, second] = orderRows().map((r) => r.split(' ')[0]);
    await user.click(screen.getByRole('button', { name: `Placed ${second}` }));
    await user.click(screen.getByRole('button', { name: `Skip ${first}…` }));
    // The question says the placed order changes, and the button says so too.
    expect(screen.getByText(/This changes orders you already placed:/)).toHaveTextContent(new RegExp(`${second} \\d`));
    await user.click(screen.getByRole('button', { name: `Skip ${first} anyway` }));
    expect(screen.getByText(new RegExp(`^Skipped ${first}`))).toBeInTheDocument();
    // Focus goes to the way back.
    expect(screen.getByRole('button', { name: `Put it back: ${first}` })).toHaveFocus();
  });

  it('starts the record dialog from the ticks: an unticked order at 0 shares', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    const tickers = orderRows().map((r) => r.split(' ')[0]);
    await user.click(screen.getByRole('button', { name: `Placed ${tickers[0]}` }));
    await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
    const dialog = screen.getByRole('dialog', { name: 'Record the purchase' });
    expect(within(dialog).getByRole('radio', { name: 'I bought something different' })).toBeChecked();
    expect(within(dialog).getByLabelText(`Shares of ${tickers[0]} bought`)).not.toHaveValue('0');
    for (const t of tickers.slice(1)) expect(within(dialog).getByLabelText(`Shares of ${t} bought`)).toHaveValue('0');
    expect(within(dialog).getByText(/ticked as placed, so/)).toBeInTheDocument();
    // The recommended shares are all of them, so nothing is said about 0 shares there.
    await user.click(within(dialog).getByRole('radio', { name: 'I bought the recommended shares' }));
    expect(within(dialog).queryByText(/ticked as placed, so/)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('radio', { name: 'I bought something different' }));
    await user.click(within(dialog).getByRole('button', { name: 'Record purchase' }));
    await waitFor(() => expect(savedData().transactions).toHaveLength(1));
    expect(savedData().transactions[0].orders.map((o) => o.ticker)).toEqual([tickers[0]]);
  });

  it('closes a record dialog with only some orders ticked on Escape, until something is typed in it', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    const tickers = orderRows().map((r) => r.split(' ')[0]);
    await user.click(screen.getByRole('button', { name: `Placed ${tickers[0]}` }));
    await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
    await user.type(screen.getByLabelText(`Shares of ${tickers[1]} bought`), '1');
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: 'Record the purchase' })).toBeInTheDocument();
  });

  it('starts an order ticked before a skip changed it at the shares that were placed', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '20000');
    const before = orderRows();
    expect(before).toEqual(expect.arrayContaining(['VOO 4', 'BND 25', 'QQQ 1', 'GLD 1', 'VXUS 4']));
    for (const t of ['VOO', 'BND', 'GLD', 'VXUS']) await user.click(screen.getByRole('button', { name: `Placed ${t}` }));
    await user.click(screen.getByRole('button', { name: 'Skip QQQ…' }));
    await user.click(screen.getByRole('button', { name: 'Skip QQQ anyway' }));
    expect(orderRows()).toContain('VOO 5');
    await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
    const dialog = screen.getByRole('dialog', { name: 'Record the purchase' });
    expect(within(dialog).getByLabelText('Shares of VOO bought')).toHaveValue('4');
    expect(within(dialog).getByText(/You ticked 4 VOO as placed before the plan changed/)).toBeInTheDocument();
    expect(within(dialog).queryByText(/isn't ticked as placed/)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Record purchase' }));
    await waitFor(() => expect(savedData().transactions).toHaveLength(1));
    const saved = savedData().transactions[0].orders.map((o) => `${o.ticker} ${o.shares}`);
    expect(saved.sort()).toEqual(['BND 25', 'GLD 1', 'VOO 4', 'VXUS 4']);
  });

  it('records only what was ticked also when a skip changed every ticked order', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    expect(orderRows()).toEqual(['BND 20', 'VOO 2']);
    await user.click(screen.getByRole('button', { name: 'Placed BND' }));
    await user.click(screen.getByRole('button', { name: 'Skip VOO…' }));
    await user.click(screen.getByRole('button', { name: 'Skip VOO anyway' }));
    expect(orderRows()).not.toContain('BND 20');
    await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
    await user.click(screen.getByRole('button', { name: 'Record purchase' }));
    await waitFor(() => expect(savedData().transactions).toHaveLength(1));
    expect(savedData().transactions[0].orders.map((o) => `${o.ticker} ${o.shares}`)).toEqual(['BND 20']);
  });

  it('says in the record dialog when a ticked order is no longer in the plan', async () => {
    const { user, unmount } = renderApp('invest', sample());
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    await user.click(screen.getByRole('button', { name: 'Placed VOO' }));
    // (what is bought can't be skipped; here no category has the stock any more)
    expect(screen.queryByRole('button', { name: 'Skip VOO…' })).not.toBeInTheDocument();
    const changed = savedData();
    for (const c of changed.categories) {
      c.targets = [{ ticker: 'BND', percent: 100 }];
      c.holdings = {};
    }
    act(() => {
      const typed = JSON.parse(window.localStorage.getItem('stockbalance:invest-typed')!);
      for (const t of typed.placed) delete t.split;
      window.localStorage.setItem('stockbalance:invest-typed', JSON.stringify(typed));
    });
    unmount();
    renderApp('invest', changed);
    await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
    const dialog = screen.getByRole('dialog', { name: 'Record the purchase' });
    expect(within(dialog).getByText(/You ticked 2 VOO as placed, but it isn't in the plan any more/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /Add a stock I bought instead/ })).toBeInTheDocument();
  });

  it('says where a skipped stock\'s money goes only as far as it is so', async () => {
    const data = sample();
    const [pension, kids, investments] = data.categories;
    // VOO is grouped only in Investments, and bought for the others too: the group isn't the whole story.
    investments.targets = [
      { ticker: 'QQQ', percent: 50, group: 'US' },
      { ticker: 'VOO', percent: 30, group: 'US' },
      { ticker: 'GLD', percent: 20 },
    ];
    // BND is bought for Kids alone, in a group with GLD.
    pension.targets = [{ ticker: 'VOO', percent: 75 }, { ticker: 'VXUS', percent: 25 }];
    pension.holdings = {};
    kids.targets = [{ ticker: 'BND', percent: 50, group: 'Safe' }, { ticker: 'GLD', percent: 50, group: 'Safe' }];
    kids.holdings = { GLD: 50 };
    kids.contribution = { kind: 'fixed', amountIls: 4000 };
    const { user } = renderApp('invest', data);
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '20000');
    const ask = async (t: string) => {
      await user.click(screen.getByRole('button', { name: `Skip ${t}…` }));
      const text = screen.getByText(/this round\?/).textContent;
      await user.click(screen.getByRole('button', { name: 'Keep it' }));
      return text;
    };
    expect(await ask('VOO')).toMatch(/Its money goes to the other stocks\./);
    expect(await ask('BND')).toMatch(/It's in the Safe group of Kids, so its share goes to GLD, even past its usual target\./);
  });

  it('says the money stays as cash when a skipped stock leaves its category nothing to buy', async () => {
    const data = sample();
    data.categories[1].targets = [{ ticker: 'GLD', percent: 100 }];
    data.categories[2].targets = [{ ticker: 'QQQ', percent: 100 }];
    const { user } = renderApp('invest', data);
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    const others = orderRows().filter((r) => !r.startsWith('GLD'));
    await user.click(screen.getByRole('button', { name: 'Skip GLD…' }));
    expect(screen.getByText(/this round\?/)).toHaveTextContent("Its money stays as cash. The other orders don't change.");
    await user.click(screen.getByRole('button', { name: 'Skip GLD' }));
    expect(orderRows()).toEqual(others);
  });

  it('says so when a stock bought again gets no order with these amounts', async () => {
    const { user } = renderApp('invest', sample());
    const amount = screen.getByLabelText('Amount to invest in ILS');
    await user.type(amount, '10000');
    await user.click(screen.getByRole('button', { name: 'Skip VOO…' }));
    await user.click(screen.getByRole('button', { name: 'Skip VOO' }));
    await user.clear(amount);
    await user.type(amount, '2000');
    await user.click(screen.getByRole('button', { name: 'Put it back: VOO' }));
    expect(orderRows().some((r) => r.startsWith('VOO'))).toBe(false);
    const note = screen.getByText(/VOO isn't skipped any more, but none of it is bought with these amounts/);
    expect(note).toHaveFocus();
  });

  it('moves focus to a stock bought again also on a plan kept from before', async () => {
    const first = renderApp('invest', sample());
    await first.user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    await first.user.click(screen.getByRole('button', { name: 'Skip BND…' }));
    await first.user.click(screen.getByRole('button', { name: 'Skip BND' }));
    first.unmount();
    const { user } = renderApp('invest', savedData());
    await user.click(screen.getByRole('button', { name: 'Put it back: BND' }));
    expect(screen.getByRole('button', { name: 'Skip BND…' })).toHaveFocus();
  });

  it('offers to keep the money as cash when every stock is skipped', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    for (let rows = orderRows(); rows.length > 0; rows = orderRows()) {
      const t = rows[0].split(' ')[0];
      await user.click(screen.getByRole('button', { name: `Skip ${t}…` }));
      await user.click(screen.getByRole('button', { name: new RegExp(`^Skip ${t}( anyway)?$`) }));
    }
    expect(screen.getByText(/Nothing is bought with these stocks skipped/)).toBeInTheDocument();
    // (one button: getByRole fails on two)
    expect(screen.getByRole('button', { name: 'Keep the money as cash for next time' })).toBeInTheDocument();
    expect(screen.queryByText(/its money went to the other stocks/)).not.toBeInTheDocument();
  });

  it('records the purchase into holdings, cash and the purchase list, and can undo it', async () => {
    const data = sample();
    const { user } = renderApp('invest', data);
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
    const dialog = screen.getByRole('dialog', { name: 'Record the purchase' });
    await user.click(within(dialog).getByRole('button', { name: 'Record purchase' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText(/Purchase recorded/)).toBeInTheDocument();
    await waitFor(() => expect(savedData().transactions).toHaveLength(1));
    const saved = savedData();
    const tx = saved.transactions[0];
    // Every executed share went to some category.
    for (const o of tx.orders) {
      const before = data.categories.reduce((s, c) => s + (c.holdings[o.ticker] ?? 0), 0);
      const after = saved.categories.reduce((s, c) => s + (c.holdings[o.ticker] ?? 0), 0);
      expect(after - before).toBeCloseTo(o.shares, 6);
    }
    // Cash: before + new money − spent.
    const kids = saved.categories.find((c) => c.id === 'sample-kids')!;
    const kidsCash = tx.cash.find((c) => c.categoryId === 'sample-kids')!;
    expect(kidsCash.newMoneyIls).toBe(1000);
    expect(kids.cashIls).toBeCloseTo(250 + 1000 - kidsCash.spentIls, 4);
    expect(screen.getByLabelText('Amount to invest in ILS')).toHaveValue('');

    // A mistake can be undone right away, and its plan is there again to record what really happened.
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.queryByText(/Purchase recorded/)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Amount to invest in ILS')).toHaveValue('10,000');
    expect(orderRows()).toEqual(tx.orders.map((o) => `${o.ticker} ${o.shares}`));
    expect(screen.getByText(/The purchase was undone/)).toBeInTheDocument();
    await waitFor(() => expect(savedData().transactions).toHaveLength(0));
    expect(savedData().categories.find((c) => c.id === 'sample-kids')!.cashIls).toBeCloseTo(250, 6);
  });

  it('buys fewer different stocks with "Fewest orders", and can make it the default', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '20000');
    const balanced = orderRows();
    await user.click(screen.getByText('Options'));
    await user.click(screen.getByRole('radio', { name: /Fewest orders/ }));
    const fewest = orderRows();
    expect(balanced).toHaveLength(5);
    expect(fewest).toHaveLength(4);
    expect(screen.getByText('This round: Fewest orders')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save these options as the default' }));
    await waitFor(() => expect(savedData().settings.buyStrategy).toBe('fewest'));
  });

  it('asks for missing prices before calculating', async () => {
    const data = sample();
    delete data.prices.GLD;
    const { user } = renderApp('invest', data);
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    expect(screen.getByText('Missing: a price.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Orders to place' })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Price of GLD in USD'), '300');
    await user.click(screen.getByRole('button', { name: 'Use this price' }));
    expect(screen.queryByText(/^Missing:/)).not.toBeInTheDocument();
    // A slip can be taken back, and corrected.
    expect(screen.getByText('GLD is $300.00 now.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^(Type|Update) prices$/ })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Orders to place' })).toBeInTheDocument();
  });

  it('asks for the exchange rate when there is none', async () => {
    const data = { ...sample(), fx: null };
    const { user } = renderApp('invest', data);
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '5000');
    expect(screen.getByText('Missing: the dollar rate.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('USD/ILS rate'), '3.6');
    await user.click(screen.getByRole('button', { name: 'Use this rate' }));
    expect(screen.getByRole('region', { name: 'Orders to place' })).toBeInTheDocument();
  });

  it('applies the limit on different stocks', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '50000');
    await user.click(screen.getByText('Options'));
    await user.type(screen.getByLabelText(/Max different stocks/), '1');
    const orders = screen.getByRole('region', { name: 'Orders to place' });
    expect(orders).toBeInTheDocument();
    expect(orderRows()).toHaveLength(1);
  });

  it('keeps the money as cash when nothing can be bought', async () => {
    const data = sample();
    data.categories = [{ ...data.categories[0], targets: [{ ticker: 'VOO', percent: 100 }], holdings: {}, contribution: { kind: 'remainder' } }];
    const { user } = renderApp('invest', data);
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '1000'); // $270 < one VOO share
    await user.click(screen.getByRole('button', { name: 'Keep the money as cash for next time' }));
    expect(screen.getByRole('heading', { name: 'The money was kept as cash' })).toBeInTheDocument();
    await waitFor(() => expect(savedData().categories[0].cashIls).toBe(1000));
    expect(savedData().transactions[0]).toMatchObject({ orders: [], allocations: [] });
    // Next time the cash is part of the budget.
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '1500');
    expect(toInvest()).toBe('₪2,500.00');
    expect(screen.getByRole('region', { name: 'Orders to place' })).toBeInTheDocument();
  });

  it('shows and records the plan that was made before a reload, even if prices changed', async () => {
    const first = renderApp('invest', sample());
    await first.user.type(screen.getByLabelText('Amount to invest in ILS'), '5500');
    const planned = orderRows();
    first.unmount();

    // Prices moved since (e.g. refreshed at start-up).
    const later = sample();
    later.prices.VOO = { ...later.prices.VOO, priceUsd: 600 };
    later.prices.BND = { ...later.prices.BND, priceUsd: 70 };
    const { user } = renderApp('invest', later);
    expect(screen.getByText(/These orders are from/)).toBeInTheDocument();
    expect(screen.getByLabelText('Amount to invest in ILS')).toHaveValue('5,500');
    expect(orderRows()).toEqual(planned);

    await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
    const dialog = screen.getByRole('dialog');
    for (const row of planned) expect(within(dialog).getByText(row.split(' ')[0])).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Use the newer prices' }));
    expect(screen.queryByText(/These orders are from/)).not.toBeInTheDocument();
  });

  it('does not bring back a saved plan once the categories changed', async () => {
    const first = renderApp('invest', sample());
    await first.user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    first.unmount();

    // Kids now gets ₪3,000 first.
    const edited = sample();
    edited.categories[1] = { ...edited.categories[1], contribution: { kind: 'fixed', amountIls: 3000 } };
    const second = renderApp('invest', edited);
    expect(screen.queryByText(/These orders are from/)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Amount to invest in ILS')).toHaveValue('10,000');
    expect(screen.getByLabelText('New money for Kids')).toHaveValue('3,000');
    await second.user.click(screen.getByRole('button', { name: 'I made a purchase' }));
    await second.user.click(screen.getByRole('button', { name: 'Record purchase' }));
    await waitFor(() => expect(savedData().transactions).toHaveLength(1));
    expect(savedData().transactions[0].cash.find((c) => c.categoryId === 'sample-kids')!.newMoneyIls).toBe(3000);
    second.unmount();

    // A deleted category: the plan is made again for the categories there are.
    const third = renderApp('invest', sample());
    await third.user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    third.unmount();
    const withoutKids = sample();
    withoutKids.categories = withoutKids.categories.filter((c) => c.id !== 'sample-kids');
    renderApp('invest', withoutKids);
    expect(screen.queryByText(/These orders are from/)).not.toBeInTheDocument();
    expect(screen.queryByText('(deleted category)')).not.toBeInTheDocument();
  });

  /** Types the rate for this purchase, in the bar under the orders. */
  const typeRate = async (user: ReturnType<typeof renderApp>['user'], rate: string) => {
    await user.click(within(screen.getByRole('region', { name: 'Market data' })).getByRole('button', { name: 'Change' }));
    const field = screen.getByLabelText('USD/ILS rate');
    await user.clear(field);
    await user.type(field, rate);
    await user.click(screen.getByRole('button', { name: 'Save' }));
  };

  it('follows a rate typed for this purchase at once, and keeps it with the plan', async () => {
    const first = renderApp('invest', sample());
    await first.user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    await typeRate(first.user, '3.4');
    expect(screen.getByText(/\(rate 3\.4000\)/)).toBeInTheDocument();
    expect(screen.queryByText(/Prices changed/)).not.toBeInTheDocument();
    // Only for this purchase: the app's own rate stays.
    expect(savedData()?.fx?.usdIls ?? 3.7).toBe(3.7);
    first.unmount();
    const { user } = renderApp('invest', sample());
    expect(screen.getByText(/\(rate 3\.4000\)/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Use the latest rate' }));
    expect(screen.getByText(/\(rate 3\.7000\)/)).toBeInTheDocument();
  });

  it('follows Settings for the options not changed for this round, also with a plan saved', async () => {
    const summary = () => document.querySelector('.options .fold-summary')!.textContent;
    const first = renderApp('invest', sample());
    await first.user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    const planned = orderRows();
    const limit = screen.getByLabelText(/^Max different stocks per purchase/);
    await first.user.type(limit, '20'); // a choice for this round
    expect(orderRows()).toEqual(planned);
    first.unmount();

    // New defaults since, in Settings.
    const later = sample();
    later.settings = { ...later.settings, minOrderUsd: 1400, fxFeePercent: 0.5 };
    const { user } = renderApp('invest', later);
    expect(summary()).toBe('This round: at most 20 different stocks');
    // The plan that may be being placed stays as it was, until it is made again. It says whose options it has.
    expect(orderRows()).toEqual(planned);
    expect(screen.getByText(/with the options from then\./)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Use the options in Settings' }));
    expect(orderRows()).not.toEqual(planned);
    const saved = () => JSON.parse(window.localStorage.getItem('stockbalance:invest-draft')!);
    await waitFor(() => expect(saved().saved.fxFeePercent).toBe(0.5));
    expect(saved().inputs).toMatchObject({ minOrder: 1400, maxTickers: 20, feePercent: 0.5 });
  });

  it('treats an empty fee as no fee and explains invalid amounts and options', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    await user.click(screen.getByText('Options'));
    await user.clear(screen.getByLabelText(/^Currency conversion fee/));
    expect(screen.getByRole('region', { name: 'Orders to place' })).toBeInTheDocument();

    await user.clear(screen.getByLabelText(/^Minimum order/));
    await user.type(screen.getByLabelText(/^Minimum order/), '-5');
    expect(screen.queryByRole('region', { name: 'Orders to place' })).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('The minimum order must be 0 or more. Fix it in Options');
    expect(screen.getByText('0 or more (or empty).')).toBeInTheDocument();
    await user.clear(screen.getByLabelText(/^Minimum order/));

    // A negative amount for a category isn't planned or recorded.
    const kids = screen.getByLabelText('New money for Kids');
    await user.clear(kids);
    await user.type(kids, '-500');
    expect(screen.queryByRole('region', { name: 'Orders to place' })).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/below 0/);
    expect(screen.queryByRole('button', { name: 'I made a purchase' })).not.toBeInTheDocument();
  });

  it('shows fractional orders with every decimal that is recorded', async () => {
    const data = sample();
    data.settings.wholeShares = false;
    const { user } = renderApp('invest', data);
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    const shown = Object.fromEntries(orderRows().map((r) => [r.split(' ')[0], r.split(' ')[1]]));
    await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
    await user.click(screen.getByRole('button', { name: 'Record purchase' }));
    await waitFor(() => expect(savedData().transactions).toHaveLength(1));
    for (const o of savedData().transactions[0].orders) expect(Number(shown[o.ticker].replace(/,/g, ''))).toBe(o.shares);
  });

  it('starts over when a purchase is recorded in another tab', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    expect(window.localStorage.getItem('stockbalance:invest-draft')).not.toBeNull();

    // The other tab recorded the purchase.
    const after = sample();
    after.transactions = [{ id: 'elsewhere', date: '2026-10-29T10:00:00.000Z', usdIls: 3.7, fxFeePercent: 0, orders: [], allocations: [], cash: [] }];
    after.categories = after.categories.map((c) => ({ ...c, cashIls: c.cashIls + 1 }));
    act(() => {
      window.localStorage.setItem('stockbalance:data', JSON.stringify(after));
      window.dispatchEvent(new StorageEvent('storage', { key: 'stockbalance:data', newValue: JSON.stringify(after) }));
    });
    expect(screen.getByLabelText('Amount to invest in ILS')).toHaveValue('');
    await waitFor(() => expect(window.localStorage.getItem('stockbalance:invest-draft')).toBeNull());
  });

  it('forgets the saved plan when the amount is cleared, even while another amount is invalid', async () => {
    const first = renderApp('invest', sample());
    await first.user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    const kids = screen.getByLabelText('New money for Kids');
    await first.user.clear(kids);
    await first.user.type(kids, '-500');
    await first.user.clear(screen.getByLabelText('Amount to invest in ILS'));
    first.unmount();
    renderApp('invest', sample());
    expect(screen.queryByText(/These orders are from/)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Amount to invest in ILS')).toHaveValue('');
  });

  it('still restores a plan saved by the previous version of the app', async () => {
    const first = renderApp('invest', sample());
    await first.user.type(screen.getByLabelText('Amount to invest in ILS'), '5500');
    const planned = orderRows();
    first.unmount();
    const draft = JSON.parse(window.localStorage.getItem('stockbalance:invest-draft')!);
    delete draft.saved.categoriesKey;
    delete draft.saved.lastTxId;
    delete draft.saved.purchasesKey;
    window.localStorage.setItem('stockbalance:invest-draft', JSON.stringify(draft));

    const later = sample();
    later.prices.VOO = { ...later.prices.VOO, priceUsd: 600 };
    renderApp('invest', later);
    expect(screen.getByText(/These orders are from/)).toBeInTheDocument();
    expect(orderRows()).toEqual(planned);
  });

  it('subtracts an earlier overspend from the budget', async () => {
    const data = sample();
    data.categories[0].cashIls = -300;
    data.categories[1].cashIls = 300;
    const { user } = renderApp('invest', data);
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    expect(toInvest()).toBe('₪10,000.00');
  });

  it('gives one category all the rest of the total', async () => {
    const data = sample();
    // Like imported categories: no default rule, amounts are typed in.
    data.categories = data.categories.map((c) => ({ ...c, contribution: { kind: 'none' as const }, cashIls: 0 }));
    const { user } = renderApp('invest', data);
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    await user.type(screen.getByLabelText('New money for Pension'), '1000');
    await user.click(screen.getByRole('button', { name: 'Give it the rest: Investments' }));
    expect(screen.getByLabelText('New money for Investments')).toHaveTextContent(/^₪\s*9,000$/);
    // Changing another amount updates the rest.
    await user.type(screen.getByLabelText('New money for Kids'), '1000');
    expect(screen.getByLabelText('New money for Investments')).toHaveTextContent(/^₪\s*8,000$/);
    expect(screen.queryByText(/isn't assigned/)).not.toBeInTheDocument();
    // Turning it off keeps the amount as a typed one.
    await user.click(screen.getByRole('button', { name: 'Gets the rest: Investments' }));
    expect(screen.getByLabelText('New money for Investments')).toHaveValue('8,000');
  });

  it('lets the user skip a stock so its money goes to the others', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    const before = orderRows();
    const skip = before[0].split(' ')[0];
    // Skipping asks first, because the other orders change.
    await user.click(screen.getByRole('button', { name: `Skip ${skip}…` }));
    expect(screen.getByText(/The other orders change: \w+ \d/)).toBeInTheDocument();
    expect(orderRows()).toEqual(before);
    await user.click(screen.getByRole('button', { name: `Skip ${skip}` }));
    expect(orderRows().some((r) => r.startsWith(`${skip} `))).toBe(false);
    expect(screen.getByText(/Skipped this round/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: `Put it back: ${skip}` }));
    expect(orderRows()).toEqual(before);
  });

  it('records something different from the recommendation, including an added stock', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
    const dialog = screen.getByRole('dialog', { name: 'Record the purchase' });
    await user.click(within(dialog).getByLabelText('I bought something different'));
    for (const input of within(dialog).getAllByLabelText(/^Shares of .* bought$/)) {
      await user.clear(input);
      await user.type(input, '0');
    }
    await user.click(within(dialog).getByRole('button', { name: '+ Add a stock I bought instead' }));
    await user.type(within(dialog).getByLabelText('Added stock 1'), 'amzn');
    await user.selectOptions(within(dialog).getByLabelText('Category for added stock 1'), 'sample-kids');
    await user.type(within(dialog).getByLabelText('Shares of added stock 1'), '2');
    expect(within(dialog).getByText('Enter the price paid.')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Price of added stock 1'), '200');
    await user.click(within(dialog).getByRole('button', { name: 'Record purchase' }));

    await waitFor(() => expect(savedData().transactions).toHaveLength(1));
    const tx = savedData().transactions[0];
    expect(tx.orders).toEqual([{ ticker: 'AMZN', shares: 2, priceUsd: 200 }]);
    expect(tx.allocations).toEqual([{ categoryId: 'sample-kids', ticker: 'AMZN', shares: 2, costUsd: 400, priceUsd: 200 }]);
    expect(savedData().categories.find((c) => c.id === 'sample-kids')!.holdings.AMZN).toBe(2);
  });

  describe('while another copy of the app changes things', () => {
    /** A purchase recorded in the other copy. */
    const elsewhere = () => ({
      id: 'elsewhere',
      date: '2026-10-29T10:00:00.000Z',
      usdIls: 3.7,
      fxFeePercent: 0,
      orders: [],
      allocations: [],
      cash: [],
    });
    it('records the plan the user confirmed, even if prices change while the dialog is open', async () => {
      const data = sample();
      const { user } = renderApp('invest', data);
      await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
      const planned = orderRows();
      await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
      const newer = sample();
      for (const t of Object.keys(newer.prices)) newer.prices[t] = { ...newer.prices[t], priceUsd: newer.prices[t].priceUsd * 0.6 };
      saveFromOtherCopy(newer);
      const dialog = screen.getByRole('dialog', { name: 'Record the purchase' });
      await user.click(within(dialog).getByRole('button', { name: 'Record purchase' }));
      await waitFor(() => expect(savedData().transactions).toHaveLength(1));
      expect(savedData().transactions[0].orders.map((o) => `${o.ticker} ${o.shares}`)).toEqual(planned);
    });

    it('closes the record dialog for good when the other copy records a purchase', async () => {
      const { user } = renderApp('invest', sample());
      await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
      await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
      const after = sample();
      after.transactions = [elsewhere()];
      saveFromOtherCopy(after);
      expect(screen.queryByRole('dialog', { name: 'Record the purchase' })).not.toBeInTheDocument();
      await user.type(screen.getByLabelText('Amount to invest in ILS'), '500');
      expect(screen.queryByRole('dialog', { name: 'Record the purchase' })).not.toBeInTheDocument();
    });

    it('hides the banner\'s Undo once another purchase is the newest, so it never undoes that one', async () => {
      const { user } = renderApp('invest', sample());
      await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
      await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
      await user.click(screen.getByRole('button', { name: 'Record purchase' }));
      expect(screen.getByText(/Purchase recorded/)).toBeInTheDocument();
      await waitFor(() => expect(savedData().transactions).toHaveLength(1));
      const after = savedData();
      after.transactions.push(elsewhere());
      saveFromOtherCopy(after);
      expect(screen.queryByText(/Purchase recorded/)).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
    });
  });

  it('does not plan with a number it cannot read, and keeps it as typed', async () => {
    const { user } = renderApp('invest', sample());
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    expect(screen.getByRole('button', { name: 'I made a purchase' })).toBeInTheDocument();
    const fee = screen.getByLabelText(/^Currency conversion fee/);
    await user.clear(fee);
    await user.type(fee, '0,5');
    expect(screen.getByRole('alert')).toHaveTextContent("The conversion fee can't be read.");
    expect(screen.queryByRole('button', { name: 'I made a purchase' })).not.toBeInTheDocument();
    await user.clear(fee);
    await user.type(fee, '0.5');
    expect(screen.getByRole('button', { name: 'I made a purchase' })).toBeInTheDocument();

    const kids = screen.getByLabelText('New money for Kids');
    await user.clear(kids);
    await user.type(kids, '1000..');
    expect(screen.queryByRole('button', { name: 'I made a purchase' })).not.toBeInTheDocument();
    // Giving Kids "the rest" hides its field, so its text no longer counts.
    await user.click(screen.getByRole('button', { name: 'Give it the rest: Kids' }));
    expect(screen.getByRole('button', { name: 'I made a purchase' })).toBeInTheDocument();
  });

  it('invests the cash left from earlier purchases when 0 new money is entered', async () => {
    const data = sample();
    data.categories[1] = { ...data.categories[1], cashIls: 5000 };
    const { user } = renderApp('invest', data);
    expect(screen.getByText('Enter an amount to see what to buy.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '0');
    expect(screen.getByRole('region', { name: 'Orders to place' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
    await user.click(screen.getByRole('button', { name: 'Record purchase' }));
    await waitFor(() => expect(savedData().transactions).toHaveLength(1));
    const kids = savedData().transactions[0].cash.find((c) => c.categoryId === 'sample-kids')!;
    expect(kids.newMoneyIls).toBe(0);
    expect(kids.spentIls).toBeGreaterThan(0);
  });

  describe('after a review of the fixes', () => {
    it('keeps an unreadable category amount as typed when the field is left, and plans nothing', async () => {
      const { user } = renderApp('invest', sample());
      await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
      const kids = screen.getByLabelText('New money for Kids');
      await user.clear(kids);
      await user.type(kids, '1000..');
      await user.tab();
      expect(kids).toHaveValue('1000..');
      expect(screen.queryByRole('button', { name: 'I made a purchase' })).not.toBeInTheDocument();
      expect(screen.queryByText(/isn't assigned to any category/)).not.toBeInTheDocument();
    });

    it('does not plan with a negative amount, even with cash from before', async () => {
      const data = sample();
      data.categories[1] = { ...data.categories[1], cashIls: 5000 };
      const { user } = renderApp('invest', data);
      await user.type(screen.getByLabelText('Amount to invest in ILS'), '-500');
      expect(screen.getByRole('alert')).toHaveTextContent('The amount to invest is below 0.');
      expect(screen.queryByRole('button', { name: 'I made a purchase' })).not.toBeInTheDocument();
    });

    it('offers to invest the cash from before only when there is some', () => {
      const data = sample();
      data.categories = data.categories.map((c) => ({ ...c, cashIls: c.id === 'sample-kids' ? -300 : 0 }));
      renderApp('invest', data);
      expect(screen.getByText('Enter an amount to see what to buy.')).toBeInTheDocument();
      expect(screen.queryByText(/To invest only the cash left/)).not.toBeInTheDocument();
    });

    it('closes the record dialog when an older purchase is undone in another copy', async () => {
      const data = sample();
      const tx = (id: string) => ({
        id,
        date: '2026-10-01T10:00:00.000Z',
        usdIls: 3.7,
        fxFeePercent: 0,
        orders: [],
        allocations: [],
        cash: [],
      });
      data.transactions = [tx('p1'), tx('p2')];
      const { user } = renderApp('invest', data);
      await user.type(screen.getByLabelText('Amount to invest in ILS'), '5000');
      await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
      const undone = sample();
      undone.transactions = [tx('p2')];
      saveFromOtherCopy(undone);
      expect(screen.queryByRole('dialog', { name: 'Record the purchase' })).not.toBeInTheDocument();
    });

    it('keeps the saved plan while an unreadable amount is being corrected', async () => {
      const { user } = renderApp('invest', sample());
      const amount = screen.getByLabelText('Amount to invest in ILS');
      await user.type(amount, '10000');
      expect(window.localStorage.getItem('stockbalance:invest-draft')).not.toBeNull();
      await user.type(amount, ',5');
      expect(window.localStorage.getItem('stockbalance:invest-draft')).not.toBeNull();
    });

    it('offers no restored plan while an option cannot be read', async () => {
      const first = renderApp('invest', sample());
      await first.user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
      first.unmount();
      const { user } = renderApp('invest', sample());
      expect(screen.getByRole('button', { name: 'I made a purchase' })).toBeInTheDocument();
      await user.type(screen.getByLabelText(/Max different stocks/), 'two');
      expect(screen.queryByRole('button', { name: 'I made a purchase' })).not.toBeInTheDocument();
    });

    it('does not replace an unreadable price of an added stock with the market price', async () => {
      const { user } = renderApp('invest', sample());
      await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
      await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
      const dialog = screen.getByRole('dialog', { name: 'Record the purchase' });
      await user.click(within(dialog).getByLabelText('I bought something different'));
      await user.click(within(dialog).getByRole('button', { name: '+ Add a stock I bought instead' }));
      await user.type(within(dialog).getByLabelText('Added stock 1'), 'voo');
      await user.type(within(dialog).getByLabelText('Shares of added stock 1'), '1');
      await user.selectOptions(within(dialog).getByLabelText('Category for added stock 1'), 'Kids');
      // The price known is filled in, to be corrected.
      expect(within(dialog).getByLabelText('Price of added stock 1')).not.toHaveValue('');
      await user.clear(within(dialog).getByLabelText('Price of added stock 1'));
      await user.type(within(dialog).getByLabelText('Price of added stock 1'), '500,5');
      expect(within(dialog).getByText(/^Not a number/)).toBeInTheDocument();
      expect(within(dialog).getByLabelText('Price of added stock 1')).toHaveAttribute('aria-invalid', 'true');
      await user.click(within(dialog).getByRole('button', { name: 'Record purchase' }));
      expect(savedData().transactions).toHaveLength(0);
    });
  });

  describe('after the second review of the fixes', () => {
    it('"Back to the usual split" also clears an amount that could not be read', async () => {
      const { user } = renderApp('invest', sample());
      await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
      const kids = screen.getByLabelText('New money for Kids');
      await user.clear(kids);
      await user.type(kids, '1000..');
      expect(screen.queryByRole('button', { name: 'I made a purchase' })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Back to the usual split' }));
      expect(screen.getByLabelText('New money for Kids')).toHaveValue('1,000');
      expect(screen.getByRole('button', { name: 'I made a purchase' })).toBeInTheDocument();
    });

    it('keeps a plan made from the categories\' amounts while one of them is corrected', async () => {
      const data = sample();
      data.categories = data.categories.map((c) => ({ ...c, cashIls: 0 }));
      const { user } = renderApp('invest', data);
      const kids = screen.getByLabelText('New money for Kids');
      await user.clear(kids);
      await user.type(kids, '1000');
      expect(window.localStorage.getItem('stockbalance:invest-draft')).not.toBeNull();
      await user.type(kids, ',');
      expect(window.localStorage.getItem('stockbalance:invest-draft')).not.toBeNull();
      await user.type(kids, '{Backspace}{Home}-');
      expect(kids).toHaveValue('-1000');
      expect(window.localStorage.getItem('stockbalance:invest-draft')).not.toBeNull();
    });

    it('does not point to a plan it is not showing', async () => {
      const first = renderApp('invest', sample());
      await first.user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
      first.unmount();
      const later = sample();
      later.prices.VOO = { ...later.prices.VOO, priceUsd: 600 };
      const { user } = renderApp('invest', later);
      expect(screen.getByText(/These orders are from/)).toBeInTheDocument();
      await user.type(screen.getByLabelText(/Max different stocks/), 'two');
      expect(screen.queryByText(/These orders are from/)).not.toBeInTheDocument();
    });

    it('restores nothing after an older purchase was undone while the page was closed', async () => {
      const tx = (id: string) => ({
        id,
        date: '2026-10-01T10:00:00.000Z',
        usdIls: 3.7,
        fxFeePercent: 0,
        orders: [],
        allocations: [],
        cash: [],
      });
      const data = sample();
      data.transactions = [tx('p1'), tx('p2')];
      const first = renderApp('invest', data);
      await first.user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
      first.unmount();
      const undone = sample();
      undone.transactions = [tx('p2')];
      renderApp('invest', undone);
      expect(screen.queryByText(/These orders are from/)).not.toBeInTheDocument();
      expect(screen.getByLabelText('Amount to invest in ILS')).toHaveValue('');
    });

    it('keeps the amount typed after a sale, and plans again with its money', async () => {
      const first = renderApp('invest', sample());
      await first.user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
      first.unmount();
      const data = sample();
      const sale = transactionFromSale(
        data.categories,
        { ticker: 'AAPL', shares: { 'sample-investments': 5 }, priceUsd: 230, usdIls: 3.7, fxFeePercent: 0, date: '2026-10-24T10:00:00.000Z' },
        'sale',
      );
      renderApp('invest', { ...data, categories: applyTransaction(data.categories, sale), transactions: [sale] });
      expect(screen.getByLabelText('Amount to invest in ILS')).toHaveValue('10,000');
      expect(screen.queryByText(/These orders are from/)).not.toBeInTheDocument();
      expect(screen.getByText('+₪4,255')).toBeInTheDocument();
    });
  });

  it('forgets the saved plan when its total is emptied, also while a category with cash is being corrected', async () => {
    const first = renderApp('invest', sample());
    await first.user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    const kids = screen.getByLabelText('New money for Kids');
    await first.user.clear(kids);
    await first.user.type(kids, '1000..');
    await first.user.clear(screen.getByLabelText('Amount to invest in ILS'));
    expect(window.localStorage.getItem('stockbalance:invest-draft')).toBeNull();
    first.unmount();
    renderApp('invest', sample());
    expect(screen.queryByText(/These orders are from/)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Amount to invest in ILS')).toHaveValue('');
  });

  it('does not warn about targets the category editor accepts as adding up to 100%', async () => {
    const data = sample();
    const targets = [
      { ticker: 'VOO', percent: 60 },
      { ticker: 'VXUS', percent: 25 },
      { ticker: 'BND', percent: 14.99 },
    ];
    data.categories[0] = { ...data.categories[0], targets };
    const { user } = renderApp('invest', data);
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    expect(screen.getByRole('region', { name: 'Orders to place' })).toBeInTheDocument();
    expect(screen.queryByText(/Pension: the targets add up to/)).not.toBeInTheDocument();
  });

  it('does not warn about a category with a group of thirds that the editor accepted at 99.99%', async () => {
    const data = sample();
    const targets = [
      { ticker: 'VOO', percent: 60 },
      { ticker: 'VXUS', percent: 29.99 },
      ...['BND', 'QQQ', 'GLD'].map((ticker) => ({ ticker, percent: 3.333333333, group: 'Corp' })),
    ];
    data.categories[0] = { ...data.categories[0], targets };
    const { user } = renderApp('invest', data);
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    expect(screen.getByRole('region', { name: 'Orders to place' })).toBeInTheDocument();
    expect(screen.queryByText(/Pension: the targets add up to/)).not.toBeInTheDocument();
  });

  it('checks a stock added when recording, and puts in a suggestion', async () => {
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (/chart\/AMZM\?/.test(url)) {
          return json({ chart: { result: null, error: { code: 'Not Found', description: 'No data found' } } }, 404);
        }
        if (/search\?q=AMZM/.test(url)) {
          return json({ quotes: [{ symbol: 'AMZN', quoteType: 'EQUITY', exchange: 'NMS', shortname: 'Amazon.com, Inc.' }] });
        }
        throw new TypeError('offline');
      }),
    );
    try {
      const { user } = renderApp('invest', sample());
      await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
      await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
      const dialog = screen.getByRole('dialog', { name: 'Record the purchase' });
      await user.click(within(dialog).getByLabelText('I bought something different'));
      await user.click(within(dialog).getByRole('button', { name: '+ Add a stock I bought instead' }));
      await user.type(within(dialog).getByLabelText('Added stock 1'), 'amzm');
      await user.tab();
      expect(await within(dialog).findByText(/No price found for AMZM\. Did you mean/)).toBeInTheDocument();
      await user.click(within(dialog).getByRole('button', { name: 'Use AMZN (Amazon.com, Inc.)' }));
      expect(within(dialog).getByLabelText('Added stock 1')).toHaveValue('AMZN');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  describe('low-priority fixes', () => {
    it('can keep the money as cash when every stock that could be bought was skipped', async () => {
      const data = sample();
      data.categories = [{ ...data.categories[0], contribution: { kind: 'remainder' } }];
      const { user } = renderApp('invest', data);
      await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
      for (let i = 0; i < 20 && screen.queryAllByRole('button', { name: /^Skip .*…$/ }).length > 0; i++) {
        await user.click(screen.getAllByRole('button', { name: /^Skip .*…$/ })[0]);
        await user.click(screen.getByRole('button', { name: /^Skip [^…]*$/ }));
      }
      expect(orderRows()).toEqual([]);
      expect(screen.getByText(/Nothing is bought with these stocks skipped/)).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: /^Put it back: / }).length).toBeGreaterThan(0);
      await user.click(screen.getByRole('button', { name: 'Keep the money as cash for next time' }));
      await waitFor(() => expect(savedData().categories[0].cashIls).toBe(data.categories[0].cashIls + 10000));
      expect(savedData().transactions[0]).toMatchObject({ orders: [] });
    });

    it('uses the options and the rate typed for one purchase only for that one', async () => {
      const { user } = renderApp('invest', sample());
      await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
      await typeRate(user, '3.4');
      await user.type(screen.getByLabelText(/Max different stocks/), '2');
      expect(screen.getByText('This round: at most 2 different stocks')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'I made a purchase' }));
      await user.click(screen.getByRole('button', { name: 'Record purchase' }));
      await waitFor(() => expect(savedData().transactions).toHaveLength(1));
      expect(savedData().transactions[0].usdIls).toBe(3.4);

      expect(screen.queryByText(/typed for this purchase/)).not.toBeInTheDocument();
      expect(screen.getByLabelText(/Max different stocks/)).toHaveValue('');
      expect(screen.getByText('As in Settings')).toBeInTheDocument();
      await user.type(screen.getByLabelText('Amount to invest in ILS'), '5000');
      expect(screen.getByText(/\(rate 3\.7000\)/)).toBeInTheDocument();
    });

    it('says nothing about prices after a refresh that brought the same ones', async () => {
      const { user } = renderApp('invest', sample());
      await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
      const before = orderRows();
      const later = savedData();
      later.prices = Object.fromEntries(
        Object.entries(later.prices)
          .reverse()
          .map(([t, p]) => [t, { ...p, asOf: '2026-10-24T10:00:00.000Z', source: 'finnhub' as const }]),
      );
      later.fx = { ...later.fx!, asOf: '2026-10-24T10:00:00.000Z' };
      saveFromOtherCopy(later);
      expect(orderRows()).toEqual(before);
      expect(screen.queryByText(/Prices changed/)).not.toBeInTheDocument();
    });

    it('plans again when another copy changes the targets to a stock that had no price yet', async () => {
      const { user } = renderApp('invest', sample());
      await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
      const changed = savedData();
      const pension = changed.categories[0];
      const [first, ...others] = pension.targets;
      pension.targets = [{ ...first, ticker: 'NEWX' }, ...others];
      changed.prices = { ...changed.prices, NEWX: { priceUsd: 50, asOf: '2026-10-24T10:00:00.000Z', source: 'manual' } };
      saveFromOtherCopy(changed);
      expect(orderRows().some((r) => r.startsWith('NEWX '))).toBe(true);
      expect(screen.queryByText(/Prices changed/)).not.toBeInTheDocument();
    });
  });
});
