import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderApp, sample, savedData } from '../test-utils';

describe('PortfolioPage', () => {
  it('welcomes a new user and can load sample data', async () => {
    const { user } = renderApp('portfolio');
    expect(screen.getByRole('heading', { name: 'Welcome to StockBalance' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Load sample data' }));
    expect(screen.getByRole('heading', { name: 'Pension' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Kids' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Investments' })).toBeInTheDocument();
    await waitFor(() => expect(savedData().categories).toHaveLength(3));
  });

  it('keeps listing past purchases when every category was deleted', async () => {
    const data = sample();
    data.categories = [];
    data.transactions = [{ id: 't', date: '2026-10-01T12:00:00.000Z', usdIls: 3.7, fxFeePercent: 0, orders: [], allocations: [], cash: [] }];
    const { user } = renderApp('portfolio', data);
    expect(screen.queryByRole('heading', { name: 'Welcome to StockBalance' })).not.toBeInTheDocument();
    expect(screen.getByText(/There are no categories now/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'History and undo' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'All purchases and sales' })).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(1);
  });

  it('keeps the user’s settings when loading the sample on the welcome page', async () => {
    const data = sample();
    data.categories = [];
    data.settings = { ...data.settings, finnhubApiKey: 'my-key', fxFeePercent: 0.5 };
    const { user } = renderApp('portfolio', data);
    await user.click(screen.getByRole('button', { name: 'Load sample data' }));
    await waitFor(() => expect(savedData().settings).toMatchObject({ finnhubApiKey: 'my-key', fxFeePercent: 0.5 }));
  });

  it('shows each category against its targets', () => {
    renderApp('portfolio', sample());
    const pension = screen.getByRole('region', { name: 'Pension' });
    const voo = within(pension).getByText('VOO').closest('tr')!;
    // 40 × $560 = $22,400 of $36,530 → 61.3% vs a 60% target.
    expect(within(voo).getByText('$22,400.00')).toBeInTheDocument();
    expect(within(voo).getByText('61.3%')).toBeInTheDocument();
    expect(within(voo).getByText('1.3 over')).toBeInTheDocument();
    const investments = screen.getByRole('region', { name: 'Investments' });
    expect(within(investments).getByText('kept')).toBeInTheDocument();
  });

  it('says for each category whether it is on target', () => {
    const data = sample();
    renderApp('portfolio', data);
    const line = (name: string) => screen.getByRole('region', { name }).querySelector('.on-target');
    // 60 × $73 = $4,380 of $36,530 → 12.0% vs 15%; VOO 1.3 and VXUS 1.7 over are close enough.
    expect(line('Pension')).toHaveTextContent(/^Short of BND \(3\.0\)$/);
    expect(line('Kids')).toHaveTextContent(/^Short of BND \(4\.3\)$/);
    expect(line('Investments')).toHaveTextContent(/^Short of VOO \(6\.\d\) and QQQ \(\d\.\d\)$/);

    // Only what is short is marked in the table; a stock kept without a target is compared with nothing.
    const investments = within(screen.getByRole('region', { name: 'Investments' }));
    const last = (t: string) => [...investments.getByText(t, { selector: 'td .ticker' }).closest('tr')!.cells].at(-1)!;
    expect(last('VOO')).toHaveTextContent(/^6\.\d under$/);
    expect(last('VOO')).toHaveClass('warn-text');
    expect(last('AAPL')).toHaveTextContent('—');
    const kidsVoo = [...within(screen.getByRole('region', { name: 'Kids' })).getByText('VOO', { selector: 'td .ticker' }).closest('tr')!.cells].at(-1)!;
    expect(kidsVoo).toHaveTextContent('4.3 over');
    expect(kidsVoo).not.toHaveClass('warn-text');
    expect(document.querySelector('.positions .bad-text')).toBeNull();
  });

  it('compares nothing in a category that owns nothing yet, or has no targets', () => {
    const data = sample();
    data.categories[1].holdings = {};
    data.categories[2].targets = [];
    renderApp('portfolio', data);
    const kids = screen.getByRole('region', { name: 'Kids' });
    expect(kids).toHaveTextContent('Nothing bought yet');
    expect(kids).not.toHaveTextContent('under');
    expect(screen.getByRole('region', { name: 'Investments' }).querySelector('.on-target')).toBeNull();
  });

  it('adds up shares of the same stock across categories in the broker view', async () => {
    const { user } = renderApp('portfolio', sample());
    await user.click(screen.getByText('Broker view'));
    const row = screen
      .getAllByRole('row')
      .find((r) => r.closest('.broker-view') && within(r).queryByText('VOO'))!;
    expect(within(row).getByText('47.5')).toBeInTheDocument(); // 40 + 3.5 + 4
  });

  it('lets the user type a price by hand', async () => {
    const { user } = renderApp('portfolio', sample());
    const pension = screen.getByRole('region', { name: 'Pension' });
    await user.click(within(pension).getByRole('button', { name: 'VXUS in Pension' }));
    await user.click(screen.getByRole('button', { name: 'Change the price' }));
    const input = screen.getByLabelText('Price of VXUS in USD');
    await user.clear(input);
    await user.type(input, '70');
    await user.click(screen.getByRole('button', { name: 'Save price' }));
    expect(within(pension).getByText('$70.00', { selector: 'td' })).toHaveTextContent('$70.00manual');
    await waitFor(() => expect(savedData().prices.VXUS).toMatchObject({ priceUsd: 70, source: 'manual' }));
  });

  it('flags missing prices', async () => {
    const data = sample();
    delete data.prices.GLD;
    renderApp('portfolio', data);
    expect(screen.getByText(/1 missing \(GLD\)/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Enter price' }).length).toBeGreaterThan(0);
  });

  it('says a total is only part of the value while a stock has no price, and lets the price be typed there', async () => {
    const data = sample();
    delete data.prices.VOO;
    const { user } = renderApp('portfolio', data);
    const summary = screen.getByRole('region', { name: 'Summary' });
    // Without VOO: 150 × $65 + 65 × $73 + 8 × $550 + 6 × $300 + 5 × $230 = $21,845.
    expect(summary).toHaveTextContent('At least ₪81,077');
    expect(summary).toHaveTextContent('In stocks at least $21,845');
    expect(summary).toHaveTextContent('VOO has no price, so 47.5 shares are not counted.');
    // The categories' parts of the whole aren't known either.
    expect(within(summary).queryByRole('img', { name: /Share of each category/ })).not.toBeInTheDocument();
    const pension = screen.getByRole('region', { name: 'Pension' });
    expect(pension).toHaveTextContent('Stocks at least $14,130.00');
    expect(document.querySelector('.broker-view tfoot')).toHaveTextContent('at least $21,845.00');

    await user.click(within(summary).getByRole('button', { name: 'Enter price of VOO' }));
    await user.type(screen.getByLabelText('Price of VOO in USD'), '560');
    await user.click(screen.getByRole('button', { name: 'Save price' }));
    expect(summary).toHaveTextContent('₪179,497');
    expect(summary).not.toHaveTextContent(/at least/i);
    expect(within(summary).getByRole('img', { name: /Share of each category/ })).toBeInTheDocument();
    // The button is gone with the note: the keyboard goes on from the page's title.
    expect(screen.getByRole('heading', { level: 1, name: 'Portfolio' })).toHaveFocus();
  });

  it('opens with one total and what it is made of', () => {
    renderApp('portfolio', sample());
    const summary = screen.getByRole('region', { name: 'Summary' });
    expect([...summary.querySelectorAll('.big-number')].map((n) => n.textContent)).toEqual(['₪179,497']);
    expect(summary).toHaveTextContent(/In stocks \$48,445\s*Not invested yet ₪250/);
  });

  it('asks for the exchange rate where the total misses it', async () => {
    const data = sample();
    data.fx = null;
    const { user } = renderApp('portfolio', data);
    const summary = screen.getByRole('region', { name: 'Summary' });
    expect(summary.querySelector('.big-number')).toHaveTextContent('$48,445 + ₪250');
    expect(summary).toHaveTextContent('Enter the USD/ILS rate to see one total in shekels:');
    await user.type(within(summary).getByLabelText('USD/ILS rate'), '3.7{Enter}');
    expect(summary.querySelector('.big-number')).toHaveTextContent('₪179,497');
    expect(within(summary).queryByLabelText('USD/ILS rate')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Portfolio' })).toHaveFocus();
  });

  it('shows no total at all while no stock has a price', () => {
    const data = sample();
    data.prices = {};
    renderApp('portfolio', data);
    const summary = screen.getByRole('region', { name: 'Summary' });
    expect(summary.querySelector('.big-number')).toHaveTextContent('—');
    expect(summary).toHaveTextContent('In stocks —');
    expect(summary).not.toHaveTextContent('₪0');
    expect(summary).toHaveTextContent("have no price, so the value of your shares isn't known.");
    expect(summary).toHaveTextContent('VOO, VXUS, BND and 3 more');
    expect(screen.getByRole('region', { name: 'Pension' })).toHaveTextContent('Stocks —');
  });

  it('compares nothing with the targets in a category where a stock it owns has no price', () => {
    const data = sample();
    delete data.prices.VXUS;
    renderApp('portfolio', data);
    const pension = screen.getByRole('region', { name: 'Pension' });
    expect(pension).toHaveTextContent('Enter a price for VXUS to compare with your targets.');
    expect(pension.querySelector('.on-target')).toBeNull();
    // Now and "vs target" are the first and the last of the last three columns.
    for (const t of ['VOO', 'VXUS', 'BND']) {
      const cells = [...within(pension).getByText(t, { selector: 'td .ticker' }).closest('tr')!.cells].map((c) => c.textContent);
      expect([cells.at(-3), cells.at(-1)]).toEqual([expect.stringMatching(/^—/), '—']);
    }
    // Kids owns no VXUS: nothing changes there.
    const kids = screen.getByRole('region', { name: 'Kids' });
    expect(kids).not.toHaveTextContent('Enter a price for');
    expect(within(kids).getByText('84.3%')).toBeInTheDocument();
  });

  it('counts a target without a price that nobody owns yet as 0%', () => {
    const data = sample();
    data.categories[1].targets = [
      { ticker: 'VOO', percent: 60 },
      { ticker: 'BND', percent: 20 },
      { ticker: 'SCHD', percent: 20 },
    ];
    renderApp('portfolio', data);
    const kids = screen.getByRole('region', { name: 'Kids' });
    const row = within(kids).getByText('SCHD', { selector: 'td .ticker' }).closest('tr')!;
    expect(within(row).getByText('0.0%')).toBeInTheDocument();
    expect(within(row).getByText('20.0 under')).toBeInTheDocument();
    expect(kids).toHaveTextContent('Short of SCHD (20.0) and BND (4.3)');
    expect(screen.getByRole('region', { name: 'Summary' })).not.toHaveTextContent(/at least/i);
  });

  it('shows a group of stocks with its combined weight', () => {
    const data = sample();
    data.categories[2] = {
      ...data.categories[2],
      targets: [
        { ticker: 'QQQ', percent: 50 },
        { ticker: 'VOO', percent: 30 },
        { ticker: 'GLD', percent: 10, group: 'Safe' },
        { ticker: 'AAPL', percent: 10, group: 'Safe' },
      ],
    };
    renderApp('portfolio', data);
    const investments = screen.getByRole('region', { name: 'Investments' });
    const row = within(investments).getByText('Safe').closest('tr')!;
    // GLD 6 × $300 + AAPL 5 × $230 = $2,950 → 20% target.
    expect(within(row).getByText('$2,950.00')).toBeInTheDocument();
    expect(within(row).getByText('20.0%')).toBeInTheDocument();
  });
});

