import { useEffect, useState } from 'react';
import type { Id } from '../types';
import { transactionFromPlan, type PlanResult } from '../engine';
import { useApp } from '../state/AppState';
import { newId } from '../lib/ids';
import {
  dateField,
  dateFieldIso,
  fmtIls,
  fmtRate,
  fmtOrderShares,
  fmtUsd,
  isTicker,
  listWords,
  normalizeTicker,
  todayLocal,
} from '../lib/format';
import { soldNear } from '../lib/washSale';
import { Modal } from './Modal';
import { placedAt, placedPrice, placedShares, samePlaced, type Tick } from '../lib/placed';
import { clearRecordForm, loadRecordForm, saveRecordForm, type ExtraRow, type RecordForm } from '../lib/recordForm';
import { focusSoon } from '../lib/focus';
import { NumberField, UNREADABLE } from './NumberField';
import { TickerCheckNote, useTickerChecks } from './TickerCheckNote';
import { BoughtBackNote } from './WashSaleNote';

interface Props {
  plan: PlanResult;
  /** New money given to each category in this purchase (carried-over cash not included). */
  newMoneyIls: Record<Id, number>;
  usdIls: number;
  fxFeePercent: number;
  onClose: () => void;
  /** Called with the id of the purchase recorded. */
  onRecorded: (txId: string) => void;
  /** Orders ticked as placed, also before the plan changed: they set the shares, prices and day to start from. */
  placed?: Tick[];
}

/** A price or a rate this far from the expected one is asked about: a slip of a digit or a dot. */
const FAR = { price: 0.2, rate: 0.1 };
const isFar = (n: number | null, from: number, by: number) => n !== null && n > 0 && from > 0 && Math.abs(n / from - 1) > by;

/** Marks the added stocks filled in from ticks. */
const GONE = 'gone:';

/** Record the purchase: exactly as recommended, or with what was actually bought instead. */
export function RecordPurchaseModal({ plan, newMoneyIls, usdIls, fxFeePercent, onClose, onRecorded, placed = [] }: Props) {
  const { data, actions } = useApp();
  // Ticks say what was bought: an order ticked before the plan changed starts at the shares it had
  // then, and one never ticked at 0, to be corrected. Without ticks, all start as recommended.
  const [start] = useState(() => {
    const ticked = placedShares(placed);
    const inPlan = (t: string) => plan.orders.some((o) => o.ticker === t);
    const any = ticked.size > 0;
    const shares = plan.orders.map((o) => (any ? (ticked.get(o.ticker) ?? 0) : o.shares));
    /** What was paid, by the ticks: the plan may have newer prices by now. */
    const paid = (t: string) => placedPrice(placed, t);
    return {
      shares,
      prices: plan.orders.map((o) => (ticked.has(o.ticker) && paid(o.ticker)) || o.priceUsd),
      unticked: plan.orders.filter((o) => any && !ticked.has(o.ticker)).map((o) => o.ticker),
      changed: plan.orders.flatMap((o, i) =>
        shares[i] > 0 && shares[i] !== o.shares ? [`${fmtOrderShares(shares[i])} ${o.ticker}`] : [],
      ),
      /** Ticked, and no longer in the plan: filled in as added stocks. */
      gone: [...ticked].filter(([t]) => !inPlan(t)).map(([t, n]) => `${fmtOrderShares(n)} ${t}`),
      extras: [...ticked]
        .filter(([t]) => !inPlan(t))
        .map(([t, n]): ExtraRow => {
          const owners = data.categories.filter((c) => c.targets.some((x) => x.ticker === t));
          // Which category it was for isn't known when several have it: the person says.
          return {
            key: `${GONE}${t}`,
            ticker: t,
            shares: n,
            price: paid(t) ?? data.prices[t]?.priceUsd ?? null,
            categoryId: owners.length === 1 ? owners[0].id : '',
          };
        }),
    };
  });
  const startMode =
    plan.orders.length === 0 || start.unticked.length + start.changed.length + start.gone.length > 0 ? 'different' : 'exact';
  /** What was typed before the app was reloaded, or before the purchase was undone. */
  const [typed] = useState(() => loadRecordForm(plan));
  // Ticks changed since are newer than that form: a stock whose own tick changed starts from it again. The
  // prices, the rate, the date, the stocks added by hand and the shares of the other stocks are kept.
  const [from] = useState<Pick<RecordForm, 'mode' | 'extras'> & { shares: (number | null)[] }>(() => {
    if (!typed) return { mode: startMode, shares: start.shares, extras: start.extras };
    const then = placedShares(typed.placed);
    const now = placedShares(placed);
    if (samePlaced(typed.placed, placed))
      return { mode: typed.mode, shares: typed.rows.map((r) => r.shares), extras: typed.extras };
    const kept = (t: string) => typed.mode === 'different' && then.size > 0 === now.size > 0 && then.get(t) === now.get(t);
    const shares = plan.orders.map((o, i) => (kept(o.ticker) && typed.rows[i] ? typed.rows[i].shares : start.shares[i]));
    const extras = [
      // (one that was filled in from the same tick and then removed stays removed)
      ...start.extras.flatMap((x) => (kept(x.ticker) ? typed.extras.filter((y) => y.key === x.key) : [x])),
      ...typed.extras.filter((x) => !x.key.startsWith(GONE)),
    ];
    const asPlanned = extras.length === 0 && plan.orders.length > 0 && shares.every((n, i) => n === plan.orders[i].shares);
    return { mode: asPlanned ? 'exact' : 'different', shares, extras };
  });
  const [mode, setMode] = useState<'exact' | 'different'>(from.mode);
  const [rows, setRows] = useState(() =>
    plan.orders.map((o, i) => ({
      ticker: o.ticker,
      planned: o.shares,
      shares: from.shares[i] as number | null,
      // (only a price that was typed is kept: the others follow the orders and the ticks)
      price: (typed?.rows[i] && typed.rows[i].typed !== false ? typed.rows[i].price : start.prices[i]) as number | null,
    })),
  );
  const [extras, setExtras] = useState<ExtraRow[]>(from.extras);
  /** Added stocks whose ticker field was left (or that were filled in): only then show their problems. */
  const [touched, setTouched] = useState<Set<string>>(() => new Set(from.extras.map((x) => x.key)));
  const touch = (key: string) => setTouched((s) => (s.has(key) ? s : new Set(s).add(key)));
  const [rate, setRate] = useState<number | null>(typed?.rate !== undefined ? typed.rate : usdIls);
  const [fee, setFee] = useState<number | null>(typed?.fee !== undefined ? typed.fee : fxFeePercent);
  /** The day the orders were ticked, which may be before the day they are recorded. */
  const [initialDate] = useState(() => (placedAt(placed) ? dateField(placedAt(placed)!) : todayLocal()));
  const [date, setDate] = useState(typed?.date ?? initialDate);
  const [note, setNote] = useState(typed?.note ?? '');
  const [error, setError] = useState<string | null>(null);
  /** Stocks added here with no price known are checked by getting their price. */
  const tickerChecks = useTickerChecks();
  const needsCheck = (t: string) => isTicker(t) && data.settings.priceProvider !== 'manual' && !(t in data.prices);
  /** A price that can't be read stays with its stock, also while the added stocks are out of sight. */
  const trackPrice = (key: string) => (valid: boolean, text: string) =>
    setExtras((xs) => {
      const priceText = valid ? undefined : text;
      return xs.some((x) => x.key === key && x.priceText !== priceText)
        ? xs.map((x) => (x.key === key ? { ...x, priceText } : x))
        : xs;
    });

  const exact = mode === 'exact';
  const knownPrice = (t: string) => data.prices[normalizeTicker(t)]?.priceUsd ?? null;
  const extraPrice = (x: ExtraRow) => (x.priceText !== undefined ? null : x.price);
  // A known price is filled in, to be corrected: also one that only arrives after the ticker was typed.
  useEffect(() => {
    const fill = (x: ExtraRow) => x.price === null && x.priceText === undefined && !x.priceTyped && knownPrice(x.ticker) !== null;
    if (extras.some(fill)) setExtras((xs) => xs.map((x) => (fill(x) ? { ...x, price: knownPrice(x.ticker) } : x)));
  });
  /** The category a stock is for, when only one has it ('' when it has to be said). */
  const ownerOf = (ticker: string): Id | '' => {
    const t = normalizeTicker(ticker);
    if (data.categories.length === 1) return data.categories[0].id;
    const want = data.categories.filter((c) => c.targets.some((x) => x.ticker === t && x.percent > 0));
    const owners = want.length > 0 ? want : data.categories.filter((c) => c.holdings[t] > 0);
    return owners.length === 1 ? owners[0].id : '';
  };
  /** Another ticker: its price and its category, unless they were typed or chosen. */
  const setTicker = (x: ExtraRow, ticker: string) =>
    updateExtra(x.key, {
      ticker,
      ...(!x.priceTyped && { price: null }),
      ...(!x.categoryChosen && { categoryId: ownerOf(ticker) }),
    });
  const extraError = (x: ExtraRow): { field: 'ticker' | 'category' | 'shares' | 'price'; text: string } | null => {
    const t = normalizeTicker(x.ticker);
    if (!t) return { field: 'ticker', text: 'Enter the ticker.' };
    if (!isTicker(t)) return { field: 'ticker', text: 'Use letters, digits, "." or "-".' };
    if (!data.categories.some((c) => c.id === x.categoryId)) return { field: 'category', text: 'Choose the category.' };
    if (!(x.shares !== null && x.shares > 0)) return { field: 'shares', text: 'Enter the shares bought.' };
    if (x.priceText !== undefined) return { field: 'price', text: `${UNREADABLE}` };
    const p = extraPrice(x);
    if (!(p !== null && p > 0)) return { field: 'price', text: 'Enter the price paid.' };
    return null;
  };
  /** Text in the planned orders' fields, the rate or the fee that isn't a number, by field. */
  const [badText, setBadText] = useState<Record<string, string>>({});
  const trackText = (key: string) => (ok: boolean, text: string) =>
    setBadText((b) => {
      if ((b[key] ?? null) === (ok ? null : text)) return b;
      const { [key]: _, ...others } = b;
      return ok ? others : { ...others, [key]: text };
    });
  /** What a field that can't be read needs, and the text to show again when it was out of sight. */
  const textProps = (key: string) => ({ initialText: badText[key], onValidityChange: trackText(key) });
  const textError = (key: string) => key in badText && <div className="error-text">{UNREADABLE}</div>;

  /** With the recommended shares, only the prices paid are entered (filled in from the plan). */
  const wrongShares = (r: (typeof rows)[number]) => !exact && !(r.shares !== null && r.shares >= 0);
  const wrongPrice = (r: (typeof rows)[number]) => (exact || (r.shares ?? 0) > 0) && !(r.price !== null && r.price > 0);
  const firstWrong = rows.find((r) => wrongShares(r) || wrongPrice(r));
  const rowsValid = firstWrong === undefined;
  const extrasValid = exact || extras.every((x) => !extraError(x));
  const anyBought = exact ? plan.orders.length > 0 : rows.some((r) => (r.shares ?? 0) > 0) || extras.length > 0;
  const rateValid = rate !== null && rate > 0;
  const feeValid = fee !== null && fee >= 0 && fee <= 100;
  const isoDate = dateFieldIso(date);
  const inFuture = date > todayLocal();
  const valid = rowsValid && extrasValid && anyBought && rateValid && feeValid && isoDate !== null && !inFuture;

  const usedRate = rate ?? 0;
  const usedFee = fee ?? 0;
  const totalUsd = exact
    ? plan.orders.reduce((s, o, i) => s + o.shares * (rows[i]?.price ?? 0), 0)
    : rows.reduce((s, r) => s + (r.shares ?? 0) * (r.price ?? 0), 0) +
      extras.reduce((s, x) => s + (x.shares ?? 0) * (extraPrice(x) ?? 0), 0);
  const totalIls = usedRate > 0 && usedFee >= 0 ? totalUsd * usedRate * (1 + usedFee / 100) : null;
  /** The total against the money of this round. A little more than planned is normal; a lot is a slip. */
  const left = totalIls !== null && anyBought && rowsValid && extrasValid ? plan.totals.budgetIls - totalIls : null;
  const money =
    left === null
      ? null
      : left >= -0.005
        ? { tooMuch: false, text: `${fmtIls(Math.max(0, left))} of this round's money stays as cash.` }
        : -left <= Math.max(plan.totals.budgetIls * 0.02, 1)
          ? {
              tooMuch: false,
              text: `That is ${fmtIls(-left)} more than this round's money. It comes off what is invested next time.`,
            }
          : {
              tooMuch: true,
              text: `That is ${fmtIls(-left)} more than you had for this round. Check the shares, the prices and the rate.`,
            };
  const farOff = [
    ...rows.flatMap((r, i) =>
      (exact || (r.shares ?? 0) > 0) && isFar(r.price, start.prices[i], FAR.price)
        ? [`${r.ticker}: ${fmtUsd(r.price!)} is far from the ${fmtUsd(start.prices[i])} it was planned at.`]
        : [],
    ),
    ...(exact ? [] : extras).flatMap((x) => {
      const known = knownPrice(x.ticker);
      return known !== null && isFar(extraPrice(x), known, FAR.price)
        ? [`${normalizeTicker(x.ticker)}: ${fmtUsd(x.price!)} is far from today's ${fmtUsd(known)}.`]
        : [];
    }),
    ...(isFar(rate, usdIls, FAR.rate) ? [`The rate ${fmtRate(rate!)} is far from ${fmtRate(usdIls)}.`] : []),
  ];
  /** Anything typed that closing the dialog would throw away. */
  const edited =
    JSON.stringify(extras) !== JSON.stringify(start.extras) ||
    note !== '' ||
    date !== initialDate ||
    rate !== usdIls ||
    fee !== fxFeePercent ||
    rows.some((r, i) => r.shares !== start.shares[i] || r.price !== start.prices[i]);
  // Kept while it is typed: a phone may reload the app on the way to the broker's and back.
  const form: RecordForm = {
    mode,
    rows: rows.map(({ ticker, shares, price }, i) => ({ ticker, shares, price, typed: price !== start.prices[i] })),
    extras,
    ...(rate !== usdIls && { rate }),
    ...(fee !== fxFeePercent && { fee }),
    ...(date !== initialDate && { date }),
    note,
    placed,
  };
  const formKey = JSON.stringify(form);
  useEffect(() => {
    if (edited) saveRecordForm(plan, form, true);
    else clearRecordForm();
    // The form is all in its key.
  }, [formKey, edited]);
  const close = () => {
    clearRecordForm();
    onClose();
  };
  const bought = exact
    ? plan.orders.map((o) => o.ticker)
    : [
        ...rows.filter((r) => (r.shares ?? 0) > 0).map((r) => r.ticker),
        ...extras.filter((x) => (x.shares ?? 0) > 0).map((x) => normalizeTicker(x.ticker)),
      ];
  /** Why "Record purchase" can't be pressed yet, said next to it. */
  const firstExtraError = extras
    .filter((x) => touched.has(x.key))
    .map(extraError)
    .find((e) => e !== null);
  const blockedBecause = valid
    ? null
    : firstWrong
      ? wrongShares(firstWrong)
        ? `shares ${firstWrong.ticker}` in badText
          ? `The shares of ${firstWrong.ticker} can't be read: use a dot for decimals, e.g. 2.5.`
          : `Enter how many shares of ${firstWrong.ticker} you bought (0 if none).`
        : `price ${firstWrong.ticker}` in badText
          ? `The price of ${firstWrong.ticker} can't be read: use a dot for decimals, e.g. 72.95.`
          : `Enter the price you paid for ${firstWrong.ticker}.`
      : !extrasValid
        ? firstExtraError
          ? `Finish the added stock: ${firstExtraError.text}`
          : 'Fill in the added stock.'
        : !anyBought
          ? 'Enter the shares of at least one stock you bought.'
          : !rateValid
            ? 'rate' in badText
              ? "The USD/ILS rate can't be read: use a dot for decimals, e.g. 3.65."
              : 'Enter the USD/ILS rate you got.'
            : !feeValid
              ? 'The conversion fee must be between 0 and 100.'
              : inFuture
                ? "The date can't be in the future."
                : 'Enter the date.';

  const record = () => {
    if (!valid) return;
    if (plan.categories.some((c) => !data.categories.some((x) => x.id === c.categoryId))) {
      setError('A category of this plan was deleted or merged meanwhile. Close this and plan again.');
      return;
    }
    const orders = exact
      ? plan.orders.map((o, i) => ({ ticker: o.ticker, shares: o.shares, priceUsd: rows[i].price! }))
      : [
          ...rows.map((r) => ({ ticker: r.ticker, shares: r.shares!, priceUsd: r.price ?? 0 })),
          ...extras.map((x) => ({
            ticker: normalizeTicker(x.ticker),
            shares: x.shares!,
            priceUsd: extraPrice(x)!,
            categoryId: x.categoryId,
          })),
        ];
    try {
      const tx = transactionFromPlan(
        plan,
        { orders, usdIls: usedRate, fxFeePercent: usedFee, date: isoDate, newMoneyIls, note },
        newId(),
      );
      actions.recordTransaction(tx);
      onRecorded(tx.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const updateExtra = (key: string, patch: Partial<ExtraRow>) =>
    setExtras((xs) => xs.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  return (
    <Modal
      wide
      title="Record the purchase"
      onClose={close}
      keepOpen={edited}
      footer={
        <>
          {blockedBecause && (
            <span className={`${rowsValid && !extrasValid && !firstExtraError ? 'muted' : 'error-text'} footer-reason`}>
              {blockedBecause}
            </span>
          )}
          <button type="button" className="secondary" onClick={close}>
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
        {plan.orders.length > 0 && (
          <fieldset className="plain-fieldset record-mode">
            <legend className="visually-hidden">What did you buy?</legend>
            <label className="checkbox">
              <input type="radio" name="record-mode" checked={exact} onChange={() => setMode('exact')} />I bought the recommended
              shares
            </label>
            <label className="checkbox">
              <input type="radio" name="record-mode" checked={!exact} onChange={() => setMode('different')} />I bought something
              different
            </label>
          </fieldset>
        )}

        {!exact && startMode === 'different' && (
          <div className="banner info">
            {start.gone.length > 0 && (
              <p>
                You ticked {listWords(start.gone)} as placed, but {start.gone.length === 1 ? "it isn't" : "they aren't"} in the
                plan any more. {start.gone.length === 1 ? 'It is' : 'They are'} added below: check the category and the price, or
                remove {start.gone.length === 1 ? 'it' : 'them'} if you didn't buy {start.gone.length === 1 ? 'it' : 'them'}.
              </p>
            )}
            {start.changed.length > 0 && (
              <p>
                You ticked {listWords(start.changed)} as placed before the plan changed, so{' '}
                {start.changed.length === 1 ? "that's" : 'those are'} filled in below, at the price from then.
              </p>
            )}
            {start.unticked.length > 0 && (
              <p>
                {listWords(start.unticked)} {start.unticked.length === 1 ? "isn't" : "aren't"} ticked as placed, so{' '}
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
          <div className="paid-list">
            <p className="muted">Correct what was different from the plan, so each category's cash stays right.</p>
            <fieldset className="plain-fieldset amount-lines">
              <legend>Price you paid per share</legend>
              {plan.orders.map((o, i) => (
                <div key={o.ticker} className="amount-line-row">
                  <span className="amount-line-name">
                    {fmtOrderShares(o.shares)} <span className="ticker">{o.ticker}</span>
                  </span>
                  <NumberField
                    className="narrow"
                    prefix="$"
                    decimals={2}
                    value={rows[i]?.price ?? null}
                    wrong={wrongPrice(rows[i])}
                    {...textProps(`price ${o.ticker}`)}
                    aria-label={`Price paid for ${o.ticker}`}
                    onChange={(v) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, price: v } : x)))}
                  />
                  {`price ${o.ticker}` in badText && <div className="error-text amount-line-error">{UNREADABLE}</div>}
                </div>
              ))}
            </fieldset>
          </div>
        ) : (
          <>
            {rows.length > 0 && (
              <>
                <p className="muted">Type what your broker really bought: 0 for a stock you didn't buy.</p>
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
                              wrong={wrongShares(r)}
                              {...textProps(`shares ${r.ticker}`)}
                              aria-label={`Shares of ${r.ticker} bought`}
                              onChange={(v) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, shares: v } : x)))}
                            />
                            {textError(`shares ${r.ticker}`)}
                          </td>
                          <td className="num rt-price" data-label="Price paid">
                            <NumberField
                              className="narrow"
                              prefix="$"
                              decimals={2}
                              value={r.price}
                              wrong={wrongPrice(r)}
                              {...textProps(`price ${r.ticker}`)}
                              aria-label={`Price paid for ${r.ticker}`}
                              onChange={(v) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, price: v } : x)))}
                            />
                            {textError(`price ${r.ticker}`)}
                          </td>
                          <td className="num rt-cost" data-label="Cost">
                            {fmtUsd((r.shares ?? 0) * (r.price ?? 0))}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}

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
                      const err = touched.has(x.key) ? extraError(x) : null;
                      const say = (field: string) => err?.field === field && <div className="error-text">{err.text}</div>;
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
                              aria-invalid={err?.field === 'ticker' || undefined}
                              onChange={(e) => setTicker(x, e.target.value.toUpperCase())}
                              onBlur={() => {
                                touch(x.key);
                                const t = normalizeTicker(x.ticker);
                                if (needsCheck(t)) void tickerChecks.check(t);
                              }}
                            />
                            {say('ticker')}
                            {needsCheck(normalizeTicker(x.ticker)) && (
                              <TickerCheckNote
                                ticker={x.ticker}
                                check={tickerChecks.checks[normalizeTicker(x.ticker)]}
                                onUse={(t) => {
                                  setTicker(x, t);
                                  if (needsCheck(t)) void tickerChecks.check(t);
                                }}
                              />
                            )}
                          </td>
                          <td className="rt-for" data-label="For">
                            <select
                              value={x.categoryId}
                              aria-label={`Category for added stock ${i + 1}`}
                              aria-invalid={err?.field === 'category' || undefined}
                              onChange={(e) => updateExtra(x.key, { categoryId: e.target.value, categoryChosen: true })}
                            >
                              {x.categoryId === '' && <option value="">Choose…</option>}
                              {data.categories.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                            {say('category')}
                          </td>
                          <td className="num rt-shares" data-label="Shares">
                            <NumberField
                              className="narrow"
                              value={x.shares}
                              wrong={err?.field === 'shares'}
                              aria-label={`Shares of added stock ${i + 1}`}
                              onChange={(v) => {
                                touch(x.key);
                                updateExtra(x.key, { shares: v });
                              }}
                            />
                            {say('shares')}
                          </td>
                          <td className="num rt-price" data-label="Price">
                            <NumberField
                              className="narrow"
                              prefix="$"
                              decimals={2}
                              value={x.price}
                              wrong={err?.field === 'price'}
                              aria-label={`Price of added stock ${i + 1}`}
                              onChange={(v) => updateExtra(x.key, { price: v, priceTyped: true })}
                              initialText={x.priceText}
                              onValidityChange={trackPrice(x.key)}
                            />
                            {say('price')}
                          </td>
                          <td className="rt-remove">
                            <button
                              type="button"
                              className="icon-button"
                              aria-label={`Remove added stock ${i + 1}`}
                              onClick={() => {
                                setExtras((xs) => xs.filter((y) => y.key !== x.key));
                                focusSoon('.add-bought');
                              }}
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
                className="secondary small add-bought"
                onClick={() =>
                  setExtras((xs) => [...xs, { key: newId(), ticker: '', shares: null, price: null, categoryId: ownerOf('') }])
                }
              >
                + Add a stock I bought instead
              </button>
            </div>
          </>
        )}

        <div className={`paid-total${exact ? ' short' : ''}`}>
          <span>Total</span>
          <span className="num">
            {fmtUsd(totalUsd)}
            {totalIls !== null && <span className="muted"> ≈ {fmtIls(totalIls)}</span>}
          </span>
        </div>
        {money !== null && (
          <p className={`paid-check${exact ? ' short' : ''} ${money.tooMuch ? 'warn-text' : 'muted'}`}>{money.text}</p>
        )}
        {farOff.length > 0 && (
          <ul className={`paid-check warn-text${exact ? ' short' : ''}`}>
            {farOff.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        )}

        <div className="row align-start rate-and-fee">
          <label className="field">
            USD/ILS rate you got
            <NumberField
              className="narrow"
              value={rate}
              onChange={setRate}
              wrong={!rateValid}
              aria-label="USD/ILS rate you got"
              {...textProps('rate')}
            />
            {textError('rate')}
          </label>
          <label className="field">
            Conversion fee
            <NumberField
              className="narrow"
              value={fee}
              onChange={setFee}
              wrong={!feeValid}
              suffix="%"
              aria-label="Conversion fee percent"
              {...textProps('fee')}
            />
            {textError('fee')}
          </label>
        </div>

        <div className="row align-start">
          <label className="field">
            Date
            <input
              type="date"
              value={date}
              max={todayLocal()}
              aria-invalid={inFuture || undefined}
              onChange={(e) => setDate(e.target.value)}
            />
            {inFuture && <span className="error-text">The date can't be in the future.</span>}
          </label>
          <label className="field grow">
            Note (optional)
            <input type="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. monthly deposit" />
          </label>
        </div>
        {isoDate && <BoughtBackNote sold={soldNear(data.transactions, bought, isoDate)} />}
      </form>
    </Modal>
  );
}
