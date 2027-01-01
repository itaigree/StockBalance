import type { BuyStrategy, Category, Id } from '../types';

export interface SplitResult {
  /** ILS amount per category id (every category in the input has an entry). */
  amounts: Record<Id, number>;
  /** Money not assigned to any category (ILS). */
  unassignedIls: number;
  warnings: string[];
}

/** One ticker inside a category, valued at current prices. */
export interface PositionView {
  ticker: string;
  shares: number;
  /** null when the price is unknown. */
  priceUsd: number | null;
  valueUsd: number | null;
  /** Share of the category's invested value, 0..100; null when it can't be computed. */
  weightPercent: number | null;
  /** Target weight 0..100 (0 for held tickers that are not targets). */
  targetPercent: number;
  /** weightPercent − targetPercent, in percentage points; null when weight is unknown. */
  diffPercent: number | null;
}

export interface CategoryValuation {
  categoryId: Id;
  /** Σ shares × price of tickers with a known price (USD). */
  investedUsd: number;
  cashIls: number;
  /** Positions: target tickers first (in target order), then other held tickers alphabetically. */
  positions: PositionView[];
  /** Held or target tickers with no valid price. */
  missingPrices: string[];
}

export interface PlanOptions {
  wholeShares: boolean;
  /** 0 = no minimum. */
  minOrderUsd: number;
  /** null = no limit. */
  maxTickers: number | null;
  /**
   * Stocks the user doesn't want to buy this time. A stock in a group leaves its target share to the
   * group's other stocks; otherwise its share is spread over the category's other targets (in
   * proportion to their targets), so the money goes to the rest.
   */
  excludeTickers?: string[];
  /**
   * How a category's money is spread over its stocks: 'balance' (default) raises all the stocks
   * below target together; 'fewest' fills the one furthest below target first, then the next, so
   * fewer different stocks are bought. See docs/CALCULATION.md, "Fewest orders".
   */
  strategy?: BuyStrategy;
  /**
   * With whole shares: keep buying while what is left is enough for one more share, also when that
   * takes a stock past its target. For stocks the user chose: all the money is for them.
   */
  spendAll?: boolean;
}

export interface PlanInput {
  categories: Category[];
  /** USD price per ticker. */
  prices: Record<string, number>;
  /** ILS per USD. */
  usdIls: number;
  fxFeePercent: number;
  /** Money (ILS) each category may spend now. Missing id = 0. */
  budgetsIls: Record<Id, number>;
  options: PlanOptions;
}

/** Shares that were already bought this round, and for which categories. */
export interface Bought {
  ticker: string;
  shares: number;
  /** What was paid for a share (USD). */
  priceUsd: number;
  /** Category → its part of the shares; adds up to all of them. */
  split: Record<Id, number>;
}

export interface PlannedOrder {
  ticker: string;
  shares: number;
  priceUsd: number;
  costUsd: number;
}

export interface PlannedBuy {
  ticker: string;
  /** May be fractional (a category's part of a whole-share order). */
  shares: number;
  costUsd: number;
}

export interface CategoryPlan {
  categoryId: Id;
  budgetIls: number;
  budgetUsd: number;
  buys: PlannedBuy[];
  spentUsd: number;
  /** Including the FX fee. */
  spentIls: number;
  leftoverIls: number;
  before: CategoryValuation;
  after: CategoryValuation;
}

export interface PlanResult {
  orders: PlannedOrder[];
  categories: CategoryPlan[];
  totals: {
    budgetIls: number;
    spentUsd: number;
    /** ILS to convert to USD for the orders (including fee). */
    spentIls: number;
    leftoverIls: number;
  };
  warnings: string[];
  /**
   * Categories that buy nothing although they have money: all their stocks are left out, or it isn't
   * enough for a share. (Missing in plans saved before it was kept apart from the warnings.)
   */
  cashNotes?: { why: 'leftOut' | 'tooLittle'; categoryId: Id; text: string }[];
  /** Stocks bought already that the plan was made around, since it would have bought fewer (see `planAround`). */
  around?: string[];
  /** Blocking problems; when non-empty, `orders` is empty. */
  errors: string[];
}

export interface ExecutedPurchase {
  /**
   * What was actually bought (shares may be 0 = not bought). Planned tickers are split between
   * categories as planned; a ticker given a `categoryId` (e.g. one that wasn't in the plan) goes
   * entirely to that category.
   */
  orders: { ticker: string; shares: number; priceUsd: number; categoryId?: string }[];
  usdIls: number;
  fxFeePercent: number;
  /** ISO timestamp. */
  date: string;
  /** New money given to each category in this purchase (ILS). */
  newMoneyIls: Record<Id, number>;
  note?: string;
}

/** What was bought without a plan: one stock, for one or more categories, in one broker order. */
export interface ExecutedBuy {
  ticker: string;
  /** Shares each category got (0 = none). */
  shares: Record<Id, number>;
  priceUsd: number;
  usdIls: number;
  fxFeePercent: number;
  /**
   * Paid from the categories' cash, as far as it goes, and with new money for the rest. False: all of
   * it was new money, so no cash changes.
   */
  fromCash: boolean;
  /** ISO timestamp. */
  date: string;
  note?: string;
}

/** What was sold: one stock, by one or more categories, in one broker order. */
export interface ExecutedSale {
  ticker: string;
  /** Shares each category sold (0 = none). */
  shares: Record<Id, number>;
  priceUsd: number;
  usdIls: number;
  fxFeePercent: number;
  /** What was really received (ILS), after fees and tax. Without it: worked out from the price, the rate and the fee. */
  receivedIls?: number;
  /** ISO timestamp. */
  date: string;
  note?: string;
}
