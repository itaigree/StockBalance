import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AppData } from '../types';
import { renderApp, sample, savedData } from '../test-utils';

const category = (data: AppData, name: string) => data.categories.find((c) => c.name === name)!;
/** The number of shares of a stock in a category's table, which is pressed to correct it. */
const sharesButton = (region: string, ticker: string) => {
  const table = within(screen.getByRole('region', { name: region })).getByRole('columnheader', { name: 'Shares' }).closest('table')!;
  const row = within(table)
    .getAllByRole('row')
    .find((r) => r.querySelector('.ticker')?.textContent === ticker)!;
  return within(row).getByTitle('Correct the number of shares, or record a sale');
};

describe('correcting the number of shares', () => {
  it('changes only the number: no cash moves and nothing is recorded', async () => {
    const { user } = renderApp('portfolio', sample());
    await user.click(sharesButton('Kids', 'VOO'));
    const dialog = screen.getByRole('dialog', { name: 'VOO in Kids' });
    expect(dialog).toHaveTextContent("Kids's cash stays ₪250.00");
    const field = within(dialog).getByLabelText('Shares of VOO owned by Kids');
    expect(field).toHaveValue('3.5');
    await user.clear(field);
    expect(within(dialog).getByRole('button', { name: 'Save shares' })).toBeDisabled();
    await user.type(field, '5.25');
    await user.click(within(dialog).getByRole('button', { name: 'Save shares' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(category(savedData(), 'Kids').holdings).toEqual({ VOO: 5.25, BND: 5 }));
    const { cashIls } = category(savedData(), 'Kids');
    expect(cashIls).toBe(250);
    expect(savedData().transactions).toEqual([]);
  });

  it('removes a stock set to 0, and refuses what is not a number', async () => {
    const { user } = renderApp('category/sample-investments', sample());
    await user.click(sharesButton('Stocks now and target', 'AAPL'));
    const field = screen.getByLabelText('Shares of AAPL owned by Investments');
    await user.clear(field);
    await user.type(field, '0,5');
    expect(screen.getByRole('button', { name: 'Save shares' })).toBeDisabled();
    await user.clear(field);
    await user.type(field, '0');
    await user.click(screen.getByRole('button', { name: 'Save shares' }));
    await waitFor(() => expect(category(savedData(), 'Investments').holdings).toEqual({ QQQ: 8, VOO: 4, GLD: 6 }));
  });
});

describe('recording a sale', () => {
  it('takes the shares from the categories chosen and adds the money to their cash', async () => {
    const { user } = renderApp('portfolio', sample());
    await user.click(screen.getByRole('button', { name: 'I sold shares' }));
    const dialog = screen.getByRole('dialog', { name: 'Record a sale' });
    const record = within(dialog).getByRole('button', { name: 'Record sale' });
    expect(record).toBeDisabled();
    await user.selectOptions(within(dialog).getByLabelText('Stock'), 'VOO');
    await user.type(within(dialog).getByLabelText('Shares of VOO sold from Pension'), '2.5');
    await user.click(within(dialog).getByRole('button', { name: 'All 3.5 shares of Kids' }));
    // 6 × $560 at 3.7
    expect(dialog).toHaveTextContent('₪12,432.00 will be added to cash (Pension ₪5,180.00, Kids ₪7,252.00)');
    await user.click(record);

    await waitFor(() => expect(savedData().transactions).toHaveLength(1));
    const saved = savedData();
    expect(category(saved, 'Pension')).toMatchObject({ holdings: { VOO: 37.5 }, cashIls: 5180 });
    expect(category(saved, 'Kids')).toMatchObject({ holdings: { BND: 5 }, cashIls: 7502 });
    expect(category(saved, 'Kids').holdings.VOO).toBeUndefined();
    expect(category(saved, 'Investments').holdings.VOO).toBe(4);
    expect(saved.transactions[0]).toMatchObject({ kind: 'sale', orders: [{ ticker: 'VOO', shares: 6, priceUsd: 560 }] });
  });

  it('adds what was really received when tax was taken off', async () => {
    const { user } = renderApp('category/sample-kids', sample());
    await user.click(sharesButton('Stocks now and target', 'VOO'));
    await user.click(screen.getByRole('button', { name: 'Record the sale' }));
    const dialog = screen.getByRole('dialog', { name: 'Record a sale from Kids' });
    expect(within(dialog).getByLabelText('Shares of VOO sold from Kids')).toHaveFocus();
    await user.type(within(dialog).getByLabelText('Shares of VOO sold from Kids'), '1');
    const received = within(dialog).getByLabelText('Money received in ILS');
    expect(received).toHaveAttribute('placeholder', '2,072.00');
    await user.type(received, '1,9');
    expect(within(dialog).getByRole('button', { name: 'Record sale' })).toBeDisabled();
    await user.clear(received);
    await user.type(received, '1900');
    expect(dialog).toHaveTextContent("₪1,900.00 will be added to Kids's cash");
    await user.click(within(dialog).getByRole('button', { name: 'Record sale' }));
    await waitFor(() => expect(category(savedData(), 'Kids')).toMatchObject({ holdings: { VOO: 2.5 }, cashIls: 2150 }));

    // On the category's page: in its sales, not among its purchases.
    expect(screen.getByRole('region', { name: 'Kids sales' })).toHaveTextContent('1 VOO at $560.00');
    expect(screen.getByText('No purchases recorded for Kids yet.')).toBeInTheDocument();
  });

  it('refuses more shares than there are, and warns about a part of a share', async () => {
    const { user } = renderApp('category/sample-kids', sample());
    await user.click(screen.getByRole('button', { name: 'I sold shares' }));
    const dialog = screen.getByRole('dialog');
    await user.selectOptions(within(dialog).getByLabelText('Stock'), 'VOO');
    const field = within(dialog).getByLabelText('Shares of VOO sold from Kids');
    await user.type(field, '4');
    expect(dialog).toHaveTextContent('Only 3.5 here.');
    expect(within(dialog).getByRole('button', { name: 'Record sale' })).toBeDisabled();
    await user.clear(field);
    await user.type(field, '1.5');
    expect(dialog).toHaveTextContent("That's 1.5 shares in all, and your broker trades whole shares.");
    expect(within(dialog).getByRole('button', { name: 'Record sale' })).toBeEnabled();
  });

  it('is listed with the purchases, and undoing it gives the shares back', async () => {
    const data = sample();
    const { user } = renderApp('portfolio', data);
    await user.click(screen.getByRole('button', { name: 'I sold shares' }));
    await user.selectOptions(screen.getByLabelText('Stock'), 'GLD');
    await user.click(screen.getByRole('button', { name: 'All 6 shares of Investments' }));
    await user.click(screen.getByRole('button', { name: 'Record sale' }));
    await waitFor(() => expect(category(savedData(), 'Investments').cashIls).toBe(6660));

    await user.click(screen.getByText('All purchases and sales'));
    const card = screen.getByRole('article', { name: /^Sale on/ });
    expect(card).toHaveTextContent('$1,800.00 · ₪6,660.00 added to cash');
    await user.click(within(card).getByRole('button', { name: 'Undo' }));
    await user.click(screen.getByRole('button', { name: 'Undo sale' }));
    await waitFor(() => expect(savedData().transactions).toEqual([]));
    expect(category(savedData(), 'Investments')).toMatchObject({ holdings: data.categories[2].holdings, cashIls: 0 });
  });

  it('is not offered when nothing is owned', () => {
    const data = sample();
    data.categories = data.categories.map((c) => ({ ...c, holdings: {} }));
    renderApp('portfolio', data);
    expect(screen.queryByRole('button', { name: 'I sold shares' })).not.toBeInTheDocument();
  });
});
