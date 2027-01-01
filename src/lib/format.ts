const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const ils = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'ILS' });
const ils0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'ILS', maximumFractionDigits: 0 });

/** "$1,234.56" (or "$1,235" with `whole`). */
export function fmtUsd(n: number, whole = false): string {
  return (whole ? usd0 : usd).format(roundMoney(n, whole));
}

/** "₪1,234.56" (or "₪1,235" with `whole`). */
export function fmtIls(n: number, whole = false): string {
  return (whole ? ils0 : ils).format(roundMoney(n, whole));
}

/** True when an amount of money rounds to 0 (e.g. −0.0000001 left by floating point). */
export function isZeroMoney(n: number): boolean {
  return Math.abs(n) < 0.005;
}

/** Up to 4 decimals (or `decimals`), trailing zeros trimmed: "12", "0.3333", "1,250.5". */
export function fmtShares(n: number, decimals = 4): string {
  return fixNegZero(n).toLocaleString('en-US', { maximumFractionDigits: decimals });
}

/** An order's quantity, exactly as planned and recorded (fractional orders go to 6 decimals). */
export function fmtOrderShares(n: number): string {
  return fmtShares(n, 6);
}

/** "12.3%". */
export function fmtPercent(n: number, digits = 1): string {
  return `${fixNegZero(n).toFixed(digits)}%`;
}

/** Points away from a target, in words: "6.6 under", "4.7 over", "0.0". */
export function fmtVsTarget(diff: number): string {
  const r = Number(diff.toFixed(1));
  if (r === 0) return '0.0';
  return `${Math.abs(r).toFixed(1)} ${r > 0 ? 'over' : 'under'}`;
}

/** USD/ILS rate: "3.6512". */
export function fmtRate(n: number): string {
  return n.toFixed(4);
}

/** The app is in English whatever the browser's language is: a Hebrew month would also turn the parts around. */
const DATE_LOCALE = 'en-GB';

/** Local date and time: "23 Dec 2026, 17:03". */
export function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(DATE_LOCALE, { dateStyle: 'medium', timeStyle: 'short' });
}

/** Local date: "23 Dec 2026". */
export function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(DATE_LOCALE, { dateStyle: 'medium' });
}

/** Today for a date field: "2026-12-23". */
export const todayLocal = (): string => dateField(new Date());

/** The local day of a moment, as a date field holds it (YYYY-MM-DD). */
export function dateField(at: Date | string): string {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Noon (local) of a date field's day as an ISO timestamp, or null when it isn't a full date. */
export function dateFieldIso(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d, 12).toISOString();
}

/** "just now", "5 min ago", "3 h ago", "2 days ago". */
export function fmtAgo(iso: string, now: Date = new Date()): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '—';
  const s = Math.max(0, (now.getTime() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const days = Math.floor(s / 86400);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

/** "A", "A and B", "A, B and C". */
export function listWords(items: string[]): string {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/**
 * A ticker the app accepts when typed: letters, digits and . - = ^ (e.g. VOO, BRK.B, MXWO.L), up to
 * 20 characters like saved and imported data, so anything that was imported can still be saved.
 */
export function isTicker(s: string): boolean {
  return /^[A-Z0-9^][A-Z0-9.\-=^]{0,19}$/.test(s);
}

/**
 * Trim and upper-case a ticker symbol, writing share classes with a dot (BRK-B → BRK.B, Yahoo's form
 * → the app's), so the same stock has one ticker everywhere.
 */
export function normalizeTicker(s: string): string {
  return s
    .trim()
    .toUpperCase()
    .replace(/-([ABC])$/, '.$1');
}

/**
 * Parse a number typed by the user. Accepts "1,234.5", " 12 ", "1_000", also with the invisible
 * direction marks that amounts copied from Hebrew pages carry. Returns null for empty or invalid input.
 */
export function parseNumber(s: string): number | null {
  const t = s.replace(/[_\s₪$\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');
  // Commas only as thousands separators ("1,000"); "3,5" isn't read as 35, nor "0,125" as 125 (they
  // may mean 3.5 and 0.125).
  if (t.includes(',') && !/^-?[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(t)) return null;
  const cleaned = t.replace(/,/g, '');
  if (cleaned === '' || cleaned === '-' || cleaned === '.') return null;
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** Round to what will be displayed, so tiny negatives don't show as "−₪0.00". */
function roundMoney(n: number, whole: boolean): number {
  const f = whole ? 1 : 100;
  return fixNegZero(Math.round(n * f) / f);
}

function fixNegZero(n: number): number {
  return Object.is(n, -0) || Math.abs(n) < 1e-9 ? 0 : n;
}
