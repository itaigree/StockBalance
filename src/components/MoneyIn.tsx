import { useState } from 'react';
import type { Category } from '../types';
import { useApp } from '../state/AppState';
import { fmtIls, fmtRate, fmtUsd, isZeroMoney, listWords } from '../lib/format';
import { shortRule } from '../lib/rules';
import { focusSoon } from '../lib/focus';
import { NumberField, UNREADABLE } from './NumberField';
import { PriceSetup } from './PriceSetup';

/** One category's line in "Money in": its amount for this round, its rule and any cash from before. */
export function CategoryLine({
  category,
  amount,
  usual,
  edited,
  isRest,
  restTaken,
  useCash,
  onChange,
  onValidityChange,
  unreadable,
  missing,
  onToggleRest,
}: {
  category: Category;
  amount: number;
  /** What its rule gives it of this total. */
  usual: number;
  /** The amount was typed for this round. */
  edited: boolean;
  isRest: boolean;
  /** Another category takes the rest this round. */
  restTaken: boolean;
  useCash: boolean;
  onChange: (v: number | null) => void;
  onValidityChange: (valid: boolean) => void;
  unreadable: boolean;
  /** What is still missing after all its money went to what it overspent before. */
  missing: number;
  onToggleRest: () => void;
}) {
  const cash = category.cashIls;
  const changed = (edited || isRest) && Math.abs(amount - usual) >= 0.01;
  const rule = isRest
    ? 'takes whatever the others leave'
    : changed
      ? `changed from ${fmtIls(usual, usual % 1 === 0)}`
      : restTaken && category.contribution.kind === 'remainder'
        ? 'stays as it is this round'
        : shortRule(category.contribution);
  // The amount and the words after it: the amount never breaks across lines, the words may.
  const cashNote: [string, string] | null = isZeroMoney(cash)
    ? null
    : cash > 0
      ? useCash
        ? [`+${fmtIls(cash, cash % 1 === 0)}`, ' cash']
        : [fmtIls(cash, cash % 1 === 0), ' cash, not used']
      : useCash
        ? [`−${fmtIls(-cash)}`, ' overspent before']
        : [fmtIls(-cash), ' overspent before, not counted'];
  return (
    <div className="receipt-line category-line">
      <div className="line-name">
        <div className="row category-name">
          <span className="dot" style={{ background: category.color }} />
          <strong>{category.name}</strong>
        </div>
        <div className="line-note">
          {rule}
          {cashNote && (
            <>
              {' · '}
              <span className={`cash-note${cash < 0 && useCash ? ' bad-text' : ''}`}>
                <span className="nowrap">{cashNote[0]}</span>
                {cashNote[1]}
              </span>
            </>
          )}
          {missing > 0 && !isZeroMoney(missing) && <span className="bad-text"> · {fmtIls(missing)} still missing</span>}
        </div>
      </div>
      <div className="amount-cell">
        {(isRest || category.contribution.kind !== 'remainder') && (
          <button
            type="button"
            className="rest-toggle"
            aria-pressed={isRest}
            aria-label={isRest ? `Gets the rest: ${category.name}` : `Give it the rest: ${category.name}`}
            title={isRest ? 'Stop giving this category the rest' : 'Give this category whatever is left of the amount'}
            onClick={onToggleRest}
          >
            {isRest ? (
              <>
                Gets the rest <span aria-hidden="true">×</span>
              </>
            ) : (
              'Give it the rest'
            )}
          </button>
        )}
        {isRest ? (
          <span className="rest-amount" role="group" aria-label={`New money for ${category.name}`}>
            <span className="affix">₪</span>
            {amount.toLocaleString('en-US', { minimumFractionDigits: amount % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}
          </span>
        ) : (
          <NumberField
            // While the typed amount can't be read it stays as typed (not replaced by the 0 it counts as).
            value={unreadable ? null : amount}
            onChange={onChange}
            prefix="₪"
            aria-label={`New money for ${category.name}`}
            id={`amount-${category.id}`}
            money
            wrong={amount < 0}
            aria-describedby={unreadable || amount < 0 ? `amount-error-${category.id}` : undefined}
            onValidityChange={onValidityChange}
          />
        )}
      </div>
      {amount < 0 && (
        <div id={`amount-error-${category.id}`} className="error-text line-error">
          0 or more.
        </div>
      )}
      {unreadable && !isRest && (
        <div id={`amount-error-${category.id}`} className="error-text line-error">
          {UNREADABLE}
        </div>
      )}
    </div>
  );
}

/**
 * The categories' amounts don't add up to the amount to invest: what is missing or too much, and one button
 * per category that can take it. Changing the amount itself is the other way out.
 */
export function Mismatch({
  total,
  sum,
  categories,
  amounts,
  onSettle,
  onChangeTotal,
}: {
  total: number;
  sum: number;
  categories: Category[];
  amounts: Record<string, number>;
  /** Give this category what is missing, or take what is too much off it. */
  onSettle: (categoryId: string) => void;
  onChangeTotal: () => void;
}) {
  const over = sum > total;
  const diff = fmtIls(Math.abs(total - sum));
  const able = categories.filter((c) => !over || amounts[c.id] >= sum - total - 0.005);
  return (
    <div className="banner warn receipt-note" role="alert">
      {over
        ? `The categories' amounts add up to ${fmtIls(sum)}, ${diff} more than the ${fmtIls(total)} you entered.`
        : `${diff} of the ${fmtIls(total)} isn't in any category yet.`}{' '}
      {able.length > 0 && (over ? 'Take it off:' : 'Give it to:')}
      {able.length > 0 && (
        <div className="row">
          {able.map((c) => (
            <button
              key={c.id}
              type="button"
              className="secondary small"
              aria-label={over ? `Take ${diff} off ${c.name}` : `Give ${diff} to ${c.name}`}
              onClick={() => onSettle(c.id)}
            >
              <span className="dot" style={{ background: c.color }} />
              {c.name}
            </button>
          ))}
        </div>
      )}
      {sum > 0 && (
        <div className="row mismatch-other">
          <button type="button" className="link-button" onClick={onChangeTotal}>
            {able.length > 0 ? 'Or change' : 'Change'} the amount to invest to {fmtIls(sum)}
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * The rate and the prices this round can't do without and that couldn't be fetched, typed in one form. What is
 * filled in counts at once; the rest stays asked for.
 */
export function MissingNumbers({ rate: noRate, tickers }: { rate: boolean; tickers: string[] }) {
  const { actions, market } = useApp();
  const [rate, setRate] = useState<number | null>(null);
  const [prices, setPrices] = useState<Record<string, number | null>>({});
  const typed = tickers.filter((t) => (prices[t] ?? 0) > 0);
  const rateTyped = noRate && rate !== null && rate > 0;
  /** Why they couldn't be fetched, when it is the same for all of them. */
  const reasons = [...new Set(tickers.map((t) => market.priceFailures[t]).filter(Boolean))];
  const what = [
    noRate && 'the dollar rate',
    tickers.length > 0 && (tickers.length === 1 ? 'a price' : `${tickers.length} prices`),
  ].filter((x) => x !== false);
  const use = () => {
    if (!rateTyped && typed.length === 0) return;
    const said = [
      ...(rateTyped ? [`the USD/ILS rate is ${fmtRate(rate)}`] : []),
      ...typed.map((t) => `${t} is ${fmtUsd(prices[t]!)}`),
    ];
    const text = said.length > 3 ? `${said.length} numbers typed in` : listWords(said);
    actions.change(`${text[0].toUpperCase()}${text.slice(1)}${said.length > 3 ? '.' : ' now.'}`, {
      type: 'setManualPrices',
      prices: Object.fromEntries(typed.map((t) => [t, prices[t]!])),
      asOf: new Date().toISOString(),
      ...(rateTyped && { usdIls: rate }),
    });
    focusSoon('.missing-prices input', '#orders-title', '#invest-amount');
  };
  return (
    <section className="banner error receipt-note" role="alert">
      <p>
        <strong>{market.loading ? 'Getting prices…' : `Missing: ${listWords(what)}.`}</strong>{' '}
        {!market.loading &&
          !market.priceSetup &&
          (reasons.length === 1 ? `They couldn't be fetched: ${reasons[0]} ` : "They couldn't be fetched. ")}
        Type what your broker shows:
      </p>
      <form
        className="missing-prices"
        onSubmit={(e) => {
          e.preventDefault();
          use();
        }}
      >
        {noRate && (
          <label className="missing-row">
            <span>USD/ILS rate</span>
            <NumberField value={rate} onChange={setRate} className="narrow" aria-label="USD/ILS rate" placeholder="e.g. 3.70" />
          </label>
        )}
        {tickers.map((t) => (
          <label key={t} className="missing-row">
            <span className="ticker">{t}</span>
            <NumberField
              value={prices[t] ?? null}
              onChange={(v) => setPrices((p) => ({ ...p, [t]: v }))}
              prefix="$"
              decimals={2}
              className="narrow"
              aria-label={`Price of ${t} in USD`}
            />
          </label>
        ))}
        <button type="submit" className="small" disabled={!rateTyped && typed.length === 0}>
          {tickers.length === 0 ? 'Use this rate' : tickers.length === 1 && !noRate ? 'Use this price' : 'Use these numbers'}
        </button>
      </form>
      <PriceSetup when beside />
    </section>
  );
}
