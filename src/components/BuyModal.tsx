import { useState } from 'react';
import type { Transaction } from '../types';
import { transactionFromBuy } from '../engine';
import { allTickers, useApp } from '../state/AppState';
import { newId } from '../lib/ids';
import { dateFieldIso, fmtIls, fmtOrderShares, fmtRate, fmtUsd, isTicker, isZeroMoney, listWords, normalizeTicker, todayLocal } from '../lib/format';
import { loadDraft, usableDraft } from '../lib/investDraft';
import { navigateTo } from '../lib/router';
import { soldNear } from '../lib/washSale';
import { AmountLine } from './AmountLine';
import { Modal } from './Modal';
import { NumberField, UNREADABLE, useUnreadable } from './NumberField';
import { TickerCheckNote, useTickerChecks } from './TickerCheckNote';
import { BoughtBackNote } from './WashSaleNote';

interface Props {
  /** Buy for this category only; otherwise for any of them. */
  categoryId?: string;
  /** The stock to start with. */
  ticker?: string;
  onClose: () => void;
}

/** In the list of stocks: one the categories don't have yet, typed by its ticker. */
const ANOTHER = '+';

/**
 * Records shares that were bought in the broker app without the Invest page's plan: they are added to the
 * categories they were bought for, and each pays for its own, from its cash or with new money.
 */
export function BuyModal({ categoryId, ticker: initialTicker, onClose }: Props) {
  const { data, actions } = useApp();
  const buyers = data.categories.filter((c) => categoryId === undefined || c.id === categoryId);
  const known = allTickers(buyers);
  const marketPrice = (t: string) => data.prices[t]?.priceUsd ?? null;
  /** Orders the Invest page suggested, that may be the ones bought: they are recorded there, already filled in. */
  const [planned] = useState(() => (usableDraft(loadDraft(), data.transactions)?.saved.plan.orders.length ?? 0) > 0);

  const [startChoice] = useState(initialTicker ?? (known.length === 0 ? ANOTHER : ''));
  const [choice, setChoice] = useState(startChoice);
  const [typed, setTyped] = useState('');
  const ticker = choice === ANOTHER ? normalizeTicker(typed) : choice;
  const tickerChecks = useTickerChecks();
  const needsCheck = (t: string) => isTicker(t) && data.settings.priceProvider !== 'manual' && !(t in data.prices);
  /** Shares bought, by category. */
  const [shares, setShares] = useState<Record<string, number | null>>({});
  /** The price typed; until then the field shows the market price of the stock chosen. */
  const [typedPrice, setTypedPrice] = useState<{ value: number | null } | null>(null);
  const [startRate] = useState(data.fx?.usdIls ?? null);
  const [rate, setRate] = useState<number | null>(startRate);
  /** Where the money came from; asked only when a category that bought has cash. */
  const [paidWith, setPaidWith] = useState<'new' | 'cash' | null>(null);
  const [startDate] = useState(todayLocal);
  const [date, setDate] = useState(startDate);
  const [note, setNote] = useState('');
  /** Categories whose shares can't be read as a number: not taken as empty. */
  const { unreadable, trackReadable } = useUnreadable();

  const check = tickerChecks.checks[ticker];
  const checked = check && check !== 'checking' && check.status === 'ok' ? check : null;
  const price = typedPrice ? typedPrice.value : (marketPrice(ticker) ?? checked?.priceUsd ?? null);
  const chooseStock = (c: string) => {
    setChoice(c);
    setTypedPrice(null);
  };
  const typeTicker = (t: string) => {
    setTyped(t);
    setTypedPrice(null);
  };

  const fee = data.settings.fxFeePercent;
  const isoDate = dateFieldIso(date);
  const got = buyers.filter((c) => (shares[c.id] ?? 0) > 0);
  const total = got.reduce((s, c) => s + shares[c.id]!, 0);
  const sharesError = (id: string) =>
    unreadable.has(id) ? UNREADABLE : (shares[id] ?? 0) < 0 ? "Shares can't be negative." : null;
  const withCash = got.filter((c) => c.cashIls > 0 && !isZeroMoney(c.cashIls));
  /** Why the purchase can't be recorded yet, said next to the button. */
  const blockedBecause =
    choice === ''
      ? 'Choose the stock you bought.'
      : !isTicker(ticker)
        ? 'Enter the ticker of the stock, e.g. VOO.'
        : buyers.some((c) => sharesError(c.id))
          ? 'Check the shares bought.'
          : got.length === 0
            ? 'Enter how many shares you bought.'
            : !(price !== null && price > 0)
              ? 'Enter the price you paid.'
              : !(rate !== null && rate > 0)
                ? 'Enter the USD/ILS rate you got.'
                : withCash.length > 0 && paidWith === null
                  ? 'Choose where the money came from.'
                  : isoDate === null
                    ? 'Enter the date.'
                    : null;

  const purchase: Transaction | null = blockedBecause
    ? null
    : transactionFromBuy(
        data.categories,
        {
          ticker,
          shares: Object.fromEntries(got.map((c) => [c.id, shares[c.id]!])),
          priceUsd: price!,
          usdIls: rate!,
          fxFeePercent: fee,
          fromCash: withCash.length > 0 && paidWith === 'cash',
          date: isoDate!,
          note,
        },
        // Named when it is recorded.
        'new',
      );
  const newMoney = purchase ? purchase.cash.reduce((s, c) => s + c.newMoneyIls, 0) : 0;
  const fromCash = purchase
    ? purchase.cash.flatMap((c) => {
        const used = c.spentIls - c.newMoneyIls;
        return isZeroMoney(used) ? [] : [`${fmtIls(used)} of ${buyers.find((x) => x.id === c.categoryId)?.name}'s cash`];
      })
    : [];
  const spent = purchase ? purchase.cash.reduce((s, c) => s + c.spentIls, 0) : 0;

  const record = () => {
    if (!purchase) return;
    // The price just found for a stock that is new here, so it isn't fetched again.
    if (checked && !(ticker in data.prices)) actions.addPrices({ [ticker]: checked.quote });
    actions.change(
      `Purchase recorded: ${fmtOrderShares(total)} ${ticker} for ${listWords(got.map((c) => c.name))}, ${fmtIls(spent)}.`,
      { type: 'recordTransaction', tx: { ...purchase, id: newId() } },
    );
    onClose();
  };
  const edited =
    choice !== startChoice ||
    typed !== '' ||
    Object.values(shares).some((n) => n !== null) ||
    unreadable.size > 0 ||
    typedPrice !== null ||
    rate !== startRate ||
    paidWith !== null ||
    date !== startDate ||
    note !== '';
  const only = categoryId !== undefined ? buyers[0] : undefined;

  return (
    <Modal
      title={only ? `Record a purchase for ${only.name}` : 'Record a purchase'}
      onClose={onClose}
      keepOpen={edited}
      footer={
        <>
          {blockedBecause && <span className={`${edited ? 'error-text' : 'muted'} footer-reason`}>{blockedBecause}</span>}
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="buy-form" disabled={!purchase}>
            Record purchase
          </button>
        </>
      }
    >
      <form
        id="buy-form"
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          record();
        }}
      >
        <p className="muted">Buy in your broker app first, then write here what was bought.</p>
        {planned && (
          <div className="banner info">
            You have orders waiting on the Invest page. If those are what you bought,{' '}
            <button
              type="button"
              className="link-button"
              onClick={() => {
                onClose();
                navigateTo('invest');
              }}
            >
              record them there
            </button>
            : they are already filled in. A purchase recorded here clears them.
          </div>
        )}
        <label className="field">
          Stock
          <select value={choice} onChange={(e) => chooseStock(e.target.value)}>
            {choice === '' && <option value="">Choose a stock…</option>}
            {(choice === '' || choice === ANOTHER || known.includes(choice) ? known : [choice, ...known]).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
            <option value={ANOTHER}>Another stock…</option>
          </select>
        </label>
        {choice === ANOTHER && (
          <div className="field">
            <label className="field">
              Its ticker
              <input
                type="text"
                className="ticker-input"
                value={typed}
                placeholder="AMZN"
                autoCapitalize="characters"
                spellCheck={false}
                autoFocus={startChoice !== ANOTHER}
                onChange={(e) => typeTicker(e.target.value.toUpperCase())}
                onBlur={() => {
                  if (needsCheck(ticker)) void tickerChecks.check(ticker);
                }}
              />
            </label>
            {needsCheck(ticker) && (
              <TickerCheckNote
                ticker={ticker}
                check={check}
                onUse={(t) => {
                  typeTicker(t);
                  if (needsCheck(t)) void tickerChecks.check(t);
                }}
              />
            )}
          </div>
        )}

        <fieldset className="plain-fieldset amount-lines">
          <legend>{only ? 'Shares bought' : 'Shares bought for'}</legend>
          {buyers.map((c) => (
            <AmountLine
              key={c.id}
              name={
                <>
                  <span className="dot" style={{ background: c.color }} />
                  {c.name}
                </>
              }
              has={ticker ? `has ${fmtOrderShares(c.holdings[ticker] ?? 0)}` : ''}
              value={shares[c.id] ?? null}
              label={`Shares${ticker ? ` of ${ticker}` : ''} bought for ${c.name}`}
              autoFocus={initialTicker !== undefined && c === buyers[0]}
              error={sharesError(c.id)}
              onChange={(v) => setShares((s) => ({ ...s, [c.id]: v }))}
              onValidityChange={trackReadable(c.id)}
            />
          ))}
        </fieldset>
        {data.settings.wholeShares && total > 0 && Math.abs(total - Math.round(total)) > 1e-6 && (
          <p className="warn-text" role="status">
            That's {fmtOrderShares(total)} shares in all, and your broker trades whole shares. Check it against the broker
            app.
          </p>
        )}

        <div className="row align-start">
          <label className="field">
            Price per share
            <NumberField
              className="narrow"
              prefix="$"
              decimals={2}
              value={price}
              onChange={(v) => setTypedPrice({ value: v })}
              aria-label="Price per share paid in USD"
            />
          </label>
          <label className="field">
            USD/ILS rate
            <NumberField className="narrow" value={rate} onChange={setRate} aria-label="USD/ILS rate you got" />
          </label>
        </div>

        {withCash.length > 0 && (
          <fieldset className="choices">
            <legend>Where did the money come from?</legend>
            <label className="choice">
              <input type="radio" name="paid-with" checked={paidWith === 'new'} onChange={() => setPaidWith('new')} />
              <span>
                New money
                <span className="muted small-text">The cash in the app stays as it is.</span>
              </span>
            </label>
            <label className="choice">
              <input type="radio" name="paid-with" checked={paidWith === 'cash'} onChange={() => setPaidWith('cash')} />
              <span>
                Cash that was waiting
                <span className="muted small-text">
                  {withCash.map((c) => `${c.name} has ${fmtIls(c.cashIls)}`).join(', ')}. If it isn't enough, the rest counts as new
                  money.
                </span>
              </span>
            </label>
          </fieldset>
        )}

        <div className="row align-start">
          <label className="field">
            Date
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field grow">
            Note (optional)
            <input type="text" value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        </div>

        {purchase && (
          <div className="banner info" role="status">
            {fmtOrderShares(total)} {ticker} for {fmtUsd(total * price!)} at {fmtRate(rate!)}
            {fee > 0 && ` + ${fee}% fee`}: <strong>{fmtIls(spent)}</strong>, paid with{' '}
            {listWords([...fromCash, ...(isZeroMoney(newMoney) ? [] : [fromCash.length > 0 ? `${fmtIls(newMoney)} of new money` : 'new money'])])}.
          </div>
        )}
        {isoDate && isTicker(ticker) && <BoughtBackNote sold={soldNear(data.transactions, [ticker], isoDate)} />}
      </form>
    </Modal>
  );
}
