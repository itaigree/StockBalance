import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { emptyData } from '../data/schema';
import { AppStateProvider } from '../state/AppState';
import { renderApp, sample, savedData, saveFromOtherCopy } from '../test-utils';
import type { AppData } from '../types';

const PRICES: Record<string, number> = { VOO: 575.3, BND: 72.9 };
/** What Finnhub was asked, as "ticker key". */
let asked: string[];
/** Finnhub answers once this is done. */
let answers: Promise<void>;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** A hosted copy: no local price service; Finnhub takes only the key "good"; the exchange rate comes in. */
function hosted() {
  asked = [];
  answers = Promise.resolve();
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.includes('finnhub.io')) {
      const q = new URL(url).searchParams;
      asked.push(`${q.get('symbol')} ${q.get('token')}`);
      await answers;
      if (q.get('token') !== 'good') return json({ error: 'Invalid API key.' }, 401);
      return json({ c: PRICES[q.get('symbol')!] ?? 0 });
    }
    if (url.includes('frankfurter')) return json({ base: 'USD', rates: { ILS: 3.65 } });
    return new Response('<html></html>', { status: 404, headers: { 'content-type': 'text/html' } });
  });
}

/** Finnhub keeps its answers until the returned function is called. */
function holdAnswers(): () => void {
  let release!: () => void;
  answers = new Promise((r) => (release = r));
  return release;
}

/** Two targets, one of them owned, and no prices: what a first category typed on a phone leaves. */
function firstCategory(settings: Partial<AppData['settings']> = {}): AppData {
  const d = emptyData();
  return {
    ...d,
    settings: { ...d.settings, ...settings },
    categories: [
      {
        id: 'pension',
        name: 'Pension',
        color: '#2563eb',
        targets: [
          { ticker: 'VOO', percent: 80 },
          { ticker: 'BND', percent: 20 },
        ],
        holdings: { VOO: 32 },
        cashIls: 0,
        contribution: { kind: 'remainder' },
      },
    ],
  };
}

/** The app as it opens: from what is saved, asking for prices by itself. */
async function openApp(route: string, data: AppData) {
  window.localStorage.setItem('stockbalance:data', JSON.stringify(data));
  window.location.hash = `#/${route}`;
  render(
    <AppStateProvider>
      <App />
    </AppStateProvider>,
  );
  return userEvent.setup();
}

const summary = () => screen.getByRole('region', { name: 'Summary' });

beforeEach(hosted);
afterEach(() => vi.unstubAllGlobals());

describe('setting prices up on a hosted copy', () => {
  it('asks for a price key as the step after the first category', async () => {
    const user = await openApp('categories', firstCategory());
    expect(await screen.findByRole('heading', { name: 'Get prices for your stocks' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'finnhub.io' })).toHaveAttribute('href', 'https://finnhub.io/register');
    expect(screen.queryByText(/npm start/)).not.toBeInTheDocument();

    // A key that is refused is said at the field, and can be corrected there.
    await user.type(screen.getByLabelText('Finnhub API key'), 'bad');
    await user.click(screen.getByRole('button', { name: 'Get prices' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Finnhub didn't accept the price key. Check it and try again.");
    expect(screen.getByLabelText('Finnhub API key')).toHaveAccessibleDescription(/didn't accept the price key/);
    expect(screen.getByLabelText('Finnhub API key')).toBeInvalid();
    // The same key once more: said again as a new answer, not left standing meanwhile.
    const release = holdAnswers();
    await user.click(screen.getByRole('button', { name: 'Get prices' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    release();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await user.clear(screen.getByLabelText('Finnhub API key'));
    await user.type(screen.getByLabelText('Finnhub API key'), 'good{Enter}');
    const done = await screen.findByText(/Prices are set up/);
    expect(done).toHaveFocus();
    expect(screen.queryByRole('heading', { name: 'Get prices for your stocks' })).not.toBeInTheDocument();
    expect(savedData().settings).toMatchObject({ finnhubApiKey: 'good', priceProvider: 'auto' });
    expect(savedData().prices.VOO).toMatchObject({ priceUsd: 575.3, source: 'finnhub' });
    expect(asked.filter((a) => a.endsWith('good')).sort()).toEqual(['BND good', 'VOO good']);
  });

  it('lets the prices be typed instead, one stock after the other', async () => {
    const user = await openApp('categories', firstCategory());
    await user.click(await screen.findByRole('button', { name: "I'll type prices myself" }));
    await user.type(screen.getByLabelText('Price of BND in USD'), '73{Enter}');
    expect(screen.getByLabelText('Price of VOO in USD')).toHaveFocus();
    expect(screen.getByText('It stays until you change it.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Price of VOO in USD'), '575{Enter}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Categories' })).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('You type the prices yourself now.');
    await waitFor(() => expect(savedData().settings.priceProvider).toBe('manual'));
    expect(savedData().prices).toMatchObject({ BND: { priceUsd: 73 }, VOO: { priceUsd: 575 } });
  });

  it('keeps the prices typed by hand when the source given up on answers late', async () => {
    const release = holdAnswers();
    const user = await openApp('categories', firstCategory());
    await user.type(await screen.findByLabelText('Finnhub API key'), 'good{Enter}');
    await waitFor(() => expect(asked).toHaveLength(2));
    await user.click(screen.getByRole('button', { name: "I'll type prices myself" }));
    await user.type(screen.getByLabelText('Price of BND in USD'), '73{Enter}');
    release();
    await user.type(screen.getByLabelText('Price of VOO in USD'), '575{Enter}');
    await user.click(screen.getByRole('link', { name: 'Invest' }));
    expect(await screen.findByRole('button', { name: 'Refresh rate' })).toBeEnabled();
    expect(savedData().prices).toMatchObject({ BND: { priceUsd: 73, source: 'manual' }, VOO: { priceUsd: 575, source: 'manual' } });
  });

  it('asks a source again when its answer came while another one was chosen', async () => {
    const release = holdAnswers();
    const user = await openApp('settings', firstCategory({ finnhubApiKey: 'good' }));
    await waitFor(() => expect(asked).toHaveLength(2));
    await user.click(screen.getByRole('radio', { name: /Manual/ }));
    release();
    await waitFor(() => expect(savedData().fx?.usdIls).toBe(3.65));
    expect(savedData().prices).toEqual({});
    await user.click(screen.getByRole('radio', { name: /Automatic/ }));
    await user.click(screen.getByRole('link', { name: 'Portfolio' }));
    await waitFor(() => expect(summary()).toHaveTextContent('₪67,195'));
  });

  it('says it once on the Portfolio page, whatever the number of stocks', async () => {
    const user = await openApp('portfolio', firstCategory());
    expect(await within(summary()).findByText("Prices aren't set up here yet.")).toBeInTheDocument();
    expect(screen.getAllByText(/Prices aren't set up here/)).toHaveLength(1);
    expect(screen.queryByText(/npm start|couldn't be fetched/)).not.toBeInTheDocument();
    expect(summary()).toHaveTextContent("VOO has no price, so the value of 32 shares isn't known.");

    await user.click(within(summary()).getByRole('button', { name: 'Add a free price key' }));
    expect(screen.getByLabelText('Finnhub API key')).toHaveFocus();
    await user.type(screen.getByLabelText('Finnhub API key'), 'good{Enter}');
    expect(await within(summary()).findByText(/Prices are set up/)).toBeInTheDocument();
    expect(summary()).toHaveTextContent('₪67,195'); // 32 × $575.30 × 3.65
  });

  it('says under the field that a key was refused, and before that in its place', async () => {
    const data = firstCategory({ finnhubApiKey: 'old' });
    data.prices = { BND: { priceUsd: 73, asOf: new Date(Date.now() - 3 * 86_400_000).toISOString(), source: 'finnhub' } };
    const user = await openApp('portfolio', data);
    expect(await within(summary()).findByText(/didn't accept the price key/)).toHaveClass('error-text');
    // The reason is right there, so there is nothing more to see in the Prices section.
    expect(summary()).toHaveTextContent("The total uses prices from 3 days ago, since updating didn't work.");
    expect(within(summary()).queryByRole('button', { name: 'See why' })).not.toBeInTheDocument();

    await user.click(within(summary()).getByRole('button', { name: 'Change the key' }));
    expect(within(summary()).getAllByText(/didn't accept the price key/)).toHaveLength(1);
    const field = screen.getByLabelText('Finnhub API key');
    expect(field).toHaveAccessibleDescription(/didn't accept the price key/);
    await user.clear(field);
    await user.type(field, 'bad{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent(/didn't accept the price key/);
  });

  it('says that prices which are there do not update', async () => {
    const data = sample();
    const at = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    for (const q of Object.values(data.prices)) q.asOf = at(3);
    data.prices.GLD = { priceUsd: 300, asOf: at(9), source: 'manual' };
    for (const t of Object.keys(data.prices)) if (t !== 'GLD') data.prices[t].source = 'finnhub';
    const user = await openApp('portfolio', data);
    const market = screen.getByRole('region', { name: 'Market data' });
    expect(await within(market).findByText(/Prices aren't set up here, so they don't update by themselves/)).toBeInTheDocument();
    // The total says how old it is (a price typed by hand is as old as it is meant to be), and leads there.
    expect(summary()).toHaveTextContent("The total uses prices from 3 days ago, since updating didn't work.");
    await user.click(within(summary()).getByRole('button', { name: 'See why' }));
    expect(market.querySelector('details')).toHaveAttribute('open');
    expect(market.querySelector('summary')).toHaveFocus();
    expect(within(summary()).queryByRole('button', { name: 'Add a free price key' })).not.toBeInTheDocument();
  });

  it('asks again with a key pasted in Settings, once Settings is left', async () => {
    const user = await openApp('settings', firstCategory());
    await waitFor(() => expect(savedData().fx?.usdIls).toBe(3.65));
    await user.type(screen.getByLabelText('Finnhub API key'), 'good');
    expect(asked).toEqual([]);
    await user.click(screen.getByRole('link', { name: 'Portfolio' }));
    await waitFor(() => expect(summary()).toHaveTextContent('₪67,195'));
    expect(screen.queryByText(/Prices aren't set up/)).not.toBeInTheDocument();
  });

  it('leaves a source chosen in another window to that window, also while its key is typed', async () => {
    await openApp('portfolio', firstCategory());
    expect(await within(summary()).findByText("Prices aren't set up here yet.")).toBeInTheDocument();
    await waitFor(() => expect(savedData().fx?.usdIls).toBe(3.65));
    const typed = (finnhubApiKey: string) => ({ ...savedData(), settings: { ...savedData().settings, finnhubApiKey } });
    for (const key of ['g', 'go', 'goo', 'good']) {
      saveFromOtherCopy(typed(key));
      // Whatever this window would ask or save by itself gets its turn.
      await act(() => new Promise((r) => setTimeout(r, 5)));
    }
    expect(asked).toEqual([]);
    expect(savedData().settings.finnhubApiKey).toBe('good');
    // What was missing for the source before says nothing about the new one.
    expect(screen.queryByText(/Prices aren't set up here|npm start/)).not.toBeInTheDocument();

    // The other window asked, and its prices come with the data.
    const asOf = new Date().toISOString();
    saveFromOtherCopy({
      ...typed('good'),
      prices: { VOO: { priceUsd: 575.3, asOf, source: 'finnhub' }, BND: { priceUsd: 72.9, asOf, source: 'finnhub' } },
    });
    expect(summary()).toHaveTextContent('₪67,195');
    expect(asked).toEqual([]);
  });

  it('does not save over a key typed in another window when its own answer comes late', async () => {
    const release = holdAnswers();
    await openApp('portfolio', firstCategory({ finnhubApiKey: 'good', priceProvider: 'finnhub' }));
    await waitFor(() => expect(asked).toHaveLength(2));
    await waitFor(() => expect(savedData()).not.toBeNull());
    const other = savedData();
    saveFromOtherCopy({ ...other, settings: { ...other.settings, finnhubApiKey: 'good2' } });
    release();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Refresh prices', hidden: true })).toBeEnabled());
    expect(savedData().settings.finnhubApiKey).toBe('good2');
    expect(savedData().prices).toEqual({});
    expect(asked).toEqual(['BND good', 'VOO good']);
  });

  it('gives a reason once for all the stocks it stopped', async () => {
    const data = firstCategory({ finnhubApiKey: 'good' });
    data.categories[0].targets.push({ ticker: 'MXWO.L', percent: 0 }, { ticker: 'SHEL.L', percent: 0 });
    await openApp('portfolio', data);
    const market = screen.getByRole('region', { name: 'Market data' });
    expect(await within(market).findByText("2 couldn't be fetched")).toBeInTheDocument();
    const reasons = within(market).getAllByRole('listitem', { hidden: true });
    expect(reasons.map((r) => r.textContent)).toEqual([
      "MXWO.L and SHEL.L: Finnhub doesn't know this symbol. Stocks outside the US need a price forwarder (see Settings).",
    ]);
  });
});

describe('the price key in Settings', () => {
  it('says when the chosen price source leaves it unused', async () => {
    const data = sample();
    data.settings = { ...data.settings, finnhubApiKey: 'k', priceProvider: 'manual' };
    const { user } = renderApp('settings', data);
    expect(screen.getByText(/This key isn't used now/)).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /Automatic/ }));
    expect(screen.queryByText(/This key isn't used now/)).not.toBeInTheDocument();
  });
});
