import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AppData } from '../types';
import { renderApp, sample, savedData } from '../test-utils';

const category = (data: AppData, name: string) => data.categories.find((c) => c.name === name)!;

describe('recording a purchase made without the plan', () => {
  it('adds the shares, and asks where the money came from only when there is cash', async () => {
    const { user } = renderApp('portfolio', sample());
    await user.click(screen.getByRole('button', { name: 'I bought shares' }));
    const dialog = screen.getByRole('dialog', { name: 'Record a purchase' });
    const record = within(dialog).getByRole('button', { name: 'Record purchase' });
    expect(dialog).toHaveTextContent('Choose the stock you bought.');
    await user.selectOptions(within(dialog).getByLabelText('Stock'), 'VOO');
    expect(within(dialog).getByLabelText('Price per share paid in USD')).toHaveValue('560.00');
    await user.type(within(dialog).getByLabelText('Shares of VOO bought for Pension'), '2');
    expect(within(dialog).queryByText('Where did the money come from?')).not.toBeInTheDocument();
    // 2 × $560 at 3.7: Pension has no cash, so it was new money.
    expect(dialog).toHaveTextContent('2 VOO for $1,120.00 at 3.7000: ₪4,144.00, paid with new money.');

    await user.type(within(dialog).getByLabelText('Shares of VOO bought for Kids'), '1');
    expect(within(dialog).getByText('Where did the money come from?')).toBeInTheDocument();
    expect(dialog).toHaveTextContent('Choose where the money came from.');
    expect(record).toBeDisabled();
    await user.click(within(dialog).getByRole('radio', { name: /^Cash that was waiting/ }));
    expect(dialog).toHaveTextContent("paid with ₪250.00 of Kids's cash and ₪5,966.00 of new money.");
    await user.click(record);

    await waitFor(() => expect(savedData().transactions).toHaveLength(1));
    const saved = savedData();
    expect(category(saved, 'Pension')).toMatchObject({ holdings: { VOO: 42 }, cashIls: 0 });
    expect(category(saved, 'Kids')).toMatchObject({ holdings: { VOO: 4.5 }, cashIls: 0 });
    expect(category(saved, 'Investments')).toEqual(category(sample(), 'Investments'));
    expect(saved.transactions[0].orders).toEqual([{ ticker: 'VOO', shares: 3, priceUsd: 560 }]);

    // What was done is said, and taken back whole.
    const notice = screen.getByText('Purchase recorded: 3 VOO for Pension and Kids, ₪6,216.00.').closest<HTMLElement>('[role=status]')!;
    await user.click(within(notice).getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(savedData().transactions).toEqual([]));
    expect(savedData().categories).toEqual(sample().categories);
  });

  it('leaves the cash alone when it was new money', async () => {
    const { user } = renderApp('category/sample-kids', sample());
    await user.click(screen.getByRole('button', { name: 'I bought shares' }));
    const dialog = screen.getByRole('dialog', { name: 'Record a purchase for Kids' });
    await user.selectOptions(within(dialog).getByLabelText('Stock'), 'BND');
    await user.type(within(dialog).getByLabelText('Shares of BND bought for Kids'), '3');
    await user.click(within(dialog).getByRole('radio', { name: /^New money/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Record purchase' }));
    await waitFor(() => expect(category(savedData(), 'Kids')).toMatchObject({ holdings: { BND: 8 }, cashIls: 250 }));
  });

  it('takes a stock the categories do not have, and keeps it out of the targets', async () => {
    const data = sample();
    data.settings.priceProvider = 'manual';
    const { user } = renderApp('portfolio', data);
    await user.click(screen.getByRole('button', { name: 'I bought shares' }));
    const dialog = screen.getByRole('dialog');
    await user.selectOptions(within(dialog).getByLabelText('Stock'), 'Another stock…');
    await user.type(within(dialog).getByLabelText('Its ticker'), 'nvda');
    await user.type(within(dialog).getByLabelText('Shares of NVDA bought for Pension'), '2');
    expect(dialog).toHaveTextContent('Enter the price you paid.');
    await user.type(within(dialog).getByLabelText('Price per share paid in USD'), '180');
    await user.click(within(dialog).getByRole('button', { name: 'Record purchase' }));
    await waitFor(() => expect(category(savedData(), 'Pension').holdings.NVDA).toBe(2));
    expect(category(savedData(), 'Pension').targets).toEqual(category(sample(), 'Pension').targets);
  });

  it('points to the orders waiting on the Invest page, which are recorded there', async () => {
    const { user, unmount } = renderApp('invest', sample());
    await user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    unmount();
    const { user: later } = renderApp('portfolio', sample());
    await later.click(screen.getByRole('button', { name: 'I bought shares' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('You have orders waiting on the Invest page.');
    await later.click(screen.getByRole('button', { name: 'record them there' }));
    expect(await screen.findByRole('button', { name: 'I made a purchase' })).toBeInTheDocument();
  });
});
