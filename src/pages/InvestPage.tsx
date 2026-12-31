import { useEffect, useMemo, useRef, useState } from 'react';
import type { BuyStrategy, Category } from '../types';
import { mergedTargets, planPurchase, splitContribution, transactionFromPlan, type PlanResult } from '../engine';
import { allTickers, priceMap, useApp } from '../state/AppState';
import { navigateTo } from '../lib/router';
import { fmtAgo, fmtDateTime, fmtIls, fmtOrderShares, fmtRate, fmtUsd, isZeroMoney } from '../lib/format';
import { newId } from '../lib/ids';
import {
  categoriesKey,
  clearDraft,
  loadDraft,
  planStillFits,
  purchasesKey,
  purchasesOf,
  saveDraft,
  savePlaced,
  startingOptions,
  usableDraft,
  type InvestInputs,
  type InvestOptions,
  type SavedPlan,
} from '../lib/investDraft';
import { shortRule } from '../lib/rules';
import { soldNear } from '../lib/washSale';
import { MarketBar } from '../components/MarketBar';
import { RateForm } from '../components/RateForm';
import { NumberField, UNREADABLE } from '../components/NumberField';
import { CategoryDetails, Chevron, ReceiptOrders } from '../components/PlanResultView';
import { ChooseStocksModal } from '../components/ChooseStocksModal';
import { RecordPurchaseModal } from '../components/RecordPurchaseModal';
import { BuyStrategyChoice } from '../components/BuyStrategyChoice';
import { UndoModal } from '../components/AllPurchases';
import { useBackup } from '../components/Backup';
import './InvestPage.css';

export function InvestPage() {
  const { data, actions } = useApp();
  const { categories, settings } = data;

  // A plan saved earlier (e.g. before placing the orders and reloading) is restored as it was.
  const purchases = purchasesOf(data.transactions);
  const latestTxId = purchases.at(-1)?.id ?? null;
  const [draft] = useState(() => usableDraft(loadDraft(), data.transactions));
  const restored = draft?.inputs;
  const [total, setTotal] = useState<number | null>(restored?.total ?? null);
  /** Amounts the user typed for this purchase (category id → ILS). */
  const [overrides, setOverrides] = useState<Record<string, number | null>>(restored?.overrides ?? {});
  /** The category that gets "all the rest": the total minus every other category's amount. */
  const [restId, setRestId] = useState<string | null>(restored?.restId ?? null);
  const [useCash, setUseCash] = useState(restored?.useCash ?? true);
  const settingsOptions: InvestOptions = {
    wholeShares: settings.wholeShares,
    minOrder: settings.minOrderUsd,
    maxTickers: settings.maxTickersPerPurchase,
    feePercent: settings.fxFeePercent,
    strategy: settings.buyStrategy,
  };
  const [opened] = useState(() => startingOptions(draft, settingsOptions));
  /** Settings changed since the restored plan was made: its orders use the options from then, not the ones shown below. */
  const optionsChangedSince =
    restored !== undefined &&
    (Object.keys(opened) as (keyof InvestOptions)[]).some((k) => restored[k] !== undefined && restored[k] !== opened[k]);
  const [wholeShares, setWholeShares] = useState(opened.wholeShares);
  const [minOrder, setMinOrder] = useState<number | null>(opened.minOrder);
  const [maxTickers, setMaxTickers] = useState<number | null>(opened.maxTickers);
  const [feePercent, setFeePercent] = useState<number | null>(opened.feePercent);
  const [rateOverride, setRateOverride] = useState<number | null>(restored?.rateOverride ?? null);
  /** Stocks unticked in the orders list: skipped this time, their money goes to the other stocks. */
  const [excluded, setExcluded] = useState<string[]>(restored?.excluded ?? []);
  /** The only stocks to buy, chosen by the user (null: the app chooses). Each category's money is divided between them. */
  const [chosen, setChosen] = useState<string[] | null>(restored?.chosen ?? null);
  const [choosing, setChoosing] = useState(false);
  /** Stocks sold in the last 30 days that the user buys anyway. */
  const [buyBack, setBuyBack] = useState<string[]>(restored?.buyBack ?? []);
  const [strategy, setStrategy] = useState<BuyStrategy>(opened.strategy);
  /** Orders marked as placed in the broker (`orderKey`); kept with the saved plan, not an input. */
  const [placed, setPlaced] = useState<string[]>(draft?.placed ?? []);
  /**
   * The restored plan, shown instead of recalculating until the user changes something — only if
   * the categories are still as they were when it was made.
   */
  const catsKey = categoriesKey(categories);
  /** Why the shown plan is kept as it was: restored after a reload, or prices changed while it was shown. */
  const [frozenBy, setFrozenBy] = useState<'reload' | 'prices'>('reload');
  const [frozen, setFrozen] = useState<SavedPlan | null>(() =>
    draft && planStillFits(draft.saved, categories) ? draft.saved : null,
  );
  /** The plan being recorded, as it was when "I made a purchase" was pressed (prices may change meanwhile). */
  const [recording, setRecording] = useState<SavedPlan | null>(null);
  /** What this page just recorded, for the banner and its Undo. */
  const [recorded, setRecorded] = useState<{ kind: 'purchase' | 'cash'; txId: string } | null>(null);
  const [undoing, setUndoing] = useState(false);
  const recordedTx = recorded ? data.transactions.find((t) => t.id === recorded.txId) : undefined;

  // A purchase recorded or undone elsewhere (e.g. in another tab, also an older one) while this page
  // is open: start over, so the same money isn't planned — and recorded — twice.
  const txKey = purchases.map((t) => t.id).join('\u0000');
  const seenTxKey = useRef(txKey);
  useEffect(() => {
    if (seenTxKey.current === txKey) return;
    seenTxKey.current = txKey;
    startOver();
    // The banner's Undo is for the purchase recorded here, while it is still the newest one.
    if (recorded?.txId !== latestTxId) {
      setRecorded(null);
      setUndoing(false);
    }
    // Only a change in the purchases matters here.
  }, [txKey]);
  /**
   * Number fields whose text can't be read ("total", "amount:<category id>", "minOrder", "maxTickers",
   * "rate", "fee"): nothing is planned until they're fixed, instead of reading them as empty.
   */
  const [unreadable, setUnreadable] = useState<Set<string>>(new Set());
  const trackReadable = (id: string) => (valid: boolean) =>
    setUnreadable((s) => {
      if (valid !== s.has(id)) return s;
      const next = new Set(s);
      if (valid) next.delete(id);
      else next.add(id);
      return next;
    });
  /** The categories' amounts go back to the rules: what was typed in them no longer counts. */
  const forgetAmountText = () =>
    setUnreadable((s) =>
      [...s].some((id) => id.startsWith('amount:')) ? new Set([...s].filter((id) => !id.startsWith('amount:'))) : s,
    );
  /** A new round: no amounts, nothing skipped, chosen or placed, and the options and the rate as they are by default. */
  const startOver = () => {
    setRecording(null);
    setFrozen(null);
    setTotal(null);
    setOverrides({});
    setRestId(null);
    setExcluded([]);
    setChosen(null);
    setChoosing(false);
    setBuyBack([]);
    setPlaced([]);
    setRateOverride(null);
    setWholeShares(settingsOptions.wholeShares);
    setMinOrder(settingsOptions.minOrder);
    setMaxTickers(settingsOptions.maxTickers);
    setFeePercent(settingsOptions.feePercent);
    setStrategy(settingsOptions.strategy);
    forgetAmountText();
    clearDraft();
  };
  const backup = useBackup();
  const [backedUp, setBackedUp] = useState(false);

  const inputs: InvestInputs = {
    total,
    overrides,
    restId,
    useCash,
    wholeShares,
    minOrder,
    maxTickers,
    feePercent,
    rateOverride,
    excluded,
    chosen,
    buyBack,
    strategy,
  };
  // Any change to the inputs or the categories means planning again.
  const inputsKey = JSON.stringify(inputs) + catsKey;
  const lastInputsKey = useRef(inputsKey);
  useEffect(() => {
    if (lastInputsKey.current === inputsKey) return;
    lastInputsKey.current = inputsKey;
    setFrozen(null);
  }, [inputsKey]);

  const usdIls = rateOverride ?? data.fx?.usdIls ?? null;
  const split = useMemo(() => splitContribution(total ?? 0, categories), [total, categories]);
  const rest = restId !== null && categories.some((c) => c.id === restId) ? restId : null;
  // A typed amount comes out of the total first; the categories still on their rules share what is
  // left by those rules, so "whatever is left" really gets what is left. (With a category taking "all
  // the rest", that one absorbs the difference instead.)
  const typedIls = categories.reduce((s, c) => (c.id in overrides ? s + (overrides[c.id] ?? 0) : s), 0);
  const ruleSplit =
    rest === null && categories.some((c) => c.id in overrides)
      ? splitContribution(
          Math.max(0, (total ?? 0) - typedIls),
          categories.filter((c) => !(c.id in overrides)),
        )
      : split;
  const newMoney: Record<string, number> = {};
  const budgets: Record<string, number> = {};
  for (const c of categories) {
    newMoney[c.id] = c.id in overrides ? (overrides[c.id] ?? 0) : (ruleSplit.amounts[c.id] ?? 0);
  }
  if (rest !== null) {
    const others = categories.reduce((s, c) => (c.id === rest ? s : s + newMoney[c.id]), 0);
    newMoney[rest] = Math.max(0, Math.round(((total ?? 0) - others) * 100) / 100);
  }
  for (const c of categories) {
    // Carried-over cash counts both ways: leftovers add to the budget, an earlier overspend reduces it.
    budgets[c.id] = Math.max(0, newMoney[c.id] + (useCash ? c.cashIls : 0));
  }
  const sumNew = Object.values(newMoney).reduce((a, b) => a + b, 0);
  const hasCash = categories.some((c) => !isZeroMoney(c.cashIls));
  const edited = Object.keys(overrides).length > 0 || rest !== null;
  // Started with new money, or with an amount typed (even 0) when there is cash from before to invest.
  const started =
    (total ?? 0) > 0 ||
    Object.values(overrides).some((v) => (v ?? 0) > 0) ||
    ((total !== null || edited) && Object.values(budgets).some((b) => b > 0));
  /** Fields still shown whose text can't be read (a category's amount is hidden while it gets the rest). */
  const unreadableShown = [...unreadable].filter((id) => {
    if (!id.startsWith('amount:')) return true;
    const cid = id.slice('amount:'.length);
    return cid !== rest && categories.some((c) => c.id === cid);
  });
  const unreadableOption = unreadableShown.some((id) => ['minOrder', 'maxTickers', 'rate', 'fee'].includes(id));
  const unreadableAmount = unreadableShown.some((id) => id === 'total' || id.startsWith('amount:'));

  // Empty means none: no minimum, no limit, no fee.
  const optionsValid =
    !unreadableOption &&
    (minOrder === null || minOrder >= 0) &&
    (maxTickers === null || (Number.isInteger(maxTickers) && maxTickers >= 1)) &&
    (feePercent === null || (feePercent >= 0 && feePercent <= 100));
  const negativeAmount = (total ?? 0) < 0 || Object.values(overrides).some((v) => v !== null && v < 0);
  const amountsValid = !unreadableAmount && !negativeAmount;
  /** The categories' amounts, as typed, don't add up to the total: there is nothing honest to plan. */
  const mismatch = edited && total !== null && !unreadableAmount && Math.abs(sumNew - total) >= 0.01;

  const prices = useMemo(() => priceMap(data.prices), [data.prices]);
  // Planning takes a few milliseconds, so it simply runs on every change.
  const missingPrices = [
    ...new Set(
      categories
        .filter((c) => budgets[c.id] > 0)
        .flatMap((c) => [
          ...c.targets.filter((t) => t.percent > 0).map((t) => t.ticker),
          ...Object.keys(c.holdings).filter((t) => c.holdings[t] > 0),
        ])
        .filter((t) => !(t in prices)),
    ),
  ].sort();
  const funded = categories.filter((c) => budgets[c.id] > 0);
  /** The stocks there is money for this round. */
  const buyable = [...new Set(funded.flatMap((c) => mergedTargets(c).map((t) => t.ticker)))];
  /** Stocks sold in the last 30 days: the app doesn't buy them back by itself (US wash sale rule). */
  const sold = soldNear(data.transactions, allTickers(categories), new Date().toISOString());
  /** Stocks not to buy when these are skipped and only those are chosen (null: the app chooses). */
  const leaveOut = (skipped: string[], only: string[] | null) =>
    [
      ...new Set([...skipped, ...buyable.filter((t) => (only ? !only.includes(t) : sold.has(t) && !buyBack.includes(t)))]),
    ].sort();
  const planWith = (skipped: string[], only: string[] | null): PlanResult | null =>
    usdIls !== null && usdIls > 0 && optionsValid && amountsValid && missingPrices.length === 0
      ? planPurchase({
          categories,
          prices,
          usdIls,
          fxFeePercent: feePercent ?? 0,
          budgetsIls: budgets,
          options: {
            wholeShares,
            excludeTickers: leaveOut(skipped, only),
            // How few and how large the orders are is for when the app chooses the stocks.
            ...(only
              ? { minOrderUsd: 0, maxTickers: null, spendAll: true }
              : { minOrderUsd: minOrder ?? 0, maxTickers, strategy }),
          },
        })
      : null;
  const livePlan = started ? planWith(excluded, chosen) : null;
  // No plan (not even the restored one) while a number can't be read.
  const shown: SavedPlan | null =
    unreadableShown.length > 0 || mismatch
      ? null
      : (frozen ??
        (livePlan && usdIls !== null
          ? { savedAt: '', plan: livePlan, newMoneyIls: newMoney, usdIls, fxFeePercent: feePercent ?? 0 }
          : null));
  const plan = shown?.plan ?? null;

  // Prices or the rate changed (e.g. "Refresh prices") while orders are on screen: keep the plan the
  // person may be placing, and offer to recalculate, instead of changing the orders under them.
  // Only the numbers count: a refresh that brings the same ones changes nothing here.
  const marketKey = JSON.stringify([Object.entries(prices).sort(([a], [b]) => (a < b ? -1 : 1)), data.fx?.usdIls ?? null]);
  const lastMarketKey = useRef(marketKey);
  const lastShown = useRef<SavedPlan | null>(null);
  /** The categories that plan was made for. */
  const lastShownCats = useRef(catsKey);
  /** Set when the check below freezes the plan, until the next render shows it as `frozen`. */
  const freezing = useRef(false);
  useEffect(() => {
    if (lastMarketKey.current === marketKey) return;
    lastMarketKey.current = marketKey;
    // Another tab may change the categories together with the prices: that plan no longer fits.
    const before = lastShownCats.current === catsKey ? lastShown.current : null;
    if (!frozen && before && before.plan.errors.length === 0 && before.plan.orders.length > 0) {
      freezing.current = true;
      setFrozenBy('prices');
      setFrozen({ ...before, savedAt: new Date().toISOString() });
    }
  }, [marketKey]);
  // After the check above, so it still sees the plan from before the prices changed.
  useEffect(() => {
    lastShown.current = shown;
    lastShownCats.current = catsKey;
  });

  // Keep the latest plan so it survives a reload; forget it once there is nothing to plan. While an
  // amount or option is being corrected, the last good plan stays saved.
  const planKey = livePlan && shown ? JSON.stringify({ ...shown, savedAt: '' }) : '';
  /** The total of the plan saved last (null when it was made from the categories' amounts alone). */
  const savedTotal = useRef<number | null>(restored?.total ?? null);
  const inputsOk = optionsValid && amountsValid && !mismatch;
  useEffect(() => {
    // In the render where new prices arrive, `shown` is already recalculated and `frozen` not set yet:
    // the draft must stay the plan on screen, or a reload would bring back orders nobody placed.
    const keep = frozen !== null || freezing.current;
    freezing.current = false;
    if (keep) return;
    // Emptying the total of the saved plan forgets it; an amount being corrected (unreadable or below
    // 0) doesn't, also when the plan was made from the categories' amounts alone.
    const clearedTotal = total === null && !unreadable.has('total') && savedTotal.current !== null;
    if (!started) {
      if (clearedTotal || (!unreadableAmount && !negativeAmount)) clearDraft();
      return;
    }
    if (!inputsOk) {
      if (clearedTotal) clearDraft();
      return;
    }
    if (!shown || shown.plan.errors.length > 0 || shown.plan.orders.length === 0) {
      clearDraft();
      return;
    }
    savedTotal.current = total;
    saveDraft({
      inputs,
      settings: settingsOptions,
      placed,
      saved: {
        ...shown,
        savedAt: new Date().toISOString(),
        categoriesKey: catsKey,
        lastTxId: latestTxId,
        purchasesKey: purchasesKey(data.transactions),
      },
    });
    // `inputs`, `shown`, the categories and the purchases are fully described by these keys.
  }, [frozen, started, inputsOk, inputsKey, planKey, latestTxId, unreadable]);
  // Placed orders change nothing in the plan: they are only added to the draft already saved.
  const firstPlaced = useRef(true);
  useEffect(() => {
    if (firstPlaced.current) {
      firstPlaced.current = false;
      return;
    }
    savePlaced(placed);
  }, [placed]);

  /** The recorded-purchase banner, which takes focus once something is recorded. */
  const recapRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (recorded) recapRef.current?.focus();
  }, [recorded?.txId]);

  const afterRecording = (kind: 'purchase' | 'cash', txId: string) => {
    startOver();
    setRecorded({ kind, txId });
    setBackedUp(false);
    window.scrollTo?.(0, 0);
  };

  const keepAsCash = () => {
    if (!shown) return;
    const tx = transactionFromPlan(
      shown.plan,
      { orders: [], usdIls: shown.usdIls, fxFeePercent: shown.fxFeePercent, date: new Date().toISOString(), newMoneyIls: shown.newMoneyIls },
      newId(),
    );
    actions.recordTransaction(tx);
    afterRecording('cash', tx.id);
  };

  if (categories.length === 0) {
    return (
      <>
        <h1>Invest</h1>
        <section className="card empty">
          <p>Set up your categories first: what each part of your money is for and which stocks it should hold.</p>
          <button type="button" onClick={() => navigateTo('categories')}>
            Set up categories
          </button>
        </section>
      </>
    );
  }

  const settingsDiffer =
    wholeShares !== settings.wholeShares ||
    (minOrder ?? 0) !== settings.minOrderUsd ||
    maxTickers !== settings.maxTickersPerPurchase ||
    (feePercent ?? 0) !== settings.fxFeePercent ||
    strategy !== settings.buyStrategy;
  /** The options that differ from the defaults in Settings, for the folded Options line. */
  const changedOptions = [
    strategy !== settings.buyStrategy && (strategy === 'fewest' ? 'Fewest orders' : 'Balance all stocks'),
    wholeShares !== settings.wholeShares && (wholeShares ? 'whole shares' : 'fractional shares'),
    (minOrder ?? 0) !== settings.minOrderUsd && (minOrder ? `orders of at least ${fmtUsd(minOrder, true)}` : 'no minimum order'),
    maxTickers !== settings.maxTickersPerPurchase &&
      (maxTickers ? `at most ${maxTickers} different stock${maxTickers === 1 ? '' : 's'}` : 'any number of stocks'),
    (feePercent ?? 0) !== settings.fxFeePercent && `${feePercent ?? 0}% conversion fee`,
    rateOverride !== null && usdIls !== null && `rate ${fmtRate(usdIls)}`,
  ].filter((x): x is string => typeof x === 'string');

  const toInvest = Object.values(budgets).reduce((a, b) => a + b, 0);
  const resetToRules = () => {
    setOverrides({});
    setRestId(null);
    forgetAmountText();
  };
  const canRecord = !!plan && !!shown && plan.errors.length === 0 && plan.orders.length > 0;
  const recordedOrders = recordedTx?.orders ?? [];
  const recordedCash = recordedTx
    ? data.categories.filter((c) => recordedTx.cash.some((x) => x.categoryId === c.id) && !isZeroMoney(c.cashIls))
    : [];

  // Why there is nothing to buy yet, shown where the orders would be.
  const blockers: React.ReactNode[] = [];
  if (unreadableShown.length > 0) {
    blockers.push(
      <div key="unreadable" className="banner warn receipt-note" role="alert">
        Some numbers can't be read{unreadableOption ? ' (see the Options)' : ''}. Use digits and a dot for decimals, e.g. 2.5,
        to see what to buy.
      </div>,
    );
  } else if (negativeAmount) {
    blockers.push(
      <div key="negative" className="banner warn receipt-note" role="alert">
        An amount is below 0. Enter 0 or more to see what to buy.
      </div>,
    );
  } else if (mismatch && total !== null) {
    blockers.push(
      <div key="mismatch" className="banner warn receipt-note" role="alert">
        {sumNew < total
          ? `${fmtIls(total - sumNew)} of the ${fmtIls(total)} isn't assigned to any category.`
          : `The categories' amounts add up to ${fmtIls(sumNew)}, which is more than the ${fmtIls(total)} you entered.`}{' '}
        Change a category's amount, or the amount to invest, to see what to buy.
        {sumNew > 0 && (
          <div className="row">
            <button
              type="button"
              className="small"
              onClick={() => {
                // Keep every category's amount as it is now (a new total would split the rules anew).
                setOverrides(Object.fromEntries(categories.filter((c) => c.id !== rest).map((c) => [c.id, newMoney[c.id]])));
                setTotal(Math.round(sumNew * 100) / 100);
              }}
            >
              Change the amount to {fmtIls(sumNew)}
            </button>
          </div>
        )}
      </div>,
    );
  } else if (started && !optionsValid) {
    blockers.push(
      <div key="options" className="banner warn receipt-note" role="alert">
        Check the Options: the minimum order must be 0 or more, the fee between 0 and 100, and max different stocks a whole number.
      </div>,
    );
  }
  if (started && (usdIls === null || !(usdIls > 0))) blockers.push(<MissingRate key="rate" />);
  if (started && missingPrices.length > 0) blockers.push(<MissingPrices key="prices" tickers={missingPrices} />);

  return (
    <div className="invest-page">
      <h1>Invest</h1>

      {recorded && recordedTx && (
        <div className="banner success recap" role="status" tabIndex={-1} ref={recapRef}>
          {recorded.kind === 'purchase' ? (
            <>
              <strong>Purchase recorded:</strong>{' '}
              {recordedOrders.map((o) => `${fmtOrderShares(o.shares)} ${o.ticker}`).join(', ')} for{' '}
              {fmtUsd(recordedOrders.reduce((s, o) => s + o.shares * o.priceUsd, 0))}. Your holdings and cash were
              updated; it's listed on each category's page.
            </>
          ) : (
            "Saved. The money was added to each category's cash and will be included next time."
          )}
          {recordedCash.length > 0 && (
            <div>
              Cash for next time: {recordedCash.map((c) => `${c.name} ${fmtIls(c.cashIls)}`).join(' · ')}
            </div>
          )}
          <div className="recap-actions">
            <button type="button" className="link-button" onClick={() => setUndoing(true)}>
              Undo
            </button>
            {' · '}
            {backedUp ? (
              'Backed up.'
            ) : (
              <button type="button" className="link-button" onClick={async () => setBackedUp(await backup.backUp())}>
                Back up now
              </button>
            )}
          </div>
          {backup.error && <div className="error-text">{backup.error}</div>}
        </div>
      )}
      {undoing && recordedTx && (
        <UndoModal
          tx={recordedTx}
          categories={data.categories}
          onClose={() => setUndoing(false)}
          onConfirm={() => {
            actions.undoTransaction(recordedTx.id);
            setUndoing(false);
            setRecorded(null);
          }}
        />
      )}

      <div className="card receipt">
        <section className="receipt-section" aria-labelledby="money-title">
          <div className="receipt-head-row">
            <h2 id="money-title" className="receipt-head">
              Money in
            </h2>
            {edited && (
              <button type="button" className="link-button" onClick={resetToRules}>
                Reset to rules
              </button>
            )}
          </div>
          <label className="receipt-line amount-line">
            <span className="line-name">Amount to invest</span>
            <NumberField
              className="big"
              value={total}
              onChange={(v) => {
                setTotal(v);
                setRecorded(null);
              }}
              prefix="₪"
              aria-label="Amount to invest in ILS"
              autoFocus={!frozen}
              onValidityChange={trackReadable('total')}
            />
          </label>
          {unreadable.has('total') && <div className="error-text line-error">{UNREADABLE}</div>}
          {categories.map((c) => (
            <CategoryLine
              key={c.id}
              category={c}
              amount={newMoney[c.id]}
              overridden={c.id in overrides}
              isRest={c.id === rest}
              useCash={useCash}
              onChange={(v) => setOverrides((o) => ({ ...o, [c.id]: v }))}
              onValidityChange={trackReadable(`amount:${c.id}`)}
              unreadable={unreadable.has(`amount:${c.id}`)}
              onToggleRest={() => {
                if (c.id === rest) {
                  // Keep the amount it had, as a normal typed amount.
                  setOverrides((o) => ({ ...o, [c.id]: newMoney[c.id] }));
                  setRestId(null);
                } else {
                  setOverrides((o) => {
                    const next = { ...o };
                    delete next[c.id];
                    return next;
                  });
                  setRestId(c.id);
                }
              }}
            />
          ))}
          {hasCash && (
            <label className="checkbox receipt-check">
              <input type="checkbox" checked={useCash} onChange={(e) => setUseCash(e.target.checked)} />
              Include cash left over (or overspent) from earlier purchases
            </label>
          )}
          {!edited && split.warnings.length > 0 && (
            <div className="banner warn receipt-note">
              {split.warnings.map((w) => (
                <div key={w}>{w}</div>
              ))}
            </div>
          )}
          <div className="receipt-subtotal">
            <span>
              To invest
              {useCash && !isZeroMoney(toInvest - sumNew) && (
                <span className="subtotal-note">
                  {fmtIls(sumNew)} {toInvest > sumNew ? '+' : '−'} {fmtIls(Math.abs(toInvest - sumNew))}{' '}
                  {toInvest > sumNew ? 'cash from before' : 'overspent before'}
                </span>
              )}
            </span>
            <span className="num">{fmtIls(toInvest)}</span>
          </div>
        </section>

        {blockers}
        {blockers.length === 0 && !started && (
          <div className="receipt-section receipt-empty">
            <p>Enter an amount to see what to buy.</p>
            {useCash && categories.some((c) => c.cashIls > 0 && !isZeroMoney(c.cashIls)) && (
              <p className="muted">To invest only the cash left from earlier purchases, enter 0.</p>
            )}
          </div>
        )}
        {frozen && shown && (
          <div className="banner info receipt-note" role="status">
            {frozenBy === 'prices' ? (
              <>
                Prices changed after these orders were worked out. They stay as they were, so you can keep placing them.
              </>
            ) : (
              <>
                This is the plan you made {fmtAgo(frozen.savedAt)} ({fmtDateTime(frozen.savedAt)}), with the prices{' '}
                {optionsChangedSince && 'and options '}from then.
                {optionsChangedSince && ' Your Settings changed since.'}
              </>
            )}{' '}
            If you already bought, press "I made a purchase" below.{' '}
            <button type="button" className="link-button" onClick={() => setFrozen(null)}>
              Recalculate with today's prices{optionsChangedSince && ' and options'}
            </button>
          </div>
        )}
        {plan && shown && (
          <ReceiptOrders
            plan={plan}
            categories={categories}
            usdIls={shown.usdIls}
            fxFeePercent={shown.fxFeePercent}
            onKeepCash={Object.values(shown.newMoneyIls).some((v) => v > 0) ? keepAsCash : undefined}
            excluded={excluded}
            onSkip={(t) => setExcluded((xs) => (xs.includes(t) ? xs : [...xs, t].sort()))}
            onUnskip={(t) => setExcluded((xs) => xs.filter((x) => x !== t))}
            placed={placed}
            onTogglePlaced={(k) => setPlaced((ps) => (ps.includes(k) ? ps.filter((p) => p !== k) : [...ps, k]))}
            previewSkipped={(skipped) => (mismatch ? null : planWith(skipped, chosen))}
            sold={sold}
            held={
              chosen
                ? []
                : leaveOut([], null).filter((t) => !excluded.includes(t) && !plan.orders.some((o) => o.ticker === t))
            }
            onBuyBack={(t) => setBuyBack((xs) => [...xs, t].sort())}
            leftOut={leaveOut(excluded, chosen)}
            chosen={chosen !== null}
            onChoose={buyable.length > 0 ? () => setChoosing(true) : undefined}
            onLetAppChoose={() => setChosen(null)}
          />
        )}
      </div>

      {/* What the plan says, for screen readers, whenever it changes. */}
      <div className="visually-hidden" aria-live="polite">
        {plan && shown && plan.errors.length === 0
          ? plan.orders.length > 0
            ? `${plan.orders.length} order${plan.orders.length === 1 ? '' : 's'} to place, ${fmtUsd(plan.totals.spentUsd)}. ${fmtIls(plan.totals.leftoverIls)} stays as cash.`
            : 'Nothing to buy with these amounts this time.'
          : ''}
      </div>

      {canRecord && (
        <button type="button" className="record-button" onClick={() => setRecording(shown)}>
          I made a purchase
        </button>
      )}

      <MarketBar />

      <details className="card fold options">
        <summary>
          <h2>Options</h2>
          <span className="fold-summary">{changedOptions.length > 0 ? `This round: ${changedOptions.join(' · ')}` : 'As in Settings'}</span>
          <Chevron />
        </summary>
        {chosen && (
          <p className="muted">
            You chose what to buy this round, so the way to spend the money, the minimum order and the number of stocks
            below aren't used.
          </p>
        )}
        <BuyStrategyChoice name="strategy" value={strategy} onChange={setStrategy} />
        <div className="options-grid">
          <label className="checkbox options-whole">
            <input type="checkbox" checked={wholeShares} onChange={(e) => setWholeShares(e.target.checked)} />
            My broker only sells whole shares
          </label>
          <label className="field">
            Minimum order
            <NumberField value={minOrder} onChange={setMinOrder} prefix="$" placeholder="0" onValidityChange={trackReadable('minOrder')} />
            <span className="hint">Skip a stock if less than this would be bought this time.</span>
            {minOrder !== null && minOrder < 0 && <span className="error-text">0 or more (or empty).</span>}
            {unreadable.has('minOrder') && <span className="error-text">{UNREADABLE}</span>}
          </label>
          <label className="field">
            Max different stocks per purchase
            <NumberField
              value={maxTickers}
              onChange={setMaxTickers}
              placeholder="no limit"
              className="narrow"
              onValidityChange={trackReadable('maxTickers')}
            />
            <span className="hint">Fewer orders; the stocks that need it most go first.</span>
            {unreadable.has('maxTickers') && <span className="error-text">{UNREADABLE}</span>}
            {maxTickers !== null && !(Number.isInteger(maxTickers) && maxTickers >= 1) && (
              <span className="error-text">A whole number, 1 or more (or empty).</span>
            )}
          </label>
          <label className="field">
            USD/ILS rate for this purchase
            <NumberField
              // While the typed rate can't be read it stays as typed, not replaced by the latest rate.
              value={unreadable.has('rate') ? null : usdIls}
              onChange={(v) => setRateOverride(v)}
              className="narrow"
              onValidityChange={trackReadable('rate')}
            />
            {unreadable.has('rate') && <span className="error-text">{UNREADABLE}</span>}
            <span className="hint">
              {rateOverride !== null ? (
                <button type="button" className="link-button" onClick={() => setRateOverride(null)}>
                  Use the latest rate
                </button>
              ) : (
                'The latest known rate.'
              )}
            </span>
          </label>
          <label className="field">
            Currency conversion fee
            <NumberField
              value={feePercent}
              onChange={setFeePercent}
              suffix="%"
              placeholder="0"
              className="narrow"
              onValidityChange={trackReadable('fee')}
            />
            <span className="hint">What your broker charges on top of the rate.</span>
            {unreadable.has('fee') && <span className="error-text">{UNREADABLE}</span>}
            {feePercent !== null && (feePercent < 0 || feePercent > 100) && (
              <span className="error-text">Between 0 and 100 (or empty).</span>
            )}
          </label>
        </div>
        {settingsDiffer && optionsValid && (
          <button
            type="button"
            className="link-button"
            onClick={() =>
              actions.updateSettings({
                wholeShares,
                minOrderUsd: minOrder ?? 0,
                maxTickersPerPurchase: maxTickers,
                fxFeePercent: feePercent ?? 0,
                buyStrategy: strategy,
              })
            }
          >
            Save these options as the default
          </button>
        )}
      </details>

      {plan && shown && <CategoryDetails plan={plan} categories={categories} wholeShares={wholeShares} excluded={leaveOut(excluded, chosen)} />}

      {choosing && plan && (
        <ChooseStocksModal
          stocks={buyable}
          categories={funded}
          current={plan}
          planFor={(only) => (mismatch ? null : planWith([], only))}
          wholeShares={wholeShares}
          placed={placed}
          sold={sold}
          onChoose={(only) => {
            setChosen(only);
            setExcluded([]);
            setChoosing(false);
          }}
          onClose={() => setChoosing(false)}
        />
      )}

      {recording && (
        <RecordPurchaseModal
          placed={placed}
          plan={recording.plan}
          newMoneyIls={recording.newMoneyIls}
          usdIls={recording.usdIls}
          fxFeePercent={recording.fxFeePercent}
          onClose={() => setRecording(null)}
          onRecorded={(txId) => afterRecording('purchase', txId)}
        />
      )}
    </div>
  );
}

/** One category's line in "Money in": its amount for this round, its rule and any cash from before. */
function CategoryLine({
  category,
  amount,
  overridden,
  isRest,
  useCash,
  onChange,
  onValidityChange,
  unreadable,
  onToggleRest,
}: {
  category: Category;
  amount: number;
  overridden: boolean;
  isRest: boolean;
  useCash: boolean;
  onChange: (v: number | null) => void;
  onValidityChange: (valid: boolean) => void;
  unreadable: boolean;
  onToggleRest: () => void;
}) {
  const cash = category.cashIls;
  // The amount and the words after it: the amount never breaks across lines, the words may.
  const cashNote: [string, string] | null = isZeroMoney(cash)
    ? null
    : cash > 0
      ? useCash
        ? [`+${fmtIls(cash)}`, ' cash from before']
        : [fmtIls(cash), ' cash from before, not used']
      : useCash
        ? [`−${fmtIls(-cash)}`, ' overspent before']
        : [fmtIls(-cash), ' overspent before, not counted'];
  return (
    <div className="receipt-line category-line">
      <div className="line-name">
        <div className="row category-name">
          <span className="dot" style={{ background: category.color }} />
          <strong>{category.name}</strong>
          {overridden && !isRest && <span className="badge">edited</span>}
        </div>
        <div className="line-note">
          {shortRule(category.contribution)}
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
        {isRest ? (
          <span className="rest-amount" aria-label={`New money for ${category.name}`}>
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
        {(isRest || category.contribution.kind !== 'remainder') && (
          <button
            type="button"
            className="rest-toggle"
            aria-pressed={isRest}
            aria-label={`All the rest to ${category.name}`}
            title={isRest ? 'Stop giving this category the rest' : 'Give this category whatever is left of the amount'}
            onClick={onToggleRest}
          >
            {isRest ? 'gets the rest' : 'the rest'}
          </button>
        )}
      </div>
      {amount < 0 && <div className="error-text line-error">0 or more.</div>}
      {unreadable && !isRest && <div className="error-text line-error">{UNREADABLE}</div>}
    </div>
  );
}

function MissingRate() {
  return (
    <section className="banner error" role="alert">
      <strong>The USD/ILS exchange rate is missing.</strong> Refresh prices below, or type it in: <RateForm />
    </section>
  );
}

function MissingPrices({ tickers }: { tickers: string[] }) {
  const { market } = useApp();
  return (
    <section className="banner error" role="alert">
      <strong>Some prices are missing.</strong>{' '}
      {market.priceSetup ? 'Set prices up below' : 'Refresh prices below'}, or type them in:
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
