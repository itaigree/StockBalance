import { useState } from 'react';
import type { Id } from '../types';
import { transactionFromPlan, type PlanResult } from '../engine';
import { useApp } from '../state/AppState';
import { newId } from '../lib/ids';
import { fmtIls, fmtOrderShares, fmtRate, fmtUsd, isTicker, normalizeTicker } from '../lib/format';
import { Modal } from './Modal';
import { placedShares } from './PlanResultView';
import { NumberField } from './NumberField';
import { TickerCheckNote, useTickerChecks } from './TickerCheckNote';

interface Props {
  plan: PlanResult;
  /** New money given to each category in this purchase (carried-over cash not included). */
  newMoneyIls: Record<Id, number>;
  usdIls: number;
  fxFeePercent: number;
  onClose: () => void;
  /** Called with the id of the purchase recorded. */
  onRecorded: (txId: string) => void;
  /** Orders ticked as placed (`orderKey`), also before the plan changed: they set the shares to start from. */
  placed?: string[];
}

/** A stock bought that wasn't in the plan; it goes entirely to one category. */
interface ExtraRow {
  key: string;
  ticker: string;
  shares: number | null;
  price: number | null;
  categoryId: string;
}


function todayLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Record the purchase: exactly as recommended, or with what was actually bought instead. */
export function RecordPurchaseModal({ plan, newMoneyIls, usdIls, fxFeePercent, onClose, onRecorded, placed = [] }: Props) {
  const { data, actions } = useApp();
  // Ticks say what was bought: an order ticked before the plan changed starts at the shares it had
  // then, and one never ticked at 0, to be corrected. Without ticks, all start as recommended.
  const [start] = useState(() => {
    const ticked = placedShares(placed);
    const inPlan = (t: string) => plan.orders.some((o) => o.ticker === t);
    const any = plan.orders.some((o) => ticked.has(o.ticker));
    const shares = plan.orders.map((o) => (any ? (ticked.get(o.ticker) ?? 0) : o.shares));
    return {
      shares,
      unticked: plan.orders.filter((o) => any && !ticked.has(o.ticker)).map((o) => o.ticker),
      changed: plan.orders.flatMap((o, i) => (shares[i] > 0 && shares[i] !== o.shares ? [`${fmtOrderShares(shares[i])} ${o.ticker}`] : [])),
      /** Ticked, and no longer in the plan. */
      gone: [...ticked].filter(([t]) => !inPlan(t)).map(([t, n]) => `${fmtOrderShares(n)} ${t}`),
    };
  });
  const startMode = start.unticked.length + start.changed.length + start.gone.length > 0 ? 'different' : 'exact';
  const [mode, setMode] = useState<'exact' | 'different'>(startMode);
  const [rows, setRows] = useState(() =>
    plan.orders.map((o, i) => ({
      ticker: o.ticker,
      planned: o.shares,
      shares: start.shares[i] as number | null,
      price: o.priceUsd as number | null,
    })),
  );
  const [extras, setExtras] = useState<ExtraRow[]>([]);
  /** Added stocks whose ticker field was left (or that were filled in): only then show their problems. */
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const touch = (key: string) => setTouched((s) => (s.has(key) ? s : new Set(s).add(key)));
  const [rate, setRate] = useState<number | null>(usdIls);
  const [fee, setFee] = useState<number | null>(fxFeePercent);
  const [initialDate] = useState(todayLocal);
  const [date, setDate] = useState(initialDate);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  /** Stocks added here with no price known are checked by getting their price. */
  const tickerChecks = useTickerChecks();
  const needsCheck = (t: string) => isTicker(t) && data.settings.priceProvider !== 'manual' && !(t in data.prices);
  /** Added stocks whose typed price can't be read (not replaced by the market price meanwhile). */
  const [unreadablePrice, setUnreadablePrice] = useState<Set<string>>(new Set());
  const trackPrice = (key: string) => (valid: boolean) =>
    setUnreadablePrice((s) => {
      if (valid !== s.has(key)) return s;
      const next = new Set(s);
      if (valid) next.delete(key);
      else next.add(key);
      return next;
    });

  const exact = mode === 'exact';
  const knownPrice = (t: string) => data.prices[normalizeTicker(t)]?.priceUsd ?? null;
  const extraPrice = (x: ExtraRow) => (unreadablePrice.has(x.key) ? null : (x.price ?? knownPrice(x.ticker)));
  const extraError = (x: ExtraRow): string | null => {
    const t = normalizeTicker(x.ticker);
    if (!t) return 'Enter the ticker.';
    if (!isTicker(t)) return 'Use letters, digits, "." or "-".';
    if (!(x.shares !== null && x.shares > 0)) return 'Enter the shares bought.';
    if (unreadablePrice.has(x.key)) return 'Enter the price in numbers only (e.g. 27.50).';
    const p = extraPrice(x);
    if (!(p !== null && p > 0)) return 'Enter the price paid.';
    if (!data.categories.some((c) => c.id === x.categoryId)) return 'Choose the category.';
    return null;
  };

  /** With the recommended shares, only the prices paid are entered (filled in from the plan). */
  const pricesValid = rows.every((r) => r.price !== null && r.price > 0);
  const rowsValid = exact
    ? pricesValid
    : rows.every((r) => r.shares !== null && r.shares >= 0 && (r.shares === 0 || (r.price !== null && r.price > 0)));
  const extrasValid = exact || extras.every((x) => !extraError(x));
  const anyBought = exact ? plan.orders.length > 0 : rows.some((r) => (r.shares ?? 0) > 0) || extras.length > 0;
  const rateValid = exact || (rate !== null && rate > 0);
  const feeValid = exact || (fee !== null && fee >= 0 && fee <= 100);
  const dateValid = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const valid = rowsValid && extrasValid && anyBought && rateValid && feeValid && dateValid;

  const usedRate = exact ? usdIls : (rate ?? 0);
  const usedFee = exact ? fxFeePercent : (fee ?? 0);
  const totalUsd = exact
    ? plan.orders.reduce((s, o, i) => s + o.shares * (rows[i]?.price ?? 0), 0)
    : rows.reduce((s, r) => s + (r.shares ?? 0) * (r.price ?? 0), 0) +
      extras.reduce((s, x) => s + (x.shares ?? 0) * (extraPrice(x) ?? 0), 0);
  const totalIls = usedRate > 0 && usedFee >= 0 ? totalUsd * usedRate * (1 + usedFee / 100) : null;
  /** Anything typed that closing the dialog would throw away. */
  const edited =
    mode !== startMode ||
    extras.length > 0 ||
    note !== '' ||
    date !== initialDate ||
    rate !== usdIls ||
    fee !== fxFeePercent ||
    rows.some((r, i) => r.shares !== start.shares[i] || r.price !== plan.orders[i]?.priceUsd);
  /** Why "Record purchase" can't be pressed yet, said next to it. */
  const firstExtraError = extras.filter((x) => touched.has(x.key)).map(extraError).find((e) => e !== null);
  const blockedBecause = valid
    ? null
    : !rowsValid
      ? exact
        ? 'Enter the price you paid for each stock.'
        : 'Check the shares and prices above.'
      : !extrasValid
        ? firstExtraError
          ? `Finish the added stock: ${firstExtraError}`
          : 'Fill in the added stock.'
        : !anyBought
          ? 'Enter the shares of at least one stock you bought.'
          : !rateValid
            ? 'Enter the USD/ILS rate you got.'
            : !feeValid
              ? 'The conversion fee must be between 0 and 100.'
              : 'Enter the date.';

  const record = () => {
    if (!valid) return;
    if (plan.categories.some((c) => !data.categories.some((x) => x.id === c.categoryId))) {
      setError('A category of this plan was deleted or merged meanwhile. Close this and plan again.');
      return;
    }
    const [y, m, d] = date.split('-').map(Number);
    const orders = exact
      ? plan.orders.map((o, i) => ({ ticker: o.ticker, shares: o.shares, priceUsd: rows[i].price! }))
      : [
          ...rows.map((r) => ({ ticker: r.ticker, shares: r.shares!, priceUsd: r.price ?? 0 })),
          ...extras.map((x) => ({ ticker: normalizeTicker(x.ticker), shares: x.shares!, priceUsd: extraPrice(x)!, categoryId: x.categoryId })),
        ];
    try {
      const tx = transactionFromPlan(
        plan,
        { orders, usdIls: usedRate, fxFeePercent: usedFee, date: new Date(y, m - 1, d, 12).toISOString(), newMoneyIls, note },
        newId(),
      );
      actions.recordTransaction(tx);
      onRecorded(tx.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const updateExtra = (key: string, patch: Partial<ExtraRow>) => setExtras((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const defaultCategory = plan.categories.find((c) => c.budgetIls > 0)?.categoryId ?? data.categories[0]?.id ?? '';

  return (
    <Modal
      wide
      title="Record the purchase"
      onClose={onClose}
      keepOpen={edited}
      footer={
        <>
          {blockedBecause && (
            <span className={`${rowsValid && !extrasValid && !firstExtraError ? 'muted' : 'error-text'} footer-reason`}>
              {blockedBecause}
            </span>
          )}
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="record-form" disabled={!valid}>
            Record purchase
          </button>
        </>
      }
    >
      <form
        id="record-form"
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          record();
        }}
      >
        <fieldset className="plain-fieldset record-mode">
          <legend className="visually-hidden">What did you buy?</legend>
          <label className="checkbox">
            <input type="radio" name="record-mode" checked={exact} onChange={() => setMode('exact')} />
            I bought the recommended shares
          </label>
          <label className="checkbox">
            <input type="radio" name="record-mode" checked={!exact} onChange={() => setMode('different')} />
            I bought something different
          </label>
        </fieldset>

        {!exact && startMode === 'different' && (
          <div className="banner info">
            {start.gone.length > 0 && (
              <p>
                You ticked {listTickers(start.gone)} as placed, but {start.gone.length === 1 ? "it isn't" : "they aren't"} in the
                plan any more. If you bought {start.gone.length === 1 ? 'it' : 'them'}, add {start.gone.length === 1 ? 'it' : 'them'}{' '}
                below.
              </p>
            )}
            {start.changed.length > 0 && (
              <p>
                You ticked {listTickers(start.changed)} as placed before the plan changed, so{' '}
                {start.changed.length === 1 ? "that's" : "those are"} filled in below.
              </p>
            )}
            {start.unticked.length > 0 && (
              <p>
                {listTickers(start.unticked)} {start.unticked.length === 1 ? "isn't" : "aren't"} ticked as placed, so{' '}
                {start.unticked.length === 1 ? 'it starts' : 'they start'} at 0 shares below. Change that if you bought{' '}
                {start.unticked.length === 1 ? 'it' : 'them'}.
              </p>
            )}
          </div>
        )}
        {error && (
          <div className="banner error" role="alert">
            {error}
          </div>
        )}

        {exact ? (
          <div className="banner info">
            <p className="exact-hint">
              The prices are the ones the plan used. Change any to the price you actually paid, so each category's cash
              stays right.
            </p>
            <ul className="exact-list">
              {plan.orders.map((o, i) => (
                <li key={o.ticker}>
                  {fmtOrderShares(o.shares)} × <span className="ticker">{o.ticker}</span> at{' '}
                  <NumberField
                    className="narrow"
                    prefix="$"
                    decimals={2}
                    value={rows[i]?.price ?? null}
                    aria-label={`Price paid for ${o.ticker}`}
                    onChange={(v) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, price: v } : x)))}
                  />
                </li>
              ))}
            </ul>
            <div>
              Total {fmtUsd(totalUsd)}
              {totalIls !== null && ` · ${fmtIls(totalIls)} (rate ${fmtRate(usedRate)}${usedFee > 0 ? ` + ${usedFee}% fee` : ''})`}
            </div>
          </div>
        ) : (
          <>
            <p className="muted">
              Correct the shares and prices to what your broker executed (0 if you didn't buy a stock), and add any stock you
              bought instead. Recommended stocks are split between the categories as planned; an added stock goes to the
              category you choose.
            </p>
            <div className="table-wrap">
              <table className="record-table record-planned">
                <thead>
                  <tr>
                    <th>Stock</th>
                    <th className="num">Planned</th>
                    <th className="num">Shares bought</th>
                    <th className="num">Price paid (USD)</th>
                    <th className="num">Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={r.ticker}>
                      <td className="ticker rt-ticker">{r.ticker}</td>
                      <td className="num muted rt-planned" data-label="Planned">
                        {fmtOrderShares(r.planned)}
                      </td>
                      <td className="num rt-shares" data-label="Shares bought">
                        <NumberField
                          className="narrow"
                          value={r.shares}
                          aria-label={`Shares of ${r.ticker} bought`}
                          onChange={(v) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, shares: v } : x)))}
                        />
                      </td>
                      <td className="num rt-price" data-label="Price paid">
                        <NumberField
                          className="narrow"
                          prefix="$"
                          decimals={2}
                          value={r.price}
                          aria-label={`Price paid for ${r.ticker}`}
                          onChange={(v) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, price: v } : x)))}
                        />
                      </td>
                      <td className="num rt-cost" data-label="Cost">
                        {fmtUsd((r.shares ?? 0) * (r.price ?? 0))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!rowsValid && <p className="error-text">Enter the shares bought (0 if none) and a price above 0 for each stock.</p>}

            {extras.length > 0 && (
              <div className="table-wrap">
                <table className="record-table record-added">
                  <thead>
                    <tr>
                      <th>Added stock</th>
                      <th>For</th>
                      <th className="num">Shares</th>
                      <th className="num">Price (USD)</th>
                      <th>
                        <span className="visually-hidden">Remove</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {extras.map((x, i) => {
                      const err = extraError(x);
                      const known = knownPrice(x.ticker);
                      return (
                        <tr key={x.key}>
                          <td className="rt-ticker" data-label="Stock">
                            <input
                              type="text"
                              className="ticker-input"
                              value={x.ticker}
                              placeholder="AMZN"
                              aria-label={`Added stock ${i + 1}`}
                              autoCapitalize="characters"
                              spellCheck={false}
                              onChange={(e) => updateExtra(x.key, { ticker: e.target.value.toUpperCase() })}
                              onBlur={() => {
                                touch(x.key);
                                const t = normalizeTicker(x.ticker);
                                if (needsCheck(t)) void tickerChecks.check(t);
                              }}
                            />
                            {err && touched.has(x.key) && <div className="error-text">{err}</div>}
                            {needsCheck(normalizeTicker(x.ticker)) && (
                              <TickerCheckNote
                                ticker={x.ticker}
                                check={tickerChecks.checks[normalizeTicker(x.ticker)]}
                                onUse={(t) => {
                                  updateExtra(x.key, { ticker: t });
                                  if (needsCheck(t)) void tickerChecks.check(t);
                                }}
                              />
                            )}
                          </td>
                          <td className="rt-for" data-label="For">
                            <select
                              value={x.categoryId}
                              aria-label={`Category for added stock ${i + 1}`}
                              onChange={(e) => updateExtra(x.key, { categoryId: e.target.value })}
                            >
                              {data.categories.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="num rt-shares" data-label="Shares">
                            <NumberField
                              className="narrow"
                              value={x.shares}
                              aria-label={`Shares of added stock ${i + 1}`}
                              onChange={(v) => {
                                touch(x.key);
                                updateExtra(x.key, { shares: v });
                              }}
                            />
                          </td>
                          <td className="num rt-price" data-label="Price">
                            <NumberField
                              className="narrow"
                              prefix="$"
                              decimals={2}
                              value={x.price}
                              placeholder={known !== null ? known.toFixed(2) : ''}
                              aria-label={`Price of added stock ${i + 1}`}
                              onChange={(v) => updateExtra(x.key, { price: v })}
                              onValidityChange={trackPrice(x.key)}
                            />
                          </td>
                          <td className="rt-remove">
                            <button
                              type="button"
                              className="icon-button"
                              aria-label={`Remove added stock ${i + 1}`}
                              onClick={() => setExtras((xs) => xs.filter((y) => y.key !== x.key))}
                            >
                              ×
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div>
              <button
                type="button"
                className="secondary small"
                onClick={() =>
                  setExtras((xs) => [...xs, { key: newId(), ticker: '', shares: null, price: null, categoryId: defaultCategory }])
                }
              >
                + Add a stock I bought instead
              </button>
            </div>
            <p className="muted">
              Total {fmtUsd(totalUsd)}
              {totalIls !== null && ` · ${fmtIls(totalIls)}`}
            </p>
            {rowsValid && !anyBought && <p className="error-text">At least one stock must have shares bought.</p>}

            <div className="row align-start">
              <label className="field">
                USD/ILS rate you got
                <NumberField value={rate} onChange={setRate} aria-label="USD/ILS rate you got" />
                {!rateValid && <span className="error-text">Enter the rate.</span>}
              </label>
              <label className="field">
                Conversion fee
                <NumberField className="narrow" value={fee} onChange={setFee} suffix="%" aria-label="Conversion fee percent" />
                {!feeValid && <span className="error-text">Between 0 and 100.</span>}
              </label>
            </div>
          </>
        )}

        <div className="row align-start">
          <label className="field">
            Date
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field grow">
            Note (optional)
            <input type="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. monthly deposit" />
          </label>
        </div>
      </form>
    </Modal>
  );
}

/** "A", "A and B", "A, B and C". */
function listTickers(items: string[]): string {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}
