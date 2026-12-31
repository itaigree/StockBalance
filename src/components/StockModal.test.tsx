import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AppData } from '../types';
import { renderApp, sample, saveFromOtherCopy, savedData } from '../test-utils';

const category = (data: AppData, name: string) => data.categories.find((c) => c.name === name)!;
const actionsOf = (dialog: HTMLElement) => within(within(dialog).getByRole('list')).getAllByRole('button').map((b) => b.getAttribute('aria-labelledby')!).map((id) => document.getElementById(id)!.textContent);

const notice = () => document.querySelector<HTMLElement>('.notice[role=status]')!;

describe('pressing a stock', () => {
  it('opens everything that can be done with it, also from the rest of its line', async () => {
    const { user } = renderApp('portfolio', sample());
    const kids = screen.getByRole('region', { name: 'Kids' });
    await user.click(within(kids).getByText('$1,960.00'));
    const dialog = screen.getByRole('dialog', { name: 'VOO in Kids' });
    expect(dialog).toHaveTextContent("3.5 shares, worth $1,960.00. That's 84.3% of Kids; the target is 80.0%.");
    expect(actionsOf(dialog)).toEqual([
      'I bought shares',
      'I sold shares',
      'Move to another category',
      'Correct the number of shares',
      'Change the price',
      'Change the target',
      'Stop buying it',
    ]);
  });

  it('offers only what makes sense for a stock nobody owns yet, and for one without a target', async () => {
    const data = sample();
    delete data.categories[0].holdings.BND;
    const { user } = renderApp('portfolio', data);
    await user.click(screen.getByRole('button', { name: 'BND in Pension' }));
    expect(actionsOf(screen.getByRole('dialog'))).toEqual([
      'I bought shares',
      'Correct the number of shares',
      'Change the price',
      'Change the target',
      'Stop buying it',
    ]);
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'AAPL in Investments' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('It has no target, so it is kept, but the app never buys more of it.');
    expect(actionsOf(screen.getByRole('dialog'))).toContain('Set a target');
  });

  it('opens from the broker view too, for the category whose number is wrong', async () => {
    const { user } = renderApp('portfolio', sample());
    await user.click(screen.getByText('Broker view'));
    await user.click(screen.getByRole('button', { name: 'Kids 3.5' }));
    expect(screen.getByRole('dialog', { name: 'VOO in Kids' })).toBeInTheDocument();
  });
});

describe('a category’s cash', () => {
  it('is always shown, and pressed to correct it', async () => {
    const { user } = renderApp('portfolio', sample());
    await user.click(within(screen.getByRole('region', { name: 'Pension' })).getByRole('button', { name: 'Cash ₪0.00' }));
    const field = screen.getByLabelText('Cash of Pension in ILS');
    await user.clear(field);
    expect(screen.getByRole('button', { name: 'Save cash' })).toBeDisabled();
    await user.type(field, '1,200.5');
    await user.click(screen.getByRole('button', { name: 'Save cash' }));
    expect(notice()).toHaveTextContent("Pension's cash is now ₪1,200.50 (it was ₪0.00).");
    await waitFor(() => expect(category(savedData(), 'Pension').cashIls).toBe(1200.5));
  });
});

describe('the notice of what was just done', () => {
  const correctVoo = async (user: ReturnType<typeof renderApp>['user']) => {
    await user.click(screen.getByRole('button', { name: 'VOO in Kids' }));
    await user.click(screen.getByRole('button', { name: 'Correct the number of shares' }));
    const field = screen.getByLabelText('Shares of VOO owned by Kids');
    await user.clear(field);
    await user.type(field, '4');
    await user.click(screen.getByRole('button', { name: 'Save shares' }));
  };

  it('takes back a correction, which the history does not list', async () => {
    const { user } = renderApp('portfolio', sample());
    await correctVoo(user);
    expect(notice()).toHaveTextContent("Kids now has 4 VOO (it was 3.5). Its cash didn't change.");
    await waitFor(() => expect(category(savedData(), 'Kids').holdings.VOO).toBe(4));
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(category(savedData(), 'Kids').holdings.VOO).toBe(3.5));
    expect(notice()).toHaveTextContent('Undone: Kids now has 4 VOO (it was 3.5).');
    await user.click(screen.getByRole('button', { name: 'Redo' }));
    await waitFor(() => expect(category(savedData(), 'Kids').holdings.VOO).toBe(4));
    expect(notice()).not.toHaveTextContent('Undone');
  });

  it('is about a price typed since, and takes back only that', async () => {
    const { user } = renderApp('portfolio', sample());
    await correctVoo(user);
    await user.click(screen.getByRole('button', { name: 'VOO in Kids' }));
    await user.click(screen.getByRole('button', { name: 'Change the price' }));
    const field = screen.getByLabelText('Price of VOO in USD');
    await user.clear(field);
    await user.type(field, '56');
    await user.click(screen.getByRole('button', { name: 'Save price' }));
    expect(notice()).toHaveTextContent("VOO's price is now $56.00 (it was $560.00).");
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(savedData().prices.VOO).toEqual(sample().prices.VOO));
    expect(category(savedData(), 'Kids').holdings.VOO).toBe(4);
  });

  it('stays when another copy of the app only saves a new price, and Undo keeps that price', async () => {
    const { user } = renderApp('portfolio', sample());
    await correctVoo(user);
    const other = savedData();
    other.prices.VOO.priceUsd = 600;
    saveFromOtherCopy(other);
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(category(savedData(), 'Kids').holdings.VOO).toBe(3.5));
    expect(savedData().prices.VOO.priceUsd).toBe(600);
  });

  it('goes away when something else changed since, so Undo never takes that back', async () => {
    const { user } = renderApp('portfolio', sample());
    await correctVoo(user);
    const other = savedData();
    other.categories[0].cashIls = 77;
    saveFromOtherCopy(other);
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument();
  });

  it('brings back a deleted category, from its own page', async () => {
    const { user } = renderApp('category/sample-kids', sample());
    await user.click(screen.getByRole('button', { name: 'More…' }));
    await user.click(screen.getByRole('button', { name: 'Delete category' }));
    await user.click(screen.getByRole('button', { name: 'Delete category' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Categories' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /^Kids/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(savedData().categories).toEqual(sample().categories));
  });

  it('goes to the merged category when the one on the page was merged into it', async () => {
    const { user } = renderApp('category/sample-kids', sample());
    await user.click(screen.getByRole('button', { name: 'More…' }));
    await user.click(screen.getByRole('button', { name: 'Merge with another category' }));
    await user.click(screen.getByRole('radio', { name: 'Pension' }));
    await user.click(screen.getByRole('button', { name: 'Merge' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Pension' })).toBeInTheDocument();
    expect(notice()).toHaveTextContent('Kids and Pension were merged into Pension.');
  });
});

describe('the target of a stock', () => {
  it('is changed right at its field, also in a group', async () => {
    const data = sample();
    data.categories[2].targets = [
      { ticker: 'QQQ', percent: 50 },
      { ticker: 'VOO', percent: 30 },
      { ticker: 'GLD', percent: 15, group: 'Safe' },
      { ticker: 'AAPL', percent: 5, group: 'Safe' },
    ];
    const { user } = renderApp('portfolio', data);
    await user.click(screen.getByRole('button', { name: 'VOO in Investments' }));
    await user.click(screen.getByRole('button', { name: 'Change the target' }));
    expect(screen.getByLabelText('Target percent, row 2')).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    // Back where it was opened from, though another dialog took the first one's place.
    expect(screen.getByRole('button', { name: 'VOO in Investments' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'AAPL in Investments' }));
    await user.click(screen.getByRole('button', { name: 'Change the target' }));
    expect(within(screen.getByRole('group', { name: 'Group Safe' })).getByLabelText('Share of the group, row 4')).toHaveFocus();
  });

  it('goes to the others when the stock is no longer bought, and its shares stay', async () => {
    const { user } = renderApp('portfolio', sample());
    await user.click(screen.getByRole('button', { name: 'GLD in Investments' }));
    await user.click(screen.getByRole('button', { name: 'Stop buying it' }));
    const dialog = screen.getByRole('dialog', { name: 'Stop buying GLD?' });
    expect(dialog).toHaveTextContent('Investments keeps its 6 GLD');
    expect(dialog).toHaveTextContent('Its target goes to the others: QQQ 62.50% and VOO 37.50%.');
    await user.click(within(dialog).getByRole('button', { name: 'Stop buying GLD' }));
    expect(notice()).toHaveTextContent('Investments no longer buys GLD, and keeps its 6 GLD.');
    await waitFor(() => expect(category(savedData(), 'Investments').targets.map((t) => t.ticker)).toEqual(['QQQ', 'VOO']));
    expect(category(savedData(), 'Investments').holdings.GLD).toBe(6);
  });
});

describe('stopping to buy a stock of a group', () => {
  it('says that the group keeps its target', async () => {
    const data = sample();
    data.categories[2].targets = [
      { ticker: 'QQQ', percent: 80 },
      { ticker: 'GLD', percent: 15, group: 'Safe' },
      { ticker: 'AAPL', percent: 5, group: 'Safe' },
    ];
    const { user } = renderApp('portfolio', data);
    await user.click(screen.getByRole('button', { name: 'GLD in Investments' }));
    await user.click(screen.getByRole('button', { name: 'Stop buying it' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Safe keeps its target of 20%, for its other stocks.');
    await user.click(screen.getByRole('button', { name: 'Stop buying GLD' }));
    await waitFor(() =>
      expect(category(savedData(), 'Investments').targets).toEqual([
        { ticker: 'QQQ', percent: 80 },
        { ticker: 'AAPL', percent: 20, group: 'Safe' },
      ]),
    );
  });
});

describe('correcting the number of shares', () => {
  it('leads to a purchase, a sale or a move when that is what happened', async () => {
    const { user } = renderApp('portfolio', sample());
    for (const [link, title] of [
      ['Record the purchase', 'Record a purchase for Kids'],
      ['Record the sale', 'Record a sale from Kids'],
      ['Move them', 'Move between categories'],
    ]) {
      await user.click(screen.getByRole('button', { name: 'VOO in Kids' }));
      await user.click(screen.getByRole('button', { name: 'Correct the number of shares' }));
      await user.click(screen.getByRole('button', { name: link }));
      expect(screen.getByRole('dialog', { name: title })).toBeInTheDocument();
      await user.keyboard('{Escape}');
    }
  });
});

describe('removing a stock the category owns, in the editor', () => {
  it('asks first, and can keep the shares and stop buying it', async () => {
    const { user } = renderApp('category/sample-kids', sample());
    await user.click(screen.getByRole('button', { name: 'Edit category' }));
    await user.click(screen.getByRole('button', { name: 'Remove row 2' }));
    const ask = screen.getByRole('group', { name: 'Remove BND?' });
    expect(ask).toHaveTextContent('Kids owns 5 BND.');
    await user.click(within(ask).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('button', { name: 'Remove row 2' })).toHaveFocus();
    // Also when its ticker was typed away first.
    await user.clear(screen.getByLabelText('Ticker, row 2'));
    await user.click(screen.getByRole('button', { name: 'Remove row 2' }));
    await user.click(screen.getByRole('button', { name: 'Keep the shares, stop buying it' }));
    expect(screen.getByLabelText('Ticker, row 2')).toHaveValue('BND');
    await user.click(screen.getByRole('button', { name: 'Scale to 100%' }));
    await user.click(screen.getByRole('button', { name: 'Save category' }));
    await waitFor(() => expect(category(savedData(), 'Kids').targets).toEqual([{ ticker: 'VOO', percent: 100 }]));
    expect(category(savedData(), 'Kids').holdings).toEqual({ VOO: 3.5, BND: 5 });
    expect(notice()).toHaveTextContent('Kids was saved: new targets.');
  });

  it('says which shares went with it when it is removed', async () => {
    const { user } = renderApp('category/sample-kids', sample());
    await user.click(screen.getByRole('button', { name: 'Edit category' }));
    await user.click(screen.getByRole('button', { name: 'Remove row 2' }));
    await user.click(screen.getByRole('button', { name: 'Remove it and its shares' }));
    await user.click(screen.getByRole('button', { name: 'Scale to 100%' }));
    await user.click(screen.getByRole('button', { name: 'Save category' }));
    expect(notice()).toHaveTextContent('Kids was saved: new targets and 0 BND (it was 5).');
  });

  it('refuses to save a new stock with neither a target nor shares, instead of dropping it', async () => {
    const { user } = renderApp('category/sample-kids', sample());
    await user.click(screen.getByRole('button', { name: 'Edit category' }));
    await user.click(screen.getByRole('button', { name: '+ Add stock' }));
    await user.type(screen.getByLabelText('Ticker, row 3'), 'GLD');
    await user.click(screen.getByRole('button', { name: 'Save category' }));
    expect(screen.getByText('Set a target or the shares owned, or remove it (×).')).toBeInTheDocument();
  });
});
