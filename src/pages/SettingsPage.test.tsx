import { StrictMode } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../App';
import { AppStateProvider } from '../state/AppState';
import { describe, expect, it, vi } from 'vitest';
import { serializeBackup } from '../data/backup';
import { YAHOO_CSV } from '../data/importCsv.fixture';
import { renderApp, sample, saveFromOtherCopy, savedData } from '../test-utils';

const download = vi.hoisted(() => vi.fn());
const coffee = vi.hoisted(() => ({ COFFEE_URL: '', COFFEE_QR: 'M4 4.5h7' }));
vi.mock('../lib/coffee', () => coffee);
vi.mock('../data/backup', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../data/backup')>()),
  downloadBackup: download,
}));

describe('SettingsPage', () => {
  it('changes the price source and the Finnhub key', async () => {
    const { user } = renderApp('settings', sample());
    await user.click(screen.getByRole('radio', { name: /^Finnhub/ }));
    await user.type(screen.getByLabelText('Finnhub API key'), 'abc123');
    await waitFor(() => expect(savedData().settings).toMatchObject({ priceProvider: 'finnhub', finnhubApiKey: 'abc123' }));
  });

  it('saves valid purchase defaults and rejects invalid ones', async () => {
    const { user } = renderApp('settings', sample());
    await user.type(screen.getByLabelText(/Minimum order/), '250');
    await user.click(screen.getByLabelText(/whole shares/));
    const max = screen.getByLabelText(/Max different stocks/);
    await user.type(max, '0');
    expect(screen.getByText('A whole number, 1 or more.')).toBeInTheDocument();
    await waitFor(() => expect(savedData().settings).toMatchObject({ minOrderUsd: 250, wholeShares: false, maxTickersPerPurchase: null }));
    await user.clear(max);
    await user.type(max, '3');
    await waitFor(() => expect(savedData().settings.maxTickersPerPurchase).toBe(3));
  });

  it('sets how each category’s money is spent', async () => {
    const { user } = renderApp('settings', sample());
    expect(screen.getByRole('radio', { name: /Balance all stocks/ })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: /Fewest orders/ }));
    await waitFor(() => expect(savedData().settings.buyStrategy).toBe('fewest'));
  });

  it('has a coffee button only when there is a payment link: the link itself on a phone, a QR code on a computer', async () => {
    const none = renderApp('settings', sample());
    expect(screen.queryByText('Buy me a coffee!')).not.toBeInTheDocument();
    none.unmount();
    coffee.COFFEE_URL = 'https://www.bitpay.co.il/app/me/example';

    const computer = renderApp('settings', sample());
    expect(screen.queryByRole('link', { name: 'Buy me a coffee!' })).not.toBeInTheDocument();
    const code = screen.getByLabelText('QR code for paying with bit');
    expect(code).not.toBeVisible();
    await computer.user.click(screen.getByText('Buy me a coffee!'));
    expect(code).toBeVisible();
    computer.unmount();

    const browser = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 16) Mobile');
    renderApp('settings', sample());
    expect(screen.getByRole('link', { name: 'Buy me a coffee!' })).toHaveAttribute('href', 'https://www.bitpay.co.il/app/me/example');
    expect(screen.queryByLabelText('QR code for paying with bit')).not.toBeInTheDocument();
    browser.mockRestore();
    coffee.COFFEE_URL = '';
  });

  it('downloads a backup', async () => {
    const data = sample();
    const { user } = renderApp('settings', data);
    await user.click(screen.getByRole('button', { name: 'Download backup' }));
    expect(download).toHaveBeenCalledWith(data);
  });

  it('restores a backup after confirmation and rejects bad files', async () => {
    const { user } = renderApp('settings');
    const input = screen.getByLabelText('Backup file to restore');
    await user.upload(input, new File(['nope'], 'bad.json', { type: 'application/json' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("This file can't be restored: This is not a StockBalance backup.");

    await user.upload(input, new File([serializeBackup(sample())], 'good.json', { type: 'application/json' }));
    expect(await screen.findByText(/3 categories and 0 recorded purchases/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Replace my data' }));
    await waitFor(() => expect(savedData().categories).toHaveLength(3));
  });

  it('gives focus back to the button that opened a dialog', async () => {
    const { user } = renderApp('settings', sample());
    const open = screen.getByRole('button', { name: 'Delete all data' });
    await user.click(open);
    expect(screen.getByLabelText('Type DELETE to confirm')).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(open).toHaveFocus();
  });

  it('puts focus on the dialog’s first field also when React runs effects twice (development)', async () => {
    const user = userEvent.setup();
    window.location.hash = '#/settings';
    render(
      <StrictMode>
        <AppStateProvider initialData={sample()}>
          <App />
        </AppStateProvider>
      </StrictMode>,
    );
    await user.click(screen.getByRole('button', { name: 'Delete all data' }));
    expect(screen.getByLabelText('Type DELETE to confirm')).toHaveFocus();
  });

  it('starts the delete confirmation empty every time', async () => {
    const { user } = renderApp('settings', sample());
    await user.click(screen.getByRole('button', { name: 'Delete all data' }));
    await user.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Delete all data' }));
    expect(screen.getByLabelText('Type DELETE to confirm')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Delete everything' })).toBeDisabled();
  });

  it('deletes everything only after typing DELETE', async () => {
    const invest = renderApp('invest', sample());
    await invest.user.type(screen.getByLabelText('Amount to invest in ILS'), '10000');
    invest.unmount();
    const { user } = renderApp('settings', sample());
    await user.click(screen.getByRole('button', { name: 'Delete all data' }));
    const confirm = screen.getByRole('button', { name: 'Delete everything' });
    expect(confirm).toBeDisabled();
    await user.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE');
    await user.click(confirm);
    await waitFor(() => expect(savedData().categories).toEqual([]));
    // Also what was typed on the Invest page.
    expect(Object.keys(window.localStorage).filter((k) => k.includes('invest'))).toEqual([]);
  });
});

describe('purchase defaults that cannot be read', () => {
  it('keeps the saved minimum, limit and fee, and says why', async () => {
    const data = sample();
    data.settings = { ...data.settings, minOrderUsd: 100, maxTickersPerPurchase: 2, fxFeePercent: 0.3 };
    const { user, unmount } = renderApp('settings', data);
    const saved = () => {
      const s = savedData().settings;
      return [s.minOrderUsd, s.maxTickersPerPurchase, s.fxFeePercent];
    };
    const type = async (label: RegExp, text: string) => {
      const field = screen.getByLabelText(label);
      await user.clear(field);
      await user.click(field);
      await user.paste(text);
      await user.tab();
      return field;
    };
    // Something readable first, so there is saved data to compare with.
    await type(/Minimum order/, '150');
    await waitFor(() => expect(saved()).toEqual([150, 2, 0.3]));
    // Pasted over the old text, as a whole.
    for (const [label, text] of [[/Minimum order/, '250,5'], [/Max different stocks/, '3,'], [/conversion fee/, '0,250']] as const) {
      const field = screen.getByLabelText<HTMLInputElement>(label);
      await user.tripleClick(field);
      await user.paste(text);
      await user.tab();
      expect(field).toHaveValue(text);
      expect(field).toBeInvalid();
    }
    expect(screen.getAllByText(/Not a number: use digits/)).toHaveLength(3);
    expect(saved()).toEqual([150, 2, 0.3]);

    const fee = await type(/conversion fee/, '250');
    expect(fee).toHaveValue('250');
    expect(screen.getByText('Between 0 and 100.')).toBeInTheDocument();
    expect(saved()[2]).toBe(0.3);
    await type(/conversion fee/, '0.25');
    await waitFor(() => expect(saved()[2]).toBe(0.25));

    // Really empty still means no minimum and no limit.
    await user.clear(screen.getByLabelText(/Minimum order/));
    await user.clear(screen.getByLabelText(/Max different stocks/));
    await waitFor(() => expect(saved()).toEqual([0, null, 0.25]));
    expect(screen.queryByText(/Not a number/)).not.toBeInTheDocument();
    unmount();
  });
});

describe('import holdings', () => {
  it('lets each portfolio go to an existing or a new category', async () => {
    const { user } = renderApp('settings', sample());
    await user.upload(screen.getByLabelText('Yahoo Finance CSV file to import'), new File([YAHOO_CSV], 'p.csv', { type: 'text/csv' }));
    // Defaults: same name → that category; otherwise a new one named after the portfolio.
    const pensionSelect = await screen.findByLabelText('Put Pension into');
    expect(pensionSelect).toHaveValue('sample-pension');
    expect(screen.getByLabelText('Put My Portfolio into')).toHaveValue('__new');
    expect(screen.getByLabelText('Name of the new category for My Portfolio')).toHaveValue('My Portfolio');

    // Send "My Portfolio" into the existing Investments category instead.
    await user.selectOptions(screen.getByLabelText('Put My Portfolio into'), 'sample-investments');
    // And the pension portfolio into a new category, which needs a free name.
    await user.selectOptions(pensionSelect, '__new');
    expect(screen.getByText('Give the new category a name.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Import' })).toBeDisabled();
    await user.type(screen.getByLabelText('Name of the new category for Pension'), 'Kids');
    expect(screen.getByText(/A category with this name exists/)).toBeInTheDocument();
    await user.clear(screen.getByLabelText('Name of the new category for Pension'));
    await user.type(screen.getByLabelText('Name of the new category for Pension'), 'Old pension');
    await user.click(screen.getByRole('button', { name: 'Import' }));

    await waitFor(() => {
      const cats = savedData().categories;
      expect(cats.find((c) => c.name === 'Investments')!.holdings).toEqual({ 'MXWO.L': 3, VT: 12.5 });
      expect(cats.find((c) => c.name === 'Investments')!.targets.length).toBeGreaterThan(0);
      expect(cats.find((c) => c.name === 'Old pension')!.holdings).toEqual({ VTI: 5 });
      expect(cats.find((c) => c.name === 'Pension')!.holdings).toEqual(sample().categories[0].holdings);
    });
  });
});

describe('price forwarder', () => {
  it('shows a test result only for the address that was tested', async () => {
    let answer: ((r: Response) => void) | undefined;
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))));
    try {
      const { user } = renderApp('settings', sample());
      const address = screen.getByLabelText('Price forwarder address');
      await user.type(address, 'https://good.example.workers.dev');
      await user.click(screen.getByRole('button', { name: 'Test' }));
      await user.type(address, '-typo');
      await act(async () => {
        const body = { chart: { result: [{ meta: { currency: 'USD', regularMarketPrice: 575.3 } }], error: null } };
        answer!(new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } }));
        await new Promise((r) => setTimeout(r, 0));
      });
      expect(screen.queryByText(/Works: VOO/)).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Test' })).toBeEnabled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('shows only the newest test, also when an older one of the same address answers late', async () => {
    const answers: ((r: Response) => void)[] = [];
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => answers.push(resolve))));
    const yahoo = (price: number) =>
      new Response(JSON.stringify({ chart: { result: [{ meta: { currency: 'USD', regularMarketPrice: price } }], error: null } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    try {
      const { user } = renderApp('settings', sample());
      const address = screen.getByLabelText('Price forwarder address');
      await user.type(address, 'https://a.example.workers.dev');
      await user.click(screen.getByRole('button', { name: 'Test' }));
      await user.clear(address);
      await user.type(address, 'https://b.example.workers.dev');
      await user.click(screen.getByRole('button', { name: 'Test' }));
      await user.clear(address);
      await user.type(address, 'https://a.example.workers.dev');
      await user.click(screen.getByRole('button', { name: 'Test' }));
      await act(async () => {
        answers[0](yahoo(1));
        await new Promise((r) => setTimeout(r, 0));
      });
      expect(screen.getByRole('button', { name: 'Testing…' })).toBeInTheDocument();
      expect(screen.queryByText(/^Works: VOO/)).not.toBeInTheDocument();
      await act(async () => {
        answers[2](yahoo(575.3));
        await new Promise((r) => setTimeout(r, 0));
      });
      expect(screen.getByText('Works: VOO is $575.30.')).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('does not show a test result once the address changed in another copy', async () => {
    const data = sample();
    data.settings = { ...data.settings, yahooProxyUrl: 'https://good.example.workers.dev' };
    const { user } = renderApp('settings', data);
    await user.click(screen.getByRole('button', { name: 'Test' }));
    expect(await screen.findByText(/Couldn't reach your price forwarder/)).toBeInTheDocument();
    const other = sample();
    other.settings = { ...other.settings, yahooProxyUrl: 'https://other.example.workers.dev' };
    saveFromOtherCopy(other);
    expect(screen.queryByText(/Couldn't reach your price forwarder/)).not.toBeInTheDocument();
  });

  it('saves the address and tests it', async () => {
    const { user } = renderApp('settings', sample());
    await user.type(screen.getByLabelText('Price forwarder address'), 'https://fwd.example.workers.dev');
    await waitFor(() => expect(savedData().settings.yahooProxyUrl).toBe('https://fwd.example.workers.dev'));
    await user.click(screen.getByRole('button', { name: 'Test' }));
    // Tests have no network, so the forwarder can't be reached.
    expect(await screen.findByText(/Couldn't reach your price forwarder/)).toBeInTheDocument();
  });
});
