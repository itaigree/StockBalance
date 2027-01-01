import { useState } from 'react';
import type { Category } from '../types';
import { useApp } from '../state/AppState';
import { fmtIls, isZeroMoney } from '../lib/format';
import { shortRule } from '../lib/rules';
import { NumberField, UNREADABLE } from './NumberField';
import { RateForm } from './RateForm';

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
  onToggleRest: () => void;
}) {
  const cash = category.cashIls;
  const changed = (edited || isRest) && Math.abs(amount - usual) >= 0.01;
  const rule = changed
    ? `changed from ${fmtIls(usual, usual % 1 === 0)}`
    : restTaken && category.contribution.kind === 'remainder'
      ? 'stays as it is this round'
      : shortRule(category.contribution);
  // The amount and the words after it: the amount never breaks across lines, the words may.
  const cashNote: [string, string] | null = isZeroMoney(cash)
    ? null
    : cash > 0
      ? useCash
        ? [`+${fmtIls(cash)}`, ' from before']
        : [fmtIls(cash), ' from before, not used']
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
        </div>
      </div>
      <div className="amount-cell">
        {(isRest || category.contribution.kind !== 'remainder') && (
          <button
            type="button"
            className="rest-toggle"
            aria-pressed={isRest}
            aria-label={isRest ? `${category.name} gets the rest` : `Give the rest to ${category.name}`}
            title={isRest ? 'Stop giving this category the rest' : 'Give this category whatever is left of the amount'}
            onClick={onToggleRest}
          >
            {isRest ? 'gets the rest' : 'the rest'}
          </button>
        )}
        {isRest ? (
          <span className="rest-amount" role="group" aria-label={`New money for ${category.name}`}>
            <span className="affix">₪</span>
            {amount.toLocaleString('en-US', { maximumFractionDigits: 2 })}
          </span>
        ) : (
          <NumberField
            // While the typed amount can't be read it stays as typed (not replaced by the 0 it counts as).
            value={unreadable ? null : amount}
            onChange={onChange}
            prefix="₪"
            aria-label={`New money for ${category.name}`}
            onValidityChange={onValidityChange}
          />
        )}
      </div>
      {amount < 0 && <div className="error-text line-error">0 or more.</div>}
      {unreadable && !isRest && <div className="error-text line-error">{UNREADABLE}</div>}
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
        <div className="row">
          <button type="button" className="link-button" onClick={onChangeTotal}>
            {able.length > 0 ? 'Or change' : 'Change'} the amount to invest to {fmtIls(sum)}
          </button>
        </div>
      )}
    </div>
  );
}

export function MissingRate() {
  const { market } = useApp();
  return (
    <section className="banner error receipt-note" role="alert">
      <strong>The USD/ILS exchange rate is missing.</strong>{' '}
      {market.fxError ? `${market.fxError} ` : ''}Type the rate your broker shows:
      <div className="missing-prices">
        <RateForm />
      </div>
    </section>
  );
}

export function MissingPrices({ tickers }: { tickers: string[] }) {
  const { market } = useApp();
  /** Why they couldn't be fetched, when it is the same for all of them. */
  const reasons = [...new Set(tickers.map((t) => market.priceFailures[t]).filter(Boolean))];
  return (
    <section className="banner error receipt-note" role="alert">
      <strong>{market.loading ? 'Getting prices…' : 'Some prices are missing.'}</strong>{' '}
      {!market.priceSetup && reasons.length === 1 && `They couldn't be fetched: ${reasons[0]} `}
      {market.priceSetup ? 'Set prices up below, or type the prices your broker shows:' : 'Type the prices your broker shows:'}
      <div className="missing-prices">
        {tickers.map((t) => (
          <MissingPriceRow key={t} ticker={t} />
        ))}
      </div>
    </section>
  );
}

function MissingPriceRow({ ticker }: { ticker: string }) {
  const { actions } = useApp();
  const [price, setPrice] = useState<number | null>(null);
  return (
    <form
      className="inline-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (price !== null && price > 0) actions.setManualPrice(ticker, price);
      }}
    >
      <span className="ticker">{ticker}</span>
      <NumberField value={price} onChange={setPrice} prefix="$" className="narrow" aria-label={`Price of ${ticker} in USD`} />
      <button type="submit" className="small" disabled={price === null || !(price > 0)}>
        Use this price
      </button>
    </form>
  );
}
