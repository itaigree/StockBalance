import type { BuyStrategy, Category, Transaction } from '../types';
import { fingerprint } from './fingerprint';
import { readTicks, type Tick } from './placed';
import type { PlanResult } from '../engine';

const KEY = 'stockbalance:invest-draft';
const TYPED_KEY = 'stockbalance:invest-typed';
const LAST_TOTAL_KEY = 'stockbalance:invest-last-total';

/** The options of a round; each starts as it is in Settings. */
export interface InvestOptions {
  wholeShares: boolean;
  minOrder: number | null;
  maxTickers: number | null;
  feePercent: number | null;
  strategy: BuyStrategy;
}

/** What the user entered on the Invest page. */
export interface InvestInputs {
  total: number | null;
  overrides: Record<string, number | null>;
  /** Category that gets whatever is left of the total (optional: older drafts don't have it). */
  restId?: string | null;
  useCash: boolean;
  wholeShares: boolean;
  minOrder: number | null;
  maxTickers: number | null;
  feePercent: number | null;
  rateOverride: number | null;
  /** Stocks the user unticked for this purchase (optional: older drafts don't have it). */
  excluded?: string[];
  /** The only stocks to buy, chosen by the user; null or missing: the app chooses. */
  chosen?: string[] | null;
  /** Stocks sold lately that the user buys anyway (optional: older drafts don't have it). */
  buyBack?: string[];
  /** How each category's money is spread (optional: older drafts don't have it). */
  strategy?: BuyStrategy;
}

/** A plan as it was shown, with what is needed to record it later. */
export interface SavedPlan {
  savedAt: string;
  plan: PlanResult;
  newMoneyIls: Record<string, number>;
  usdIls: number;
  fxFeePercent: number;
  /** When the oldest price behind the plan was fetched or typed (missing in older drafts). */
  pricesAsOf?: string;
  /** A fingerprint of the prices behind the plan (missing in older drafts). */
  pricesKey?: string;
  /** `categoriesKey` of the categories the plan was made for (missing in older drafts). */
  categoriesKey?: string;
  /** Id of the newest purchase when the plan was made (missing in older drafts). */
  lastTxId?: string | null;
  /** `purchasesKey` of all the purchases when the plan was made (missing in older drafts). */
  purchasesKey?: string;
}

/** The same orders at another exchange rate: what they cost in shekels, and what is left then. */
export function atRate(saved: SavedPlan, usdIls: number): SavedPlan {
  if (saved.usdIls === usdIls) return saved;
  const times = usdIls / saved.usdIls;
  const { plan } = saved;
  const categories = plan.categories.map((c) => ({
    ...c,
    spentIls: c.spentIls * times,
    leftoverIls: c.budgetIls - c.spentIls * times,
  }));
  const spentIls = plan.totals.spentIls * times;
  return {
    ...saved,
    usdIls,
    plan: { ...plan, categories, totals: { ...plan.totals, spentIls, leftoverIls: plan.totals.budgetIls - spentIls } },
  };
}

type Recorded = Pick<Transaction, 'id' | 'kind'>;

/**
 * The purchases among what was recorded. A sale doesn't spend the money being planned: it changes the
 * categories, so the plan is made again for the same amounts instead of starting over.
 */
export function purchasesOf<T extends Recorded>(transactions: T[]): T[] {
  return transactions.filter((t) => t.kind !== 'sale');
}

/**
 * The saved draft if it still applies: no purchase was recorded or undone since it was made (else
 * its money may already be spent). Drafts from older versions don't know, and are kept.
 */
export function usableDraft(draft: InvestDraft | null, transactions: Recorded[]): InvestDraft | null {
  if (!draft) return null;
  const { purchasesKey: key, lastTxId } = draft.saved;
  // Any purchase recorded or undone since, also an older one; drafts that only know the newest compare that.
  if (key !== undefined) return key === purchasesKey(transactions) ? draft : null;
  return lastTxId === undefined || lastTxId === (purchasesOf(transactions).at(-1)?.id ?? null) ? draft : null;
}

/** A fingerprint of which purchases there are. */
export function purchasesKey(transactions: Recorded[]): string {
  return fingerprint(JSON.stringify(purchasesOf(transactions).map((t) => t.id)));
}

/** Whether a saved plan can be shown and recorded as it was: its categories haven't changed since. */
export function planStillFits(saved: SavedPlan, categories: Category[]): boolean {
  if (saved.categoriesKey !== undefined) return saved.categoriesKey === categoriesKey(categories);
  // Saved by an older version, without a fingerprint: every category it plans for must still exist.
  const ids = new Set(categories.map((c) => c.id));
  return saved.plan.categories.every((c) => ids.has(c.categoryId));
}

/**
 * A fingerprint of what a plan depends on in the categories (ids, targets, money rules, holdings,
 * cash), so a saved plan isn't shown or recorded after they changed (edited, deleted, merged,
 * restored from a backup, a purchase undone…).
 */
export function categoriesKey(categories: Category[]): string {
  return fingerprint(JSON.stringify(categories.map((c) => [c.id, c.targets, c.contribution, c.holdings, c.cashIls])));
}

/**
 * The options to open the Invest page with: those changed for this round stay as in the draft, the
 * others follow Settings, which may have changed since. (Older drafts don't know which were changed.)
 */
export function startingOptions(draft: Pick<InvestDraft, 'inputs' | 'settings'> | null, settings: InvestOptions): InvestOptions {
  if (!draft) return settings;
  const { inputs, settings: before } = draft;
  const kept = Object.fromEntries(
    (Object.keys(settings) as (keyof InvestOptions)[])
      .filter((k) => inputs[k] !== undefined && !(before && inputs[k] === before[k]))
      .map((k) => [k, inputs[k]]),
  );
  return { ...settings, ...kept };
}

const OPTIONS = ['wholeShares', 'minOrder', 'maxTickers', 'feePercent', 'strategy'] as const;
/** (Not the rate: one typed after orders were ticked leaves them as they are, and the page says it changed.) */
const ENTERED = ['total', 'overrides', 'restId', 'useCash', 'excluded', 'chosen', 'buyBack'] as const;

/**
 * Whether two saved copies are of the same round: the person entered the same. An option that only follows
 * Settings isn't something they entered, so Settings changed in between don't make it another round.
 */
export function sameRound(a: Pick<InvestDraft, 'inputs' | 'settings'>, b: Pick<InvestDraft, 'inputs' | 'settings'>): boolean {
  const equal = (k: keyof InvestInputs) => JSON.stringify(a.inputs[k] ?? null) === JSON.stringify(b.inputs[k] ?? null);
  const follows = (x: typeof a, k: (typeof OPTIONS)[number]) => x.settings !== undefined && x.inputs[k] === x.settings[k];
  return ENTERED.every(equal) && OPTIONS.every((k) => equal(k) || (follows(a, k) && follows(b, k)));
}

export interface InvestDraft {
  inputs: InvestInputs;
  /** The options as they were in Settings when it was saved (missing in older drafts). */
  settings?: InvestOptions;
  saved: SavedPlan;
  /** Orders the user marked as placed in the broker (missing in older drafts). */
  placed?: Tick[];
}

/**
 * What was typed on the Invest page, kept also while there is no plan to keep with it (a price is missing,
 * the amounts don't add up yet), so it is still there after a visit to another page.
 */
export interface TypedRound {
  savedAt: string;
  inputs: InvestInputs;
  /** The options as they were in Settings then. */
  settings: InvestOptions;
  placed: Tick[];
  /** `purchasesKey` then: once a purchase was recorded or undone, this round is over. */
  purchasesKey: string;
}

export function loadTyped(transactions: Recorded[], storage: Storage | null = safeStorage()): TypedRound | null {
  const t = readTyped(storage);
  return t?.purchasesKey === purchasesKey(transactions) ? t : null;
}

function readTyped(storage: Storage | null): TypedRound | null {
  try {
    const t = JSON.parse(storage?.getItem(TYPED_KEY) ?? 'null') as TypedRound | null;
    const looksValid =
      t !== null &&
      typeof t.savedAt === 'string' &&
      typeof t.inputs === 'object' &&
      t.inputs !== null &&
      typeof t.inputs.overrides === 'object' &&
      typeof t.settings === 'object' &&
      Array.isArray(t.placed);
    return looksValid ? { ...t, placed: readTicks(t.placed) } : null;
  } catch {
    return null;
  }
}

export function saveTyped(typed: TypedRound, storage: Storage | null = safeStorage()): void {
  write(TYPED_KEY, JSON.stringify(typed), storage);
}

export function clearTyped(storage: Storage | null = safeStorage()): void {
  write(TYPED_KEY, null, storage);
}

/** The amount of the last round that was recorded, to offer it again. */
export function loadLastTotal(storage: Storage | null = safeStorage()): number | null {
  try {
    const n = Number(storage?.getItem(LAST_TOTAL_KEY) ?? 0);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

export function saveLastTotal(total: number | null, storage: Storage | null = safeStorage()): void {
  if (total !== null && total > 0) write(LAST_TOTAL_KEY, String(total), storage);
}

/** Forget everything typed on the Invest page: all the data was deleted. */
export function forgetInvest(storage: Storage | null = safeStorage()): void {
  for (const key of [KEY, TYPED_KEY, LAST_TOTAL_KEY]) write(key, null, storage);
}

/** Only conveniences are kept here, so problems with the storage are ignored. */
function write(key: string, value: string | null, storage: Storage | null): void {
  try {
    if (value === null) storage?.removeItem(key);
    else storage?.setItem(key, value);
  } catch {
    // Ignore.
  }
}

/**
 * Remember which orders are placed, in what is already saved: also while something else on the page can't be
 * saved (a number that can't be read), since these are facts about the broker.
 */
export function savePlaced(placed: Tick[], storage: Storage | null = safeStorage()): void {
  const draft = loadDraft(storage);
  if (draft) saveDraft({ ...draft, placed }, storage);
  const typed = readTyped(storage);
  if (typed) saveTyped({ ...typed, placed }, storage);
}

/**
 * The last plan shown on the Invest page, kept in this browser so that after a reload (which also
 * refreshes prices) the user still sees — and records — the plan they actually placed.
 */
export function loadDraft(storage: Storage | null = safeStorage()): InvestDraft | null {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as InvestDraft;
    const p = d?.saved?.plan;
    const looksValid =
      typeof d.saved.savedAt === 'string' &&
      typeof d.saved.usdIls === 'number' &&
      typeof d.saved.fxFeePercent === 'number' &&
      typeof d.saved.newMoneyIls === 'object' &&
      Array.isArray(p?.orders) &&
      Array.isArray(p?.categories) &&
      p.categories.every(
        (c) => Array.isArray(c.buys) && Array.isArray(c.before?.positions) && Array.isArray(c.after?.positions),
      ) &&
      typeof d.inputs === 'object' &&
      d.inputs !== null;
    return looksValid ? { ...d, placed: readTicks(d.placed) } : null;
  } catch {
    return null;
  }
}

export function saveDraft(draft: InvestDraft, storage: Storage | null = safeStorage()): void {
  write(KEY, JSON.stringify(draft), storage);
}

export function clearDraft(storage: Storage | null = safeStorage()): void {
  write(KEY, null, storage);
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
