import type { PlanResult } from '../engine';
import { readTicks, type Tick } from './placed';

/*
 * What was typed in "Record the purchase", kept until it is recorded or discarded: a phone often reloads the
 * app while the prices are being copied from the broker's.
 */

const KEY = 'stockbalance:invest-record';

/** A stock bought that wasn't in the plan; it goes entirely to one category. */
export interface ExtraRow {
  key: string;
  ticker: string;
  shares: number | null;
  price: number | null;
  /** What is in the price field when it can't be read as a number: kept, and not replaced by the market price. */
  priceText?: string;
  /** The price was typed: another ticker doesn't replace it. */
  priceTyped?: boolean;
  /** '' until the person says which category it was for. */
  categoryId: string;
  /** The category was chosen: another ticker doesn't replace it. */
  categoryChosen?: boolean;
}

export interface RecordForm {
  mode: 'exact' | 'different';
  /** Shares and prices of the planned orders, by stock. */
  rows: { ticker: string; shares: number | null; price: number | null; /** The price was typed here. */ typed?: boolean }[];
  extras: ExtraRow[];
  /** The rate, the fee and the date only when they were changed here: otherwise they follow the plan and the day. */
  rate?: number | null;
  fee?: number | null;
  date?: string;
  note: string;
  /** The orders ticked as placed then. Once the ticks change, they say what was bought, not this form. */
  placed: Tick[];
}

/** The plan the form is for: with other orders, what was typed no longer fits. */
const planKey = (plan: PlanResult) =>
  JSON.stringify(plan.orders.length > 0 ? plan.orders.map((o) => [o.ticker, o.shares, o.priceUsd]) : plan.totals.budgetIls);

interface Saved {
  plan: string;
  form: RecordForm;
  /** The dialog was open with it: it opens again after a reload. */
  open: boolean;
}

function load(plan: PlanResult): Saved | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as Saved | null;
    return saved?.plan === planKey(plan) &&
      Array.isArray(saved.form?.rows) &&
      Array.isArray(saved.form.extras) &&
      Array.isArray(saved.form.placed)
      ? saved
      : null;
  } catch {
    return null;
  }
}

export function loadRecordForm(plan: PlanResult): RecordForm | null {
  const form = load(plan)?.form;
  return form ? { ...form, placed: readTicks(form.placed) } : null;
}

/** Whether the app was closed or reloaded with something typed in the dialog. */
export const wasRecording = (plan: PlanResult): boolean => load(plan)?.open === true;

export function saveRecordForm(plan: PlanResult, form: RecordForm, open: boolean): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ plan: planKey(plan), form, open } satisfies Saved));
  } catch {
    // Only a convenience.
  }
}

/** "Record the purchase" was pressed on another page: the Invest page opens the dialog when it gets there. */
let wanted = false;
export function askToRecord(): void {
  wanted = true;
}
export function takeAskToRecord(): boolean {
  const was = wanted;
  wanted = false;
  return was;
}

export function clearRecordForm(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Ignore.
  }
}
