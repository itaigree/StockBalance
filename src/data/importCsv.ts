import type { Category } from '../types';
import { CATEGORY_COLORS, newId } from '../lib/ids';
import { normalizeTicker } from '../lib/format';

/** Holdings found in an imported file, grouped by portfolio name. */
export interface ImportedPortfolio {
  name: string;
  /** Net shares per ticker (buys minus sells), only tickers with shares left. */
  holdings: Record<string, number>;
}

export type ImportResult =
  | { ok: true; portfolios: ImportedPortfolio[]; warnings: string[] }
  | { ok: false; error: string };

/** Split CSV text into rows of fields (handles quotes, "" escapes and CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/**
 * Read a Yahoo Finance portfolio export (columns Symbol, Portfolio, Currency, Shares Owned, Type…).
 * Each portfolio becomes a category; shares are buys minus sells. Rows in other currencies are
 * skipped (the app handles USD stocks only).
 */
export function parseYahooPortfolioCsv(text: string): ImportResult {
  const rows = parseCsv(text.replace(/^﻿/, ''));
  const header = rows[0]?.map((h) => h.trim().toLowerCase()) ?? [];
  const col = (name: string) => header.indexOf(name);
  const iSymbol = col('symbol');
  const iPortfolio = col('portfolio');
  const iShares = col('shares owned');
  const iType = col('type');
  const iCurrency = col('currency');
  if (iSymbol < 0 || iShares < 0) {
    return {
      ok: false,
      error: 'This file doesn\'t look like a Yahoo Finance portfolio export (it needs "Symbol" and "Shares Owned" columns).',
    };
  }

  const warnings: string[] = [];
  const totals = new Map<string, Map<string, number>>();
  const otherCurrency = new Set<string>();
  const unknownTypes = new Set<string>();
  const unread = new Set<string>(); // the portfolios with a row that was skipped
  const sold = new Set<string>(); // the portfolios something was sold from

  for (const r of rows.slice(1)) {
    // Yahoo writes share classes with a dash (BRK-B); the app uses a dot (BRK.B), as in targets.
    const ticker = normalizeTicker(r[iSymbol] ?? '');
    const sharesText = (r[iShares] ?? '').trim();
    if (!ticker || !sharesText) continue; // blank lines and per-stock summary rows
    const portfolio = (iPortfolio >= 0 ? (r[iPortfolio] ?? '').trim() : '') || 'Imported';
    const shares = Number(sharesText);
    if (!Number.isFinite(shares) || shares < 0) {
      warnings.push(`${ticker}: couldn't read the number of shares "${sharesText}"; that row was skipped.`);
      unread.add(portfolio);
      continue;
    }
    const currency = iCurrency >= 0 ? (r[iCurrency] ?? '').trim().toUpperCase() : '';
    if (currency && currency !== 'USD') {
      otherCurrency.add(`${ticker} (${currency})`);
      unread.add(portfolio);
      continue;
    }
    const type = iType >= 0 ? (r[iType] ?? '').trim().toLowerCase() : 'buy';
    const sign = type === 'sell' ? -1 : type === 'buy' || type === '' ? 1 : 0;
    if (sign === 0) {
      unknownTypes.add(r[iType].trim());
      unread.add(portfolio);
      continue;
    }
    if (sign < 0) sold.add(portfolio);
    const holdings = totals.get(portfolio) ?? new Map<string, number>();
    holdings.set(ticker, (holdings.get(ticker) ?? 0) + sign * shares);
    totals.set(portfolio, holdings);
  }

  if (otherCurrency.size > 0) {
    warnings.push(`Skipped stocks not in USD (only USD stocks are supported): ${[...otherCurrency].join(', ')}.`);
  }
  if (unknownTypes.size > 0) warnings.push(`Skipped rows of type: ${[...unknownTypes].join(', ')}.`);

  const portfolios: ImportedPortfolio[] = [];
  for (const [name, holdings] of totals) {
    const kept: Record<string, number> = {};
    let oversold = false;
    for (const [ticker, raw] of [...holdings].sort((a, b) => a[0].localeCompare(b[0]))) {
      const shares = Math.round(raw * 1e6) / 1e6;
      if (shares > 0) kept[ticker] = shares;
      else if (shares < 0) {
        oversold = true;
        warnings.push(`${name}: more ${ticker} was sold than bought; it was left out.`);
      }
    }
    // Everything in it was sold: listed too, so its category can be emptied. Not when a row of
    // it was skipped or doesn't add up: then there may be shares left that this file can't tell.
    const soldOut = sold.has(name) && !oversold && !unread.has(name);
    if (Object.keys(kept).length > 0 || soldOut) portfolios.push({ name, holdings: kept });
  }
  if (portfolios.length === 0) return { ok: false, error: 'No holdings were found in this file.' };
  return { ok: true, portfolios, warnings };
}

/** Where one imported portfolio goes. */
export type ImportTarget = { kind: 'existing'; categoryId: string } | { kind: 'new'; name: string } | { kind: 'skip' };

/** Default destination: the category with the same name (ignoring case), otherwise a new one (nowhere if all was sold). */
export function defaultTarget(categories: Category[], portfolio: ImportedPortfolio): ImportTarget {
  const match = categories.find((c) => c.name.trim().toLowerCase() === portfolio.name.toLowerCase());
  if (match) return { kind: 'existing', categoryId: match.id };
  return Object.keys(portfolio.holdings).length > 0 ? { kind: 'new', name: portfolio.name } : { kind: 'skip' };
}

/**
 * Put imported holdings into the categories. A portfolio sent to an existing category replaces
 * that category's holdings (its targets, rules and cash are kept); one sent to a new name creates
 * a category with no targets yet. Portfolios sent to the same place are added together.
 */
export function applyImport(categories: Category[], portfolios: ImportedPortfolio[], targets: ImportTarget[]): Category[] {
  const add = (into: Record<string, number>, from: Record<string, number>) => {
    for (const [t, n] of Object.entries(from)) into[t] = Math.round(((into[t] ?? 0) + n) * 1e6) / 1e6;
  };

  const existing = new Map<string, Record<string, number>>();
  const created = new Map<string, { name: string; holdings: Record<string, number> }>();
  portfolios.forEach((p, i) => {
    const target = targets[i];
    if (!target || target.kind === 'skip') return;
    if (target.kind === 'existing') {
      if (!categories.some((c) => c.id === target.categoryId)) return;
      const h = existing.get(target.categoryId) ?? {};
      add(h, p.holdings);
      existing.set(target.categoryId, h);
    } else {
      const name = target.name.trim() || p.name;
      const key = name.toLowerCase();
      const entry = created.get(key) ?? { name, holdings: {} };
      add(entry.holdings, p.holdings);
      created.set(key, entry);
    }
  });

  const result = categories.map((c) => (existing.has(c.id) ? { ...c, holdings: existing.get(c.id)! } : c));
  for (const { name, holdings } of created.values()) {
    const color =
      CATEGORY_COLORS.find((col) => !result.some((c) => c.color === col)) ?? CATEGORY_COLORS[result.length % CATEGORY_COLORS.length];
    result.push({ id: newId(), name, color, targets: [], holdings, cashIls: 0, contribution: { kind: 'none' } });
  }
  return result;
}
