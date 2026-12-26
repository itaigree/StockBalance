import type { PriceQuote, Settings } from '../types';
import { DEFAULT_TIMEOUT_MS, defaultFetch, getJson, mapLimit, pick, positiveNumber, type FetchFn } from './http';

export interface FetchPricesResult {
  /** Successfully fetched quotes by ticker. */
  quotes: Record<string, PriceQuote>;
  /** Human-readable reason per ticker that could not be fetched. */
  failures: Record<string, string>;
  /**
   * Failed tickers a price source said it doesn't know ('missing') or lists only in another currency
   * ('notUsd'), as opposed to a source that couldn't be reached or asked.
   */
  unknown: Record<string, UnknownTicker>;
  setup: PriceSetup;
}

export type UnknownTicker = 'missing' | 'notUsd';

/**
 * What the user has to set up before prices can come at all: 'missing' = there is nothing to ask here (a
 * hosted copy with no price forwarder and no Finnhub key), 'rejected' = Finnhub refused the key.
 */
export type PriceSetup = 'missing' | 'rejected' | null;

/** The settings that say where prices come from, as one text to compare. */
export function priceSource(s: Settings): string {
  return JSON.stringify([s.priceProvider, s.finnhubApiKey.trim(), s.yahooProxyUrl.trim()]);
}

const CONCURRENCY = 4;
const YAHOO_UNAVAILABLE =
  "Couldn't reach Yahoo (Yahoo prices need the app running on your computer with npm start, or a price forwarder set in Settings).";
const KEY_REJECTED = 'Finnhub rejected the API key.';
const NOT_ON_PLAN = "Finnhub doesn't give this stock's price on your plan.";
const FORWARDER_UNAVAILABLE = "Couldn't reach your price forwarder; check its address in Settings.";

/** A price, or why there is none: `unknown` when the source says so, `temporary` when it may work later. */
type One = { price: number } | { error: string; unknown?: UnknownTicker; temporary?: boolean };

/**
 * URL of the Yahoo chart API: through the user's price forwarder when one is set, otherwise
 * through the local dev-server proxy (see vite.config.ts).
 */
export function yahooChartUrl(symbol: string, proxyUrl = ''): string {
  const base = proxyUrl.trim().replace(/\/+$/, '') || '/api/yahoo';
  return `${base}/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`;
}

/**
 * Fetch current USD prices. Provider order per settings.priceProvider (see docs/CALCULATION.md):
 * 'auto' = Yahoo via local proxy, then Finnhub (if a key is set) for the tickers still missing;
 * 'yahoo' / 'finnhub' = only that one; 'manual' = fetch nothing (every ticker is a failure with a
 * "manual prices" reason). Never throws; per-ticker failures go to `failures`. Requests run with
 * limited concurrency and a timeout.
 */
export async function fetchPrices(
  tickers: string[],
  settings: Settings,
  fetchImpl: FetchFn = defaultFetch,
  now: () => Date = () => new Date(),
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<FetchPricesResult> {
  const list = [...new Set(tickers.map((t) => t.trim().toUpperCase()).filter(Boolean))];
  const quotes: Record<string, PriceQuote> = {};
  const failures: Record<string, string> = {};
  const unknown: Record<string, UnknownTicker> = {};
  if (list.length === 0) return { quotes, failures, unknown, setup: null };

  const provider = settings.priceProvider;
  if (provider === 'manual') {
    for (const t of list) failures[t] = 'Prices are set to manual in Settings.';
    return { quotes, failures, unknown, setup: null };
  }

  const key = settings.finnhubApiKey.trim();
  let missing = list;
  const reasons: Record<string, string[]> = {};
  /** Tickers Yahoo couldn't answer for now (timeout, limits, its own errors). */
  const yahooLater = new Set<string>();
  const record = (results: One[], tickersDone: string[], source: PriceQuote['source']) => {
    const stillMissing: string[] = [];
    results.forEach((r, i) => {
      const t = tickersDone[i];
      if ('price' in r) quotes[t] = { priceUsd: r.price, asOf: now().toISOString(), source };
      else {
        (reasons[t] ??= []).push(r.error);
        if (source === 'yahoo' && r.temporary) yahooLater.add(t);
        // The first source's word counts (Yahoo's "lists it in GBp" says more than Finnhub's
        // "unknown"); Finnhub, which covers only US stocks, doesn't decide for a Yahoo that
        // couldn't answer for now.
        if (r.unknown && !unknown[t] && !(source === 'finnhub' && yahooLater.has(t))) unknown[t] = r.unknown;
        stillMissing.push(t);
      }
    });
    return stillMissing;
  };

  if (provider === 'auto' || provider === 'yahoo') {
    missing = record(await yahooPrices(missing, settings.yahooProxyUrl, fetchImpl, timeoutMs), missing, 'yahoo');
  }
  if (provider === 'finnhub' || (provider === 'auto' && key && missing.length > 0)) {
    if (!key) {
      for (const t of missing) (reasons[t] ??= []).push('Set a Finnhub API key in Settings.');
    } else {
      // Finnhub's price has no currency, so a stock Yahoo says isn't in dollars isn't asked there.
      const notUsd = missing.filter((t) => unknown[t] === 'notUsd');
      const ask = missing.filter((t) => unknown[t] !== 'notUsd');
      missing = [...notUsd, ...record(await finnhubPrices(ask, key, fetchImpl, timeoutMs), ask, 'finnhub')];
    }
  }

  const noYahoo = (t: string) => (reasons[t] ?? []).includes(YAHOO_UNAVAILABLE);
  for (const t of missing) {
    // With a key, Yahoo not being there is as expected: only what Finnhub said matters.
    const said = (reasons[t] ?? []).filter((r, _, all) => r !== YAHOO_UNAVAILABLE || all.length === 1);
    if (provider === 'auto' && noYahoo(t)) {
      if (!key) said.push('Add a free Finnhub API key in Settings, or enter the price yourself.');
      else if (said.includes(NOT_ON_PLAN) || unknown[t]) said.push('Stocks outside the US need a price forwarder (see Settings).');
    }
    failures[t] = said.join(' ') || 'Unknown error.';
  }
  const setup: PriceSetup = missing.some((t) => reasons[t]?.includes(KEY_REJECTED))
    ? 'rejected'
    : missing.length > 0 && (provider === 'yahoo' || !key) && missing.every((t) => provider === 'finnhub' || noYahoo(t))
      ? 'missing'
      : null;
  return { quotes, failures, unknown, setup };
}

/**
 * Yahoo symbols use "-" for US share classes (BRK.B → BRK-B) but keep "." for exchange suffixes
 * (MXWO.L is London).
 */
export function yahooSymbol(ticker: string): string {
  return ticker.replace(/\.([ABC])$/, '-$1');
}

async function yahooOne(
  ticker: string,
  proxyUrl: string,
  fetchImpl: FetchFn,
  timeoutMs: number,
): Promise<One & { unavailable?: boolean }> {
  const r = await getJson(fetchImpl, yahooChartUrl(yahooSymbol(ticker), proxyUrl), timeoutMs);
  // The proxy or forwarder is there, but Yahoo is refusing for a while: say so, and keep trying the others.
  if (r.status === 429) return { error: 'Yahoo is limiting requests; try again in a few minutes.', temporary: true };
  const yahooProblem = r.status !== undefined && r.status >= 500;
  if (!r.ok) {
    if (r.kind === 'timeout') return { error: "Yahoo didn't answer in time.", temporary: true };
    if (yahooProblem) return { error: `Yahoo had a problem (HTTP ${r.status}); try again later.`, temporary: true };
    return { error: unavailableMessage(proxyUrl), unavailable: true };
  }
  const error = pick(r.json, 'chart', 'error');
  if (error) {
    if (yahooProblem) return { error: `Yahoo had a problem (HTTP ${r.status}); try again later.`, temporary: true };
    const description = pick(error, 'description');
    // Only "Not Found" says Yahoo doesn't know the symbol (it answers other refusals the same way).
    const notFound = r.status === 404 || pick(error, 'code') === 'Not Found';
    return {
      error: `Yahoo: ${typeof description === 'string' && description ? description : 'unknown symbol'}.`,
      ...(notFound ? { unknown: 'missing' as const } : {}),
    };
  }
  const meta = pick(r.json, 'chart', 'result', 0, 'meta');
  if (meta === undefined) return { error: `Yahoo answered with an unexpected response (HTTP ${r.status}).` };
  const currency = pick(meta, 'currency');
  if (typeof currency === 'string' && currency.toUpperCase() !== 'USD') {
    return { error: `Yahoo lists this stock in ${currency}; only USD stocks are supported.`, unknown: 'notUsd' };
  }
  const price = positiveNumber(pick(meta, 'regularMarketPrice'));
  return price !== null ? { price } : { error: 'Yahoo returned no price.' };
}

function unavailableMessage(proxyUrl: string): string {
  return proxyUrl.trim() ? FORWARDER_UNAVAILABLE : YAHOO_UNAVAILABLE;
}

async function yahooPrices(tickers: string[], proxyUrl: string, fetchImpl: FetchFn, timeoutMs: number): Promise<One[]> {
  if (tickers.length === 0) return [];
  // Try one first: if the proxy isn't there (static hosting), don't send the rest.
  const first = await yahooOne(tickers[0], proxyUrl, fetchImpl, timeoutMs);
  if ('unavailable' in first && first.unavailable) return tickers.map(() => ({ error: unavailableMessage(proxyUrl) }));
  const rest = await mapLimit(tickers.slice(1), CONCURRENCY, (t) => yahooOne(t, proxyUrl, fetchImpl, timeoutMs));
  return [first, ...rest].map((r) =>
    'price' in r
      ? { price: r.price }
      : { error: r.error, ...(r.unknown ? { unknown: r.unknown } : {}), ...(r.temporary ? { temporary: true } : {}) },
  );
}

async function finnhubPrices(tickers: string[], key: string, fetchImpl: FetchFn, timeoutMs: number): Promise<One[]> {
  let keyRejected = false;
  return mapLimit(tickers, CONCURRENCY, async (t): Promise<One> => {
    if (keyRejected) return { error: KEY_REJECTED };
    const url = `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(t)}&token=${encodeURIComponent(key)}`;
    const r = await getJson(fetchImpl, url, timeoutMs);
    // 401 means the key is wrong, so the other tickers would fail too; 403 is Finnhub refusing one
    // symbol that the plan doesn't cover (e.g. non-US listings on the free plan).
    if (!r.ok && r.kind === 'timeout') return { error: "Finnhub didn't answer in time.", temporary: true };
    const status = r.status;
    if (status === 401) {
      keyRejected = true;
      return { error: KEY_REJECTED };
    }
    if (status === 403) return { error: NOT_ON_PLAN };
    if (status === 429) return { error: 'Finnhub rate limit reached; try again in a minute.', temporary: true };
    if (!r.ok) return { error: "Couldn't reach Finnhub." };
    const apiError = pick(r.json, 'error');
    if (typeof apiError === 'string') return { error: `Finnhub: ${apiError}` };
    const price = positiveNumber(pick(r.json, 'c'));
    return price !== null ? { price } : { error: "Finnhub doesn't know this symbol.", unknown: 'missing' };
  });
}
