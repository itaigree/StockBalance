import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import type { AppData, Category, FxQuote, Id, PriceQuote, Settings, Transaction } from '../types';
import { applyTransaction, revertTransaction } from '../engine';
import { loadData, saveData, STORAGE_KEY } from '../data/storage';

/** Written when a copy of the app starts over with other data (restore, sample, delete all). */
const STARTED_OVER_KEY = 'stockbalance:started-over';
import { parseAppData } from '../data/schema';
import { fetchPrices, priceSource, type PriceSetup } from '../data/prices';
import { fetchUsdIls } from '../data/fx';

/** What is owned and how it got there: what a recorded change touches, and what undoing it puts back. */
export type Books = Pick<AppData, 'categories' | 'transactions'>;

export type Action =
  | { type: 'replace'; data: AppData }
  | { type: 'setBooks'; books: Partial<Books> }
  | { type: 'upsertCategory'; category: Category }
  | { type: 'deleteCategory'; id: Id }
  | { type: 'moveCategory'; id: Id; delta: -1 | 1 }
  | { type: 'setPrices'; quotes: Record<string, PriceQuote> }
  | { type: 'setManualPrice'; ticker: string; priceUsd: number; asOf: string }
  | { type: 'setFx'; fx: FxQuote | null }
  | { type: 'updateSettings'; patch: Partial<Settings> }
  | { type: 'recordTransaction'; tx: Transaction }
  | { type: 'undoTransaction'; id: Id };

/** The changes that touch only what is owned, so they can be undone whole. */
export type BooksAction = Extract<
  Action,
  { type: 'setBooks' | 'upsertCategory' | 'deleteCategory' | 'recordTransaction' | 'undoTransaction' }
>;

export function reducer(state: AppData, action: Action): AppData {
  switch (action.type) {
    case 'replace':
      return action.data;
    case 'setBooks':
      return { ...state, ...action.books };
    case 'upsertCategory': {
      const exists = state.categories.some((c) => c.id === action.category.id);
      const categories = exists
        ? state.categories.map((c) => (c.id === action.category.id ? action.category : c))
        : [...state.categories, action.category];
      return { ...state, categories };
    }
    case 'deleteCategory':
      return { ...state, categories: state.categories.filter((c) => c.id !== action.id) };
    case 'moveCategory': {
      const i = state.categories.findIndex((c) => c.id === action.id);
      const j = i + action.delta;
      if (i < 0 || j < 0 || j >= state.categories.length) return state;
      const categories = [...state.categories];
      [categories[i], categories[j]] = [categories[j], categories[i]];
      return { ...state, categories };
    }
    case 'setPrices':
      return { ...state, prices: { ...state.prices, ...action.quotes } };
    case 'setManualPrice':
      return {
        ...state,
        prices: { ...state.prices, [action.ticker]: { priceUsd: action.priceUsd, asOf: action.asOf, source: 'manual' } },
      };
    case 'setFx':
      return { ...state, fx: action.fx };
    case 'updateSettings':
      return { ...state, settings: { ...state.settings, ...action.patch } };
    case 'recordTransaction':
      return {
        ...state,
        categories: applyTransaction(state.categories, action.tx),
        transactions: [...state.transactions, action.tx],
      };
    case 'undoTransaction': {
      const tx = state.transactions.find((t) => t.id === action.id);
      if (!tx) return state;
      return {
        ...state,
        categories: revertTransaction(state.categories, tx),
        transactions: state.transactions.filter((t) => t !== tx),
      };
    }
  }
}

export interface MarketStatus {
  loading: boolean;
  /** ISO time of the last finished refresh (this session). */
  lastRun: string | null;
  /** Per-ticker reasons from the last refresh. */
  priceFailures: Record<string, string>;
  /** What has to be set up before prices can come, as the last refresh found. */
  priceSetup: PriceSetup;
  /** Another price source was chosen in this copy of the app, and it hasn't been asked yet. */
  sourceChanged: boolean;
  fxError: string | null;
}

/** The last change to what is owned, said on every page until the next one, with a way back. */
export interface Notice {
  text: string;
  /** What to put back on Undo; null when there is nothing to undo (it was just undone). */
  before: Books | null;
}

export interface AppActions {
  /**
   * Make a change to what is owned (shares, cash, categories, purchases, sales) and say what was done,
   * with Undo: for everything a person does from a dialog that then closes.
   */
  change(text: string, action: BooksAction): void;
  /** Take back the change the notice is about. */
  undoChange(): void;
  dismissNotice(): void;
  /** Replace the data with an edited version of it (merge, split, import). */
  replaceData(data: AppData): void;
  /**
   * Replace everything with data from elsewhere (a backup, the sample, or nothing): prices and the
   * exchange rate are fetched again for it.
   */
  startOver(data: AppData): void;
  upsertCategory(category: Category): void;
  moveCategory(id: Id, delta: -1 | 1): void;
  setManualPrice(ticker: string, priceUsd: number): void;
  /** Prices found elsewhere (e.g. checking a stock that is added). */
  addPrices(quotes: Record<string, PriceQuote>): void;
  setManualFx(usdIls: number): void;
  updateSettings(patch: Partial<Settings>): void;
  recordTransaction(tx: Transaction): void;
  /** Fetch prices for every held/target ticker (or the given ones) and the USD/ILS rate. */
  refreshMarket(tickers?: string[]): Promise<void>;
}

export interface AppContextValue {
  data: AppData;
  actions: AppActions;
  market: MarketStatus;
  notice: Notice | null;
  /** Problem loading saved data (shown once as a banner). */
  loadError: string | null;
  /** Problem saving data (e.g. storage full or disabled). */
  saveError: string | null;
}

const AppContext = createContext<AppContextValue | null>(null);

/** Every ticker that is held or targeted by any category, sorted. */
export function allTickers(categories: Category[]): string[] {
  const set = new Set<string>();
  for (const c of categories) {
    for (const t of c.targets) set.add(t.ticker);
    for (const [t, shares] of Object.entries(c.holdings)) if (shares !== 0) set.add(t);
  }
  return [...set].sort();
}

/** Held and target stocks that have no price. */
export function missingPrices(data: AppData): string[] {
  return allTickers(data.categories).filter((t) => !(data.prices[t]?.priceUsd > 0));
}

/** ticker → USD price, only for valid (finite, positive) prices. */
export function priceMap(prices: Record<string, PriceQuote>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [t, q] of Object.entries(prices)) if (Number.isFinite(q.priceUsd) && q.priceUsd > 0) out[t] = q.priceUsd;
  return out;
}

/** `source`: the price source asked last; one chosen in another copy counts as asked, since that copy asks it. */
type LastMarket = Omit<MarketStatus, 'sourceChanged'> & { source: string | null };

/** The status once `source` is the one asked: what went wrong with another source says nothing about it. */
function asking(m: LastMarket, source: string): LastMarket {
  return m.source === source ? m : { ...m, source, priceSetup: null, priceFailures: {} };
}

export function AppStateProvider({ children, initialData }: { children: ReactNode; initialData?: AppData }) {
  const [initial] = useState(() => (initialData ? { data: initialData } : loadData()));
  const [data, dispatch] = useReducer(reducer, initial.data);
  const [loadError, setLoadError] = useState<string | null>(initial.error ?? null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastMarket, setMarket] = useState<LastMarket>({
    loading: false,
    lastRun: null,
    priceFailures: {},
    priceSetup: null,
    source: null,
    fxError: null,
  });

  const dataRef = useRef(data);
  dataRef.current = data;

  /** The last change and what the data was right after it: once anything else changed, it is old news. */
  const [lastChange, setLastChange] = useState<(Notice & { after: Books }) | null>(null);
  const lastChangeRef = useRef(lastChange);
  lastChangeRef.current = lastChange;
  const stillLast = (c: typeof lastChange, d: AppData) =>
    c !== null && c.after.categories === d.categories && c.after.transactions === d.transactions;

  // Persist every change (except data that just came from storage, which is already saved).
  const fromStorage = useRef<AppData | null>(null);
  /** Data a start-over put in place: other copies are told once it is saved. */
  const startedOver = useRef<AppData | null>(null);
  useEffect(() => {
    if (data === fromStorage.current) return;
    const error = saveData(data).error ?? null;
    setSaveError(error);
    if (data === startedOver.current && !error) {
      startedOver.current = null;
      // The data alone may not change (e.g. deleting what was already empty), so say it.
      try {
        window.localStorage.setItem(STARTED_OVER_KEY, new Date().toISOString());
      } catch {
        // Only used for the "couldn't be read" message.
      }
    }
  }, [data]);

  // Another copy of the app (another tab, or the installed app) saved newer data: take it, so this
  // copy doesn't later save its older data over it.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STARTED_OVER_KEY) setLoadError(null);
      if (e.key !== STORAGE_KEY || e.newValue === null) return;
      let json: unknown;
      try {
        json = JSON.parse(e.newValue);
      } catch {
        return;
      }
      const parsed = parseAppData(json);
      if (!parsed.ok) return;
      fromStorage.current = parsed.data;
      // What is saved can be read now (e.g. a backup restored in the other copy).
      setLoadError(null);
      // A price source chosen there (maybe a key still being typed) is that copy's to ask, and the prices
      // come from it with the data. Asking here too would save older data over what is being typed.
      const source = priceSource(parsed.data.settings);
      if (source !== priceSource(dataRef.current.settings)) setMarket((m) => (m.source === null ? m : asking(m, source)));
      // Known at once, for an answer that arrives before this is drawn.
      dataRef.current = parsed.data;
      dispatch({ type: 'replace', data: parsed.data });
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  /** Tickers already requested this session, so failing ones aren't retried on every change. */
  const requested = useRef(new Set<string>());
  const refreshedOnce = useRef(false);
  /** Bumped by `startOver`, so the refresh below runs even when the stocks are the same. */
  const [generation, setGeneration] = useState(0);
  const inFlight = useRef(0);

  const refreshMarket = useCallback(async (tickers?: string[]) => {
    refreshedOnce.current = true;
    const current = dataRef.current;
    // With manual prices only the exchange rate is fetched.
    const list = current.settings.priceProvider === 'manual' ? [] : (tickers ?? allTickers(current.categories));
    const source = priceSource(current.settings);
    for (const t of list) requested.current.add(t);
    inFlight.current++;
    setMarket((m) => ({ ...asking(m, source), loading: true }));
    const [priceResult, fxResult] = await Promise.all([
      fetchPrices(list, current.settings),
      // Pricing some tickers (stocks just added) leaves the exchange rate alone, e.g. one typed by hand.
      tickers ? Promise.resolve(null) : fetchUsdIls(current.settings),
    ]);
    inFlight.current--;
    // Another source was chosen meanwhile (e.g. typing the prices): this one's late answer no longer
    // counts, or it would replace what was typed.
    const late = source !== priceSource(dataRef.current.settings);
    if (!late && Object.keys(priceResult.quotes).length > 0) dispatch({ type: 'setPrices', quotes: priceResult.quotes });
    if (fxResult && 'quote' in fxResult) dispatch({ type: 'setFx', fx: fxResult.quote });
    setMarket((m) => {
      const loading = inFlight.current > 0;
      const fxError = fxResult === null ? m.fxError : 'error' in fxResult ? fxResult.error : null;
      // Going back to a source whose answer didn't count asks it again.
      if (late) return { ...m, source: m.source === source ? '' : m.source, loading, fxError };
      const manual = current.settings.priceProvider === 'manual';
      // A refresh of some tickers only replaces what is known about those tickers.
      const failures = tickers && !manual ? { ...m.priceFailures } : {};
      for (const t of list) delete failures[t];
      return {
        ...m,
        loading,
        lastRun: new Date().toISOString(),
        priceFailures: { ...failures, ...priceResult.failures },
        priceSetup: list.length > 0 || manual ? priceResult.setup : m.priceSetup,
        fxError,
      };
    });
  }, []);

  // Refresh everything once at start-up (as soon as there is something to price), and fetch prices
  // for stocks added later that have none yet.
  const tickersKey = allTickers(data.categories).join(',');
  useEffect(() => {
    if (initialData) return;
    const d = dataRef.current;
    if (d.categories.length === 0) return;
    if (!refreshedOnce.current) {
      void refreshMarket();
      return;
    }
    if (d.settings.priceProvider === 'manual') return;
    const missing = allTickers(d.categories).filter((t) => !(d.prices[t]?.priceUsd > 0) && !requested.current.has(t));
    if (missing.length > 0) void refreshMarket(missing);
  }, [tickersKey, generation, refreshMarket, initialData]);

  const actions = useMemo<AppActions>(
    () => ({
      change: (text, action) => {
        const { categories, transactions } = dataRef.current;
        dataRef.current = reducer(dataRef.current, action);
        const after = { categories: dataRef.current.categories, transactions: dataRef.current.transactions };
        dispatch({ type: 'setBooks', books: after });
        setLastChange({ text, before: { categories, transactions }, after });
      },
      undoChange: () => {
        const last = lastChangeRef.current;
        if (!last?.before || !stillLast(last, dataRef.current)) return;
        dataRef.current = { ...dataRef.current, ...last.before };
        dispatch({ type: 'setBooks', books: last.before });
        setLastChange({ text: 'Undone. Everything is as it was before.', before: null, after: last.before });
      },
      dismissNotice: () => setLastChange(null),
      replaceData: (d) => dispatch({ type: 'replace', data: d }),
      startOver: (d) => {
        // New data: fetch everything again (prices and the exchange rate) once it has stocks.
        requested.current.clear();
        refreshedOnce.current = false;
        // Restoring a backup or starting anew is what the "couldn't be read" message asks for; other
        // copies are told once the new data is saved.
        setLoadError(null);
        setMarket((m) => ({ ...m, source: null, priceSetup: null }));
        startedOver.current = d;
        dispatch({ type: 'replace', data: d });
        setGeneration((g) => g + 1);
      },
      upsertCategory: (category) => dispatch({ type: 'upsertCategory', category }),
      moveCategory: (id, delta) => dispatch({ type: 'moveCategory', id, delta }),
      addPrices: (quotes) => dispatch({ type: 'setPrices', quotes }),
      setManualPrice: (ticker, priceUsd) =>
        dispatch({ type: 'setManualPrice', ticker, priceUsd, asOf: new Date().toISOString() }),
      setManualFx: (usdIls) =>
        dispatch({ type: 'setFx', fx: { usdIls, asOf: new Date().toISOString(), source: 'manual' } }),
      updateSettings: (patch) => dispatch({ type: 'updateSettings', patch }),
      recordTransaction: (tx) => dispatch({ type: 'recordTransaction', tx }),
      refreshMarket,
    }),
    [refreshMarket],
  );

  const market = useMemo<MarketStatus>(() => {
    const now = priceSource(data.settings);
    const sourceChanged = lastMarket.source !== null && lastMarket.source !== now;
    const { source: _, ...m } = sourceChanged ? asking(lastMarket, now) : lastMarket;
    return { ...m, sourceChanged };
  }, [lastMarket, data.settings]);

  const notice = stillLast(lastChange, data) ? lastChange : null;
  const value = useMemo(
    () => ({ data, actions, market, notice, loadError, saveError }),
    [data, actions, market, notice, loadError, saveError],
  );
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside <AppStateProvider>');
  return ctx;
}
