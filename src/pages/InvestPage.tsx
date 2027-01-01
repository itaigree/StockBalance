import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { BuyStrategy } from '../types';
import { mergedTargets, planAround, splitContribution, transactionFromPlan, type PlannedOrder, type PlanResult } from '../engine';
import { allTickers, priceMap, useApp } from '../state/AppState';
import { navigateTo } from '../lib/router';
import { focusPageTitle, focusSoon } from '../lib/focus';
import { fmtAgo, fmtDate, fmtDateTime, fmtIls, fmtOrderShares, fmtUsd, isZeroMoney, listWords } from '../lib/format';
import { newId } from '../lib/ids';
import {
  atRate,
  categoriesKey,
  clearDraft,
  clearTyped,
  loadDraft,
  loadLastTotal,
  loadTyped,
  planStillFits,
  purchasesKey,
  purchasesOf,
  sameRound,
  saveDraft,
  saveLastTotal,
  savePlaced,
  saveTyped,
  startingOptions,
  usableDraft,
  type InvestDraft,
  type InvestInputs,
  type InvestOptions,
  type SavedPlan,
} from '../lib/investDraft';
import {
  boughtByCategory,
  notPlaced,
  placedAt,
  placedBeyond,
  placedShares,
  placedState,
  togglePlaced,
  type Tick,
} from '../lib/placed';
import {
  clearRecordForm,
  loadRecordForm,
  saveRecordForm,
  takeAskToRecord,
  wasRecording,
  type RecordForm,
} from '../lib/recordForm';
import { useClock } from '../lib/useClock';
import { useSettled } from '../lib/useSettled';
import { soldNear } from '../lib/washSale';
import { MarketBar } from '../components/MarketBar';
import { CategoryLine, Mismatch, MissingNumbers } from '../components/MoneyIn';
import { NumberField, UNREADABLE } from '../components/NumberField';
import { CategoryDetails, Chevron, orderChanges, ReceiptOrders } from '../components/PlanResultView';
import { ChooseStocksModal } from '../components/ChooseStocksModal';
import { RecordPurchaseModal } from '../components/RecordPurchaseModal';
import { BuyStrategyChoice } from '../components/BuyStrategyChoice';
import { UpdatePricesModal } from '../components/UpdatePricesModal';
import { useBackup } from '../components/Backup';
import './InvestPage.css';

/** A price older than this is no longer today's: the orders say so before anyone places them. */
const OLD_PRICE_MS = 86_400_000;
const sameDay = (a: string | Date, b: string | Date) => new Date(a).toDateString() === new Date(b).toDateString();

/** What was recorded: a purchase, money kept as cash, or money that only covered what was overspent before. */
type Recorded = 'purchase' | 'cash' | 'debt';

/** What a round that was brought back was ended by. */
type Ended = Recorded | 'start over';

/** A round as it was when it was recorded, to bring it back on Undo. */
interface Round {
  kind: Ended;
  inputs: InvestInputs;
  placed: Tick[];
  /** Its plan (null when it had none yet). */
  draft: InvestDraft | null;
  /** What was typed when it was recorded, if anything. */
  form: RecordForm | null;
}

export function InvestPage() {
  const { data, actions, market, notice } = useApp();
  const { categories, settings } = data;

  // A plan saved earlier (e.g. before placing the orders and reloading) is restored as it was.
  const purchases = purchasesOf(data.transactions);
  const latestTxId = purchases.at(-1)?.id ?? null;
  const [draft] = useState(() => usableDraft(loadDraft(), data.transactions));
  /** What was typed last, also when it made no plan (yet): a price was missing, the amounts didn't add up… */
  const [typed] = useState(() => loadTyped(data.transactions));
  const restored = typed?.inputs ?? draft?.inputs;
  const [total, setTotal] = useState<number | null>(restored?.total ?? null);
  /** Amounts the user typed for this purchase (category id → ILS). */
  const [overrides, setOverrides] = useState<Record<string, number | null>>(() =>
    // Not those of a category deleted or merged since.
    Object.fromEntries(Object.entries(restored?.overrides ?? {}).filter(([id]) => categories.some((c) => c.id === id))),
  );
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
  const [opened] = useState(() => startingOptions(typed ?? draft, settingsOptions));
  /** Settings changed since the restored plan was made: its orders use the options from then, not the ones shown below. */
  const optionsChangedSince =
    draft !== null &&
    (Object.keys(opened) as (keyof InvestOptions)[]).some((k) => draft.inputs[k] !== undefined && draft.inputs[k] !== opened[k]);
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
  /** Orders ticked as placed in the broker (`lib/placed`); kept with the saved plan, not an input. */
  const [placed, setPlaced] = useState<Tick[]>(typed?.placed ?? draft?.placed ?? []);
  /**
   * The restored plan, shown instead of recalculating until the user changes something — only if
   * the categories are still as they were when it was made.
   */
  const catsKey = categoriesKey(categories);
  /** Why the shown plan is kept as it was: brought back (after a reload, or an undo), or prices changed while it was shown. */
  const [frozenBy, setFrozenBy] = useState<'reload' | 'prices' | `undo ${Ended}`>('reload');
  const [frozen, setFrozen] = useState<SavedPlan | null>(() =>
    draft && planStillFits(draft.saved, categories) && (!typed || sameRound(typed, draft)) ? draft.saved : null,
  );
  /** When this round was last changed: a new amount on another day is a new round. */
  const roundFrom = useRef<string | null>(typed?.savedAt ?? draft?.saved.savedAt ?? null);
  /** Said after a new round began, with what was there before it, to go back to. */
  const [cleared, setCleared] = useState<{ text: string; round: Round } | null>(null);
  /** The day the person said that older ticks are of this round. */
  const sameRoundOn = useRef<string | null>(null);
  /** The orders from before newer prices, a newer rate or other options were used, to go back to. */
  const [swapped, setSwapped] = useState<{ from: SavedPlan; by: typeof frozenBy; text: string; ordersKey: string } | null>(null);
  /** An amount typed on another day, while orders ticked as placed wait to be recorded: first, what about those? */
  const [nextTotal, setNextTotal] = useState<{ total: number | null } | null>(null);
  /** Asks before starting over forgets orders ticked as placed. */
  const [askStartOver, setAskStartOver] = useState(false);
  /** Typing the prices of this round's stocks. */
  const [pricing, setPricing] = useState(false);
  /** The plan being recorded, as it was when "I made a purchase" was pressed (prices may change meanwhile). */
  const [recording, setRecording] = useState<SavedPlan | null>(null);
  /** What this page just recorded, for the banner and its Undo. */
  const [recorded, setRecorded] = useState<{ kind: Recorded; txId: string } | null>(null);
  /** The round just recorded, to bring back its plan and ticks when it is undone here. */
  const lastRound = useRef<Round | null>(null);
  /** What the notice says about that undo: its own Undo and Redo put the purchase back, and take it away again. */
  const undoText = useRef<string | null>(null);
  const recordedTx = recorded ? data.transactions.find((t) => t.id === recorded.txId) : undefined;

  // A purchase recorded or undone elsewhere (e.g. in another tab, also an older one) while this page
  // is open: start over, so the same money isn't planned — and recorded — twice.
  const txKey = purchases.map((t) => t.id).join('\u0000');
  const seenTxKey = useRef(txKey);
  /** The change is what was just recorded here: this page started over already. */
  const recordedHere = useRef(false);
  useLayoutEffect(() => {
    if (seenTxKey.current === txKey) return;
    seenTxKey.current = txKey;
    const own = recordedHere.current;
    recordedHere.current = false;
    if (own) return;
    const back = lastRound.current;
    const undoneHere = notice !== null && !notice.undone && notice.text === undoText.current;
    if (back && undoneHere && back.draft?.saved.purchasesKey === purchasesKey(data.transactions)) restoreRound(back);
    else startOver({ elsewhere: true });
    // The banner's Undo is for the purchase recorded here, while it is still the newest one.
    if (recorded?.txId !== latestTxId) setRecorded(null);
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
  const startOver = ({ elsewhere = false } = {}) => {
    setRecording(null);
    setFrozen(null);
    setTotal(null);
    setOverrides({});
    setRestId(null);
    setUseCash(true);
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
    setCleared(null);
    setNextTotal(null);
    setSwapped(null);
    setAskStartOver(false);
    roundFrom.current = null;
    if (elsewhere) {
      // Another tab may already be in the next round: what it saved is its own, only this page starts over.
      resetting.current = 2;
      countReset((n) => n + 1);
      if (usableDraft(loadDraft(), data.transactions) || loadTyped(data.transactions)) return;
    }
    clearDraft();
    clearTyped();
    clearRecordForm();
  };
  /** The round as it was when it was recorded: its amounts, choices, plan and ticks. */
  const restoreRound = ({ kind, inputs: i, placed: ticks, draft: stored, form }: Round) => {
    const saved = stored?.saved ?? null;
    setCleared(null);
    setNextTotal(null);
    setTotal(i.total);
    setOverrides(i.overrides);
    setRestId(i.restId ?? null);
    setUseCash(i.useCash);
    setExcluded(i.excluded ?? []);
    setChosen(i.chosen ?? null);
    setBuyBack(i.buyBack ?? []);
    setRateOverride(i.rateOverride);
    setWholeShares(i.wholeShares);
    setMinOrder(i.minOrder);
    setMaxTickers(i.maxTickers);
    setFeePercent(i.feePercent);
    setStrategy(i.strategy ?? settingsOptions.strategy);
    setPlaced(ticks);
    frozenFor.current = JSON.stringify(i);
    setFrozenBy(`undo ${kind}`);
    setFrozen(saved && planStillFits(saved, categories) ? saved : null);
    if (stored && stored.saved.plan.orders.length > 0) saveDraft(stored);
    if (saved && form) saveRecordForm(saved.plan, form, false);
  };
  /** Renders left in which this page only catches up with a change made elsewhere, and saves nothing. */
  const resetting = useRef(0);
  const [, countReset] = useState(0);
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
  const inputsOnly = JSON.stringify(inputs);
  const inputsKey = inputsOnly + catsKey;
  const lastInputsKey = useRef(inputsKey);
  /** The same without the rate typed for this purchase. */
  const withoutRate = JSON.stringify({ ...inputs, rateOverride: null }) + catsKey;
  const lastWithoutRate = useRef(withoutRate);
  /** The inputs of a plan being brought back: until they are in place, the changes on the way don't unfreeze it. */
  const frozenFor = useRef<string | null>(null);
  /** The amounts were typed while the prices were still on their way: the orders follow them when they arrive. */
  const plannedWhileLoading = useRef(false);
  useLayoutEffect(() => {
    if (lastInputsKey.current === inputsKey) return;
    lastInputsKey.current = inputsKey;
    const onlyRate = lastWithoutRate.current === withoutRate;
    lastWithoutRate.current = withoutRate;
    // (A round that is brought back wasn't typed now: late prices leave its orders alone.)
    plannedWhileLoading.current = market.loading && frozenFor.current === null;
    if (frozenFor.current !== null) {
      followPrices.current = false;
      if (frozenFor.current === inputsOnly) frozenFor.current = null;
      return;
    }
    // The broker's rate is often known only after placing: like a fetched one, it leaves placed orders alone.
    if (onlyRate && placed.length > 0 && (frozen || keepShown())) return;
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
  let newMoney: Record<string, number> = {};
  const budgets: Record<string, number> = {};
  for (const c of categories) {
    newMoney[c.id] = c.id in overrides ? (overrides[c.id] ?? 0) : (ruleSplit.amounts[c.id] ?? 0);
  }
  if (rest !== null) {
    const others = categories.reduce((s, c) => (c.id === rest ? s : s + newMoney[c.id]), 0);
    newMoney[rest] = Math.max(0, Math.round(((total ?? 0) - others) * 100) / 100);
  }
  // While an amount can't be read the other ones stay as they were, instead of sharing out what it seems to leave.
  const readable = useRef(newMoney);
  const holding = [...unreadable].some(
    (id) => id === 'total' || categories.some((c) => id === `amount:${c.id}` && c.id !== rest),
  );
  if (holding) newMoney = { ...newMoney, ...readable.current };
  useEffect(() => {
    if (!holding) readable.current = newMoney;
  });
  for (const c of categories) {
    // Carried-over cash counts both ways: leftovers add to the budget, an earlier overspend reduces it.
    budgets[c.id] = Math.max(0, newMoney[c.id] + (useCash ? c.cashIls : 0));
  }
  const sumNew = Object.values(newMoney).reduce((a, b) => a + b, 0);
  /** Categories that overspent more than they get now: what is still missing. */
  const stillOverspent = useCash
    ? categories.flatMap((c) => {
        const left = newMoney[c.id] + c.cashIls;
        return left < 0 && !isZeroMoney(left) ? [{ name: c.name, ils: left }] : [];
      })
    : [];
  const hasCash = categories.some((c) => !isZeroMoney(c.cashIls));
  const edited = Object.keys(overrides).length > 0 || rest !== null;
  // Started with new money, or with a total of 0 when there is cash from before to invest.
  const started =
    (total ?? 0) > 0 ||
    Object.values(overrides).some((v) => (v ?? 0) > 0) ||
    (total !== null && Object.values(budgets).some((b) => b > 0));
  /** Fields still shown whose text can't be read (a category's amount is hidden while it gets the rest). */
  const unreadableShown = [...unreadable].filter((id) => {
    if (!id.startsWith('amount:')) return true;
    const cid = id.slice('amount:'.length);
    return cid !== rest && categories.some((c) => c.id === cid);
  });
  const unreadableOption = unreadableShown.some((id) => ['minOrder', 'maxTickers', 'fee'].includes(id));
  const unreadableAmount = unreadableShown.some((id) => id === 'total' || id.startsWith('amount:'));

  // Empty means none: no minimum, no limit, no fee.
  const optionsValid =
    !unreadableOption &&
    (minOrder === null || minOrder >= 0) &&
    (maxTickers === null || (Number.isInteger(maxTickers) && maxTickers >= 1)) &&
    (feePercent === null || (feePercent >= 0 && feePercent <= 100));
  const negativeAmount = (total ?? 0) < 0 || Object.values(overrides).some((v) => v !== null && v < 0);
  const amountsValid = !unreadableAmount && !negativeAmount;
  /** The categories' amounts don't add up to the total, or no category takes what is left: there is nothing honest to plan. */
  const mismatch = total !== null && amountsValid && Math.abs(sumNew - total) >= 0.01;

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
  /** The stocks whose prices count this round. */
  const priced = [
    ...new Set(
      funded.flatMap((c) => [
        ...c.targets.filter((t) => t.percent > 0).map((t) => t.ticker),
        ...Object.keys(c.holdings).filter((t) => c.holdings[t] > 0),
      ]),
    ),
  ].sort();
  const pricesKey = JSON.stringify(priced.map((t) => [t, prices[t] ?? null]));
  const oldest = (tickers: string[]) => tickers.flatMap((t) => data.prices[t]?.asOf ?? []).sort()[0] as string | undefined;
  /** The stocks there is money for this round. */
  const buyable = [...new Set(funded.flatMap((c) => mergedTargets(c).map((t) => t.ticker)))];
  /** Stocks sold in the last 30 days: the app doesn't buy them back by itself (US wash sale rule). */
  const sold = soldNear(data.transactions, allTickers(categories), new Date().toISOString());
  /** Stocks not to buy when these are skipped and only those are chosen (null: the app chooses). */
  const leaveOut = (skipped: string[], only: string[] | null) =>
    [...new Set([...skipped, ...buyable.filter((t) => (only ? !only.includes(t) : sold.has(t) && !buyBack.includes(t)))])].sort();
  const planWith = (skipped: string[], only: string[] | null, without = leaveOut(skipped, only)): PlanResult | null =>
    usdIls !== null && usdIls > 0 && optionsValid && amountsValid && missingPrices.length === 0
      ? planAround(
          {
            categories,
            prices,
            usdIls,
            fxFeePercent: feePercent ?? 0,
            budgetsIls: budgets,
            options: {
              wholeShares,
              excludeTickers: without,
              // How few and how large the orders are is for when the app chooses the stocks.
              ...(only
                ? { minOrderUsd: 0, maxTickers: null, spendAll: true }
                : { minOrderUsd: minOrder ?? 0, maxTickers, strategy }),
            },
          },
          boughtByCategory(placed, categories, budgets, prices),
        )
      : null;
  const livePlan = started ? planWith(excluded, chosen) : null;
  /** When the oldest price of the stocks it buys was fetched or typed (of all that count, when it buys none). */
  const pricesAsOf = oldest(livePlan?.orders.length ? livePlan.orders.map((o) => o.ticker) : priced);
  // No plan (not even the restored one) while a number can't be read.
  const roundPlan: SavedPlan | null =
    unreadableShown.length > 0 || mismatch
      ? null
      : ((frozen && (placed.length > 0 && rateOverride !== null && rateOverride > 0 ? atRate(frozen, rateOverride) : frozen)) ??
        (livePlan && usdIls !== null
          ? { savedAt: '', plan: livePlan, newMoneyIls: newMoney, usdIls, fxFeePercent: feePercent ?? 0, pricesAsOf, pricesKey }
          : null));
  // While it asks about the orders of an older round, they aren't mixed with the new amount.
  const shown = nextTotal ? null : roundPlan;
  const plan = shown?.plan ?? null;
  const allPlaced = plan !== null && plan.orders.length > 0 && plan.orders.every((o) => placedState(o, placed).done);
  /** What is different now from when the kept orders were worked out. (That more of them are placed isn't.) */
  const pricesChanged = frozen !== null && (frozen.pricesKey === undefined || frozen.pricesKey !== pricesKey);
  const rateChanged = frozen !== null && frozen.usdIls !== usdIls;
  const optionsChanged =
    frozen !== null && ((frozenBy === 'reload' && optionsChangedSince) || frozen.fxFeePercent !== (feePercent ?? 0));
  /** Keeps the orders that were on the screen as they were (if there were any, for these categories). */
  const keepShown = (): boolean => {
    // (another tab may change the categories together with the prices: that plan no longer fits)
    const kept = lastShownCats.current === catsKey ? lastShown.current : null;
    if (!kept || kept.plan.errors.length > 0 || kept.plan.orders.length === 0) return false;
    freezing.current = true;
    setFrozenBy('prices');
    setFrozen({ ...kept, savedAt: new Date().toISOString() });
    return true;
  };
  /** Ticks an order, or unticks it. From the first tick on the orders stay as they are, until something is changed. */
  const toggleOrder = (o: PlannedOrder) => {
    const split = Object.fromEntries(
      (plan?.categories ?? []).flatMap((c) => c.buys.filter((b) => b.ticker === o.ticker).map((b) => [c.categoryId, b.shares])),
    );
    const next = togglePlaced(placed, o, split);
    setPlaced(next);
    // (the orders from before newer prices don't know this tick)
    setSwapped(null);
    // An order that is only there because it was placed goes away with its tick.
    if (plan?.around?.includes(o.ticker) && !placedShares(next).has(o.ticker)) setFrozen(null);
    else if (!frozen && shown) {
      setFrozenBy('prices');
      setFrozen({ ...shown, savedAt: new Date().toISOString() });
    }
  };
  /** The kept plan is no longer what would be worked out now: its prices, rate or options are from then. */
  const outdated =
    frozen !== null &&
    (!livePlan ||
      rateChanged ||
      ((pricesChanged || optionsChanged) && JSON.stringify(livePlan.orders) !== JSON.stringify(frozen.plan.orders)));

  // Prices or the rate changed (e.g. "Refresh prices") while orders are on screen: keep the plan the
  // person may be placing, and offer to recalculate, instead of changing the orders under them. Not when
  // they typed the prices here, nor for the prices that were on their way while the amount was typed.
  // Only the numbers count: a refresh that brings the same ones changes nothing here.
  const marketKey = JSON.stringify([Object.entries(prices).sort(([a], [b]) => (a < b ? -1 : 1)), data.fx?.usdIls ?? null]);
  const lastMarketKey = useRef(marketKey);
  const lastShown = useRef<SavedPlan | null>(null);
  /** The categories that plan was made for. */
  const lastShownCats = useRef(catsKey);
  /** Set when the check below freezes the plan, until the next render shows it as `frozen`. */
  const freezing = useRef(false);
  /** New prices were asked for from the orders themselves: they follow what this refresh brings. */
  const followPrices = useRef(false);
  /** Prices were just typed on this page. */
  const typedPrices = useRef(false);
  /** What the notice said about them: its Undo and Redo change the prices the same way. */
  const typedText = useRef<string | null>(null);
  const lastNotice = useRef(notice);
  useLayoutEffect(() => {
    const before = lastNotice.current;
    lastNotice.current = notice;
    if (lastMarketKey.current === marketKey) return;
    lastMarketKey.current = marketKey;
    const typedNow = typedPrices.current;
    if (typedNow) typedText.current = notice?.text ?? null;
    typedPrices.current = false;
    const undone =
      notice !== null && notice.text === typedText.current && before?.text === notice.text && before.undone !== notice.undone;
    // Orders ticked as placed don't change under the person, except for prices they typed themselves.
    const fetched = (followPrices.current || plannedWhileLoading.current) && placed.length === 0;
    if (fetched || typedNow || undone) {
      setFrozen(null);
      return;
    }
    if (!frozen) keepShown();
  }, [marketKey, notice]);
  // That refresh is over, whatever it brought: a later one is not what was asked for. (After the check above.)
  useLayoutEffect(() => {
    if (market.loading) return;
    followPrices.current = false;
    plannedWhileLoading.current = false;
  }, [market.loading]);
  // After the check above, so it still sees the plan from before the prices changed.
  useLayoutEffect(() => {
    lastShown.current = shown;
    lastShownCats.current = catsKey;
  });

  /** A plan with what it was made for, to know later whether it still fits. */
  const toKeep = (p: SavedPlan): SavedPlan => ({
    ...p,
    savedAt: p.savedAt || new Date().toISOString(),
    categoriesKey: catsKey,
    lastTxId: latestTxId,
    purchasesKey: purchasesKey(data.transactions),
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
    // And in the one where a round is brought back, its inputs aren't in place yet.
    const keep = frozen !== null || freezing.current || frozenFor.current !== null;
    freezing.current = false;
    if (keep || resetting.current > 0 || nextTotal) return;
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
      saved: toKeep(shown),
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
    if (resetting.current === 0) savePlaced(placed);
  }, [placed]);
  /** Anything was entered or ticked for this round. */
  const begun =
    total !== null ||
    edited ||
    !useCash ||
    excluded.length > 0 ||
    chosen !== null ||
    placed.length > 0 ||
    buyBack.length > 0 ||
    rateOverride !== null;
  // What was typed is kept by itself, so it is there after a visit to another page also without a plan.
  const roundKey = JSON.stringify([inputs, placed, unreadableShown.length > 0]);
  const lastRoundKey = useRef(roundKey);
  useEffect(() => {
    if (lastRoundKey.current === roundKey) return;
    lastRoundKey.current = roundKey;
    roundFrom.current = begun ? new Date().toISOString() : null;
    if (resetting.current > 0) return;
    // A number that can't be read yet: what was typed before it stays kept, unless the amount was emptied.
    if (unreadableShown.length > 0 && (total !== null || unreadable.has('total'))) return;
    if (!begun) clearTyped();
    else {
      saveTyped({
        savedAt: new Date().toISOString(),
        inputs: {
          ...inputs,
          overrides: Object.fromEntries(Object.entries(overrides).filter(([id]) => !unreadableShown.includes(`amount:${id}`))),
        },
        settings: settingsOptions,
        placed,
        purchasesKey: purchasesKey(data.transactions),
      });
    }
  }, [roundKey]);

  // After all of the above: this render, and the one after it that shows the page started over.
  useEffect(() => {
    if (resetting.current > 0) resetting.current--;
  });

  /** The recorded-purchase banner, which takes focus once something is recorded. */
  const recapRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (recorded) recapRef.current?.focus();
  }, [recorded?.txId]);

  /** This round as it is now, with this plan, to bring it back later. */
  const roundNow = (kind: Ended, saved: SavedPlan | null): Round => ({
    kind,
    inputs,
    placed,
    draft: saved && { inputs, settings: settingsOptions, placed, saved: toKeep(saved) },
    form: saved && loadRecordForm(saved.plan),
  });
  const afterRecording = (kind: Recorded, txId: string) => {
    lastRound.current = roundNow(kind, recording ?? shown);
    saveLastTotal(total);
    const next = nextTotal?.total ?? null;
    recordedHere.current = true;
    startOver();
    // The amount that was typed before the last round was recorded is for the new one.
    setTotal(next);
    setRecorded({ kind, txId });
    // One Undo on the page: the purchase's, not one of an earlier change.
    actions.dismissNotice();
    setBackedUp(false);
    window.scrollTo?.(0, 0);
  };

  /** Takes back what was just recorded, and brings its plan and ticks back with it. */
  const undoRecorded = () => {
    if (!recordedTx) return;
    const what = { purchase: 'purchase', cash: 'money kept as cash', debt: 'money recorded' }[recorded!.kind];
    undoText.current = `The ${what} ${recorded!.kind === 'debt' ? 'on' : 'of'} ${fmtDate(recordedTx.date)} was removed.`;
    actions.change(undoText.current, {
      type: 'undoTransaction',
      id: recordedTx.id,
    });
    setRecorded(null);
    focusPageTitle();
  };

  const keepAsCash = () => {
    if (!shown) return;
    const tx = transactionFromPlan(
      shown.plan,
      {
        orders: [],
        usdIls: shown.usdIls,
        fxFeePercent: shown.fxFeePercent,
        date: new Date().toISOString(),
        newMoneyIls: shown.newMoneyIls,
      },
      newId(),
    );
    actions.recordTransaction(tx);
    afterRecording(isZeroMoney(shown.plan.totals.budgetIls) ? 'debt' : 'cash', tx.id);
  };

  const settledTotal = useSettled(total, 500);
  /** What the plan says, read out once the typing has paused. */
  const said = useSettled(planInWords(plan, placed, prices, shown), 800);
  /** What is below the amounts keeps its height while an amount is typed, so the page doesn't jump at every digit. */
  const below = useRef<HTMLDivElement>(null);
  const heightTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(heightTimer.current), []);
  const holdHeight = () => {
    const el = below.current;
    if (!el) return;
    el.style.minHeight = `${el.offsetHeight}px`;
    clearTimeout(heightTimer.current);
    heightTimer.current = setTimeout(() => (el.style.minHeight = ''), 700);
  };
  // (also when this plan buys nothing, while orders of an earlier one were placed)
  const canRecord = !!shown && shown.plan.errors.length === 0 && (shown.plan.orders.length > 0 || placed.length > 0);
  // Opened once, when the page is: asked for on the Portfolio page, or something was typed in it before a reload.
  useEffect(() => {
    const asked = takeAskToRecord();
    if (shown && canRecord && (asked || wasRecording(shown.plan))) setRecording(shown);
  }, []);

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
  ].filter((x): x is string => typeof x === 'string');

  const toInvest = Object.values(budgets).reduce((a, b) => a + b, 0);
  const resetToRules = () => {
    focusSoon('#invest-amount');
    setOverrides({});
    setRestId(null);
    forgetAmountText();
  };
  const placedList = listWords([...placedShares(placed)].map(([t, n]) => `${fmtOrderShares(n)} ${t}`));
  /** What was placed and isn't part of these orders: that money is spent too. */
  const beyond = plan ? placedBeyond(plan.orders, placed, prices) : [];
  const beyondIls = beyond.reduce((sum, b) => sum + b.costUsd, 0) * (shown?.usdIls ?? 0) * (1 + (shown?.fxFeePercent ?? 0) / 100);
  const undone = ['undo purchase', 'undo cash', 'undo debt'].includes(frozenBy);
  const fromThen = [pricesChanged && 'prices', rateChanged && 'rate', optionsChanged && 'options'].filter((x) => x !== false);
  const newer = [
    pricesChanged
      ? pricesAsOf && sameDay(pricesAsOf, new Date())
        ? "today's prices"
        : 'the newer prices'
      : rateChanged && 'the new rate',
    optionsChanged && (pricesChanged || rateChanged ? 'options' : 'the options in Settings'),
  ].filter((x) => x !== false);
  /** When the prices of the orders on screen are from. */
  const ordersAsOf = (frozen && outdated ? (frozen.pricesAsOf ?? frozen.savedAt) : pricesAsOf) ?? null;
  const recordedOrders = recordedTx?.orders ?? [];
  const recordedCash = recordedTx
    ? data.categories.filter((c) => recordedTx.cash.some((x) => x.categoryId === c.id) && !isZeroMoney(c.cashIls))
    : [];
  const overspentNow = recordedCash.filter((c) => c.cashIls < 0);
  const spentNow = (recordedTx?.cash ?? []).reduce((sum, x) => sum + x.spentIls, 0);
  /** A few cents a share more, or a slightly different rate: no reason for alarm. */
  const smallOver = overspentNow.reduce((sum, c) => sum - c.cashIls, 0) <= Math.max(50, spentNow * 0.02);

  /** What is wrong in the Options, each said with the option's own name. */
  const optionProblems = [
    (unreadable.has('minOrder') && "The minimum order can't be read.") ||
      ((minOrder ?? 0) < 0 && 'The minimum order must be 0 or more.'),
    (unreadable.has('maxTickers') && "The number of different stocks can't be read.") ||
      (maxTickers !== null &&
        !(Number.isInteger(maxTickers) && maxTickers >= 1) &&
        `The number of different stocks must be a whole number, 1 or more, not ${maxTickers}.`),
    (unreadable.has('fee') && "The conversion fee can't be read.") ||
      (feePercent !== null &&
        !(feePercent >= 0 && feePercent <= 100) &&
        `The conversion fee must be between 0 and 100, not ${feePercent}.`),
  ].filter((x): x is string => typeof x === 'string');
  const openOptions = () => {
    const fold = document.querySelector<HTMLDetailsElement>('details.options');
    if (!fold) return;
    fold.open = true;
    const wrong = fold.querySelector<HTMLElement>('.has-problem input');
    (wrong ?? fold).scrollIntoView?.({ block: 'center' });
    wrong?.focus({ preventScroll: true });
  };
  /** Sets every category's amount as it is now, with the difference to the total on this one. */
  const settleOn = (id: string) => {
    focusSoon('#orders-title', '#invest-amount');
    const off = (total ?? 0) - sumNew;
    setRestId(null);
    setOverrides(
      Object.fromEntries(categories.map((c) => [c.id, Math.round((newMoney[c.id] + (c.id === id ? off : 0)) * 100) / 100])),
    );
  };
  const placedDay = placedAt(placed) ?? roundFrom.current;
  /** Starts over, and says so with a way back. */
  const beginAnew = (text: string) => {
    const round = roundNow('start over', roundPlan);
    startOver();
    setCleared({ text, round });
    focusSoon('#invest-amount');
  };
  const changeTotal = (v: number | null) => {
    holdHeight();
    setRecorded(null);
    if (nextTotal) return setNextTotal(v === total ? null : { total: v });
    const from = placed.length > 0 ? placedDay : roundFrom.current;
    if (from && !sameDay(from, new Date()) && !(sameRoundOn.current && sameDay(sameRoundOn.current, new Date()))) {
      // Orders of it were ticked as placed and never recorded: first, what about those?
      if (placed.length > 0) return setNextTotal({ total: v });
      // A new amount on another day is a new round: what was changed for the last one doesn't come along.
      if (
        edited ||
        !useCash ||
        excluded.length > 0 ||
        chosen !== null ||
        buyBack.length > 0 ||
        rateOverride !== null ||
        settingsDiffer
      ) {
        beginAnew(`A new round: what you changed on ${fmtDate(from)} was cleared.`);
      } else startOver();
    }
    setTotal(v);
  };
  /** What the newer prices, rate or options would change in the orders that are kept. */
  const newerChanges =
    outdated && frozen && livePlan ? orderChanges(frozen.plan.orders, livePlan.orders, placed).map((c) => c.text) : [];
  const seeOrders = () => {
    const title = document.getElementById('orders-title');
    (document.activeElement as HTMLElement | null)?.blur();
    title?.scrollIntoView?.({ block: 'start' });
    title?.focus({ preventScroll: true });
  };
  const cashBefore = categories.reduce((sum, c) => sum + Math.max(0, c.cashIls), 0);
  const debtBefore = categories.reduce((sum, c) => sum + Math.max(0, -c.cashIls), 0);
  /** What of it is taken off this round: a category can't pay back more than it gets. */
  const debtTaken = started
    ? categories.reduce((sum, c) => sum + Math.min(Math.max(0, newMoney[c.id]), Math.max(0, -c.cashIls)), 0)
    : debtBefore;
  const lastTotal = loadLastTotal();
  const priceTickers = [
    ...new Set([...buyable, ...funded.flatMap((c) => Object.keys(c.holdings).filter((t) => c.holdings[t] > 0))]),
  ].sort();

  // Why there is nothing to buy yet, shown where the orders would be.
  const blockers: React.ReactNode[] = [];
  /** The first amount that stops the plan, by name, and its field. */
  const wrongAmount = (isWrong: (id: string) => boolean) => {
    const c = categories.find((x) => isWrong(x.id));
    return isWrong('total') || !c
      ? { name: 'The amount to invest', field: 'invest-amount' }
      : { name: `The amount for ${c.name}`, field: `amount-${c.id}` };
  };
  const fixIt = (field: string) => (
    <button type="button" className="link-button" onClick={() => document.getElementById(field)?.focus()}>
      Fix it
    </button>
  );
  if (unreadableAmount) {
    const { name, field } = wrongAmount((id) => unreadableShown.includes(id === 'total' ? id : `amount:${id}`));
    blockers.push(
      <div key="unreadable" className="banner warn receipt-note" role="alert">
        {name} can't be read. Use digits and a dot for decimals, e.g. 2.5, to see what to buy. {fixIt(field)}
      </div>,
    );
  } else if (negativeAmount) {
    const { name, field } = wrongAmount((id) => (id === 'total' ? (total ?? 0) < 0 : (overrides[id] ?? 0) < 0));
    blockers.push(
      <div key="negative" className="banner warn receipt-note" role="alert">
        {name} is below 0. Enter 0 or more to see what to buy. {fixIt(field)}
      </div>,
    );
  } else if (mismatch && total !== null) {
    blockers.push(
      <Mismatch
        key="mismatch"
        total={total}
        sum={sumNew}
        categories={categories}
        amounts={newMoney}
        onSettle={settleOn}
        onChangeTotal={() => {
          // Keep every category's amount as it is now (a new total would split the rules anew).
          setOverrides(Object.fromEntries(categories.filter((c) => c.id !== rest).map((c) => [c.id, newMoney[c.id]])));
          setTotal(Math.round(sumNew * 100) / 100);
          focusSoon('#orders-title', '#invest-amount');
        }}
      />,
    );
  }
  if (optionProblems.length > 0 && (started || unreadableOption)) {
    blockers.push(
      <div key="options" className="banner warn receipt-note" role="alert">
        {optionProblems.join(' ')}{' '}
        <button type="button" className="link-button" onClick={openOptions}>
          Fix it in Options
        </button>
      </div>,
    );
  }
  const noRate = usdIls === null || !(usdIls > 0);
  const numbersMissing = started && (noRate || missingPrices.length > 0);
  if (numbersMissing) blockers.push(<MissingNumbers key="numbers" rate={noRate} tickers={missingPrices} />);

  return (
    <div className="invest-page">
      <h1 className="invest-title">Invest</h1>

      {recorded && recordedTx && (
        <div className="banner success recap" role="status" tabIndex={-1} ref={recapRef}>
          {recorded.kind === 'purchase' ? (
            <>
              <h2>Purchase recorded</h2>
              <ul className="recap-lines">
                {recordedOrders.map((o, i) => (
                  <li key={`${o.ticker}-${i}`}>
                    <span>
                      {fmtOrderShares(o.shares)} <span className="ticker">{o.ticker}</span>
                    </span>
                    <span className="num">{fmtUsd(o.shares * o.priceUsd)}</span>
                  </li>
                ))}
                {recordedOrders.length > 1 && (
                  <li className="recap-total">
                    <span>Total</span>
                    <span className="num">{fmtUsd(recordedOrders.reduce((sum, o) => sum + o.shares * o.priceUsd, 0))}</span>
                  </li>
                )}
              </ul>
            </>
          ) : (
            <h2>
              {recorded.kind === 'debt'
                ? 'The money was recorded. It covers what was overspent before.'
                : 'The money was kept as cash'}
            </h2>
          )}
          {overspentNow.length > 0 && recorded.kind === 'purchase' && (
            <p className="recap-note">
              It cost {smallOver ? 'a little ' : ''}more than planned. That comes off what{' '}
              {listWords(overspentNow.map((c) => c.name))} {overspentNow.length === 1 ? 'gets' : 'get'} next time.
            </p>
          )}
          {recordedCash.length > 0 && (
            <>
              <h3>{recorded.kind === 'debt' ? 'Still missing' : 'Cash for next time'}</h3>
              <ul className="recap-lines">
                {recordedCash.map((c) => (
                  <li key={c.id}>
                    <span>{c.name}</span>
                    <span className={`num${c.cashIls < 0 && !smallOver ? ' bad-text' : ''}`}>
                      {c.cashIls < 0 ? `${fmtIls(-c.cashIls)} overspent` : fmtIls(c.cashIls)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="recap-actions">
            <button type="button" className="link-button" onClick={undoRecorded}>
              Undo
            </button>
            {backedUp ? (
              <span>Backed up.</span>
            ) : (
              <button type="button" className="link-button" onClick={async () => setBackedUp(await backup.backUp())}>
                Back up now
              </button>
            )}
            <a href="#/history">See all purchases</a>
          </div>
          {backup.error && <div className="error-text">{backup.error}</div>}
        </div>
      )}

      <div className="card receipt">
        <section className="receipt-section" aria-labelledby="money-title">
          <div className="receipt-head-row">
            <h2 id="money-title" className="receipt-head">
              Money in
            </h2>
            <span className="head-links">
              {edited && (
                <button type="button" className="link-button" onClick={resetToRules}>
                  Back to the usual split
                </button>
              )}
              {begun && (
                <button
                  type="button"
                  className="link-button"
                  onClick={() => (placed.length > 0 ? setAskStartOver(true) : beginAnew('Started a new round.'))}
                >
                  Start over
                </button>
              )}
            </span>
          </div>
          {askStartOver && placed.length > 0 && (
            <div className="banner warn receipt-note start-over" role="alert">
              You ticked orders as placed. If you bought them, record the purchase first. Start over without recording it?
              <div className="row">
                <button
                  type="button"
                  className="small"
                  autoFocus
                  onClick={() => {
                    setAskStartOver(false);
                    focusSoon('.head-links .link-button:last-child');
                  }}
                >
                  Keep this round
                </button>
                <button type="button" className="secondary small" onClick={() => beginAnew('Started a new round.')}>
                  Start over
                </button>
              </div>
            </div>
          )}
          {cleared && (
            <p className="receipt-hint" role="status">
              {cleared.text}{' '}
              <button
                type="button"
                className="link-button"
                onClick={() => {
                  restoreRound(cleared.round);
                  focusPageTitle();
                }}
              >
                Undo
              </button>
            </p>
          )}
          <div className="receipt-line amount-line">
            <div className="line-name">
              <label htmlFor="invest-amount">Amount to invest</label>
              {/* On a phone the keyboard covers the orders while the amount is typed. */}
              {plan && plan.orders.length > 0 && (
                <div className="see-orders show-sm">
                  <button type="button" className="link-button" onClick={seeOrders}>
                    See {plan.orders.length === 1 ? 'the order' : `the ${plan.orders.length} orders`}
                  </button>
                </div>
              )}
            </div>
            <NumberField
              className="big"
              id="invest-amount"
              money
              value={nextTotal ? nextTotal.total : total}
              onChange={changeTotal}
              prefix="₪"
              aria-label="Amount to invest in ILS"
              autoFocus={!frozen}
              onValidityChange={trackReadable('total')}
            />
          </div>
          {unreadable.has('total') && <div className="error-text line-error">{UNREADABLE}</div>}
          {!nextTotal && (
            <>
              {categories.map((c) => (
                <CategoryLine
                  key={c.id}
                  category={c}
                  amount={newMoney[c.id]}
                  usual={split.amounts[c.id] ?? 0}
                  edited={c.id in overrides}
                  isRest={c.id === rest}
                  restTaken={rest !== null && c.id !== rest}
                  useCash={useCash}
                  onChange={(v) => setOverrides((o) => ({ ...o, [c.id]: v }))}
                  onValidityChange={trackReadable(`amount:${c.id}`)}
                  unreadable={unreadable.has(`amount:${c.id}`)}
                  missing={useCash && newMoney[c.id] > 0 ? Math.max(0, -(newMoney[c.id] + c.cashIls)) : 0}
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
                      // Its field goes away, with any text in it that couldn't be read.
                      trackReadable(`amount:${c.id}`)(true);
                    }
                  }}
                />
              ))}
              {hasCash && (
                <label className="checkbox receipt-check">
                  <input type="checkbox" checked={useCash} onChange={(e) => setUseCash(e.target.checked)} />
                  <span className="receipt-check-text">
                    {debtBefore === 0
                      ? 'Use the cash from before'
                      : cashBefore === 0
                        ? 'Take off what was overspent before'
                        : 'Use the cash from before, less what was overspent'}
                  </span>{' '}
                  <span className={`num${useCash ? '' : ' muted'}`}>
                    {!useCash
                      ? 'not counted'
                      : debtBefore === 0
                        ? `+${fmtIls(cashBefore)}`
                        : cashBefore === 0
                          ? `−${fmtIls(debtTaken)}${debtTaken < debtBefore - 0.005 ? ` of ${fmtIls(debtBefore)}` : ''}`
                          : `${cashBefore >= debtTaken ? '+' : '−'}${fmtIls(Math.abs(cashBefore - debtTaken))}`}
                  </span>
                </label>
              )}
              {!edited && split.warnings.length > 0 && settledTotal === total && (
                <div className="banner warn receipt-note">
                  {split.warnings.map((w) => (
                    <div key={w}>{w}</div>
                  ))}
                </div>
              )}
              {(begun || started) && (
                <div className="receipt-subtotal">
                  <span>To invest</span>
                  <span className="num">{holding ? '—' : fmtIls(toInvest)}</span>
                </div>
              )}
            </>
          )}
        </section>

        <div ref={below}>
          {nextTotal ? (
            <div className="banner warn receipt-note old-round" role="alert">
              <p>
                On {fmtDate(placedDay ?? new Date().toISOString())} you ticked {placedList} as placed and didn't record{' '}
                {placedShares(placed).size === 1 ? 'it' : 'them'}. What about{' '}
                {placedShares(placed).size === 1 ? 'that order' : 'those orders'}?
              </p>
              <div className="row">
                <button type="button" className="small" disabled={!roundPlan} onClick={() => setRecording(roundPlan)}>
                  Record that purchase
                </button>
                <button
                  type="button"
                  className="secondary small"
                  onClick={() => {
                    const next = nextTotal.total;
                    beginAnew('The ticked orders were cleared, and a new round started.');
                    setTotal(next);
                  }}
                >
                  I didn't buy {placedShares(placed).size === 1 ? 'it' : 'them'}
                </button>
                <button
                  type="button"
                  className="secondary small"
                  onClick={() => {
                    sameRoundOn.current = new Date().toISOString();
                    setTotal(nextTotal.total);
                    setNextTotal(null);
                    focusSoon('#orders-title', '#invest-amount');
                  }}
                >
                  It's the same round
                </button>
              </div>
            </div>
          ) : (
            blockers
          )}
          {blockers.length === 0 && !started && !nextTotal && (
            <div className="receipt-section receipt-empty">
              <p>Enter an amount to see what to buy.</p>
              <div className="empty-actions">
                {lastTotal !== null && total === null && (
                  <button type="button" className="secondary small" onClick={() => changeTotal(lastTotal)}>
                    Same as last time: {fmtIls(lastTotal, lastTotal % 1 === 0)}
                  </button>
                )}
                {useCash && !isZeroMoney(cashBefore) && total === null && (
                  <button type="button" className="secondary small" onClick={() => changeTotal(0)}>
                    Invest only the {fmtIls(cashBefore)} from before
                  </button>
                )}
              </div>
            </div>
          )}
          {!plan && placed.length > 0 && !nextTotal && (
            <p className="warn-text receipt-note" role="status">
              You already placed {placedList}.
              {total === null && ' Enter the amount you invest to see the orders again and record it.'}
            </p>
          )}
          {swapped && !frozen && plan && JSON.stringify(plan.orders) === swapped.ordersKey && (
            <p className="change-note receipt-note" role="status">
              {swapped.text}{' '}
              <button
                type="button"
                className="link-button"
                onClick={() => {
                  setFrozen(swapped.from);
                  setFrozenBy(swapped.by);
                  saveDraft({ inputs, settings: settingsOptions, placed, saved: toKeep(swapped.from) });
                  setSwapped(null);
                  focusSoon('#orders-title');
                }}
              >
                Back to the orders from before
              </button>
            </p>
          )}
          {/* (with everything placed there is nothing to work out again: only to record) */}
          {frozen && shown && (undone || (!allPlaced && (outdated || !sameDay(frozen.savedAt, new Date())))) && (
            <div className="banner info receipt-note" role="status">
              {frozenBy === 'undo purchase'
                ? `The purchase was undone. Here are its orders again${placed.length > 0 ? ', with your ticks' : ''}.`
                : frozenBy === 'undo cash'
                  ? 'The money is no longer kept as cash. Here is the round again.'
                  : frozenBy === 'undo debt'
                    ? 'The money is no longer recorded. Here is the round again.'
                    : frozenBy === 'prices' && outdated
                      ? `${pricesChanged ? 'Prices' : 'The exchange rate'} changed after these orders were worked out. They stay as they were, so you can keep placing them.`
                      : `These orders are from ${fmtDateTime(frozen.savedAt)}${outdated && fromThen.length > 0 ? `, with the ${listWords(fromThen)} from then` : ''}.`}{' '}
              {/* (said here instead of in the floating notice, which would cover these orders) */}
              {undone && notice && !notice.undone && notice.text === undoText.current && (
                <button
                  type="button"
                  className="link-button undo-undo"
                  onClick={() => {
                    actions.undoChange();
                    focusSoon('#invest-amount');
                  }}
                >
                  {frozenBy === 'undo purchase' ? 'Put the purchase back' : 'Record it again'}
                </button>
              )}{' '}
              {outdated && !allPlaced && livePlan && (
                <>
                  {newerChanges.length > 0 && (
                    <>
                      With {newer.length > 0 ? listWords(newer) : 'what is set now'}: {newerChanges.join('; ')}.{' '}
                    </>
                  )}
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => {
                      setFrozen(null);
                      focusSoon('.change-note button', '#orders-title');
                      setSwapped(
                        livePlan && newerChanges.length > 0
                          ? {
                              from: frozen,
                              by: frozenBy,
                              text: `The orders changed: ${newerChanges.join('; ')}.`,
                              ordersKey: JSON.stringify(livePlan.orders),
                            }
                          : null,
                      );
                    }}
                  >
                    {newer.length > 0 ? `Use ${listWords(newer)}` : 'Work them out again'}
                  </button>
                </>
              )}
            </div>
          )}
          {plan && shown && (
            <ReceiptOrders
              plan={plan}
              categories={categories}
              usdIls={shown.usdIls}
              fxFeePercent={shown.fxFeePercent}
              // With orders placed there is a purchase to record, not only cash.
              onKeepCash={placed.length === 0 && Object.values(shown.newMoneyIls).some((v) => v > 0) ? keepAsCash : undefined}
              excluded={excluded}
              onSkip={(t) => setExcluded((xs) => (xs.includes(t) ? xs : [...xs, t].sort()))}
              onUnskip={(t) => setExcluded((xs) => xs.filter((x) => x !== t))}
              placed={placed}
              onTogglePlaced={toggleOrder}
              onNotPlaced={(t) => {
                setPlaced(notPlaced(placed, t));
                setFrozen(null);
                focusSoon(`[aria-label="Placed ${t}"]`, '#orders-title', '#invest-amount');
              }}
              previewSkipped={(skipped) => (mismatch ? null : planWith(skipped, chosen))}
              sold={sold}
              held={
                chosen ? [] : leaveOut([], null).filter((t) => !excluded.includes(t) && !plan.orders.some((o) => o.ticker === t))
              }
              onBuyBack={(t) => {
                setBuyBack((xs) => [...xs, t].sort());
                focusSoon(`[aria-label="Placed ${t}"]`, '#orders-title');
              }}
              leftOut={leaveOut(excluded, chosen)}
              chosen={chosen}
              notChosen={chosen ? buyable.filter((t) => !chosen.includes(t)) : []}
              onChoose={buyable.length > 0 ? () => setChoosing(true) : undefined}
              onLetAppChoose={() => {
                setChosen(null);
                focusSoon('#orders-title');
              }}
              firstTime={purchases.length === 0}
              wholeShares={wholeShares}
              beyond={{ orders: beyond, ils: beyondIls }}
              buysOtherwise={plan.orders.length === 0 && (planWith([], null, [])?.orders.length ?? 0) > 0}
              stillOverspent={stillOverspent}
              placedOn={placedDay && !sameDay(placedDay, new Date()) ? fmtDate(placedDay) : null}
              pricesNote={allPlaced ? null : <PricesNote asOf={ordersAsOf} />}
              oldPrices={
                allPlaced ? null : (
                  <OldPrices
                    asOf={ordersAsOf}
                    rateAsOf={rateOverride === null && !frozen ? (data.fx?.asOf ?? null) : null}
                    onRate={setRateOverride}
                    // For a kept plan the way to newer prices is said above it.
                    onRefresh={
                      frozen && outdated
                        ? undefined
                        : () => {
                            followPrices.current = true;
                            focusSoon('#orders-title');
                            void actions.refreshMarket();
                          }
                    }
                    onType={frozen && outdated ? undefined : () => setPricing(true)}
                    others={frozen && outdated ? [] : priced.filter((t) => !plan.orders.some((o) => o.ticker === t))}
                  />
                )
              }
            />
          )}
        </div>
      </div>

      {/* What the plan says, for screen readers, once it has settled. */}
      <div className="visually-hidden" aria-live="polite">
        {said}
      </div>

      {canRecord && (
        <div className="record-bar">
          <button type="button" className="record-button" onClick={() => setRecording(shown)}>
            I made a purchase
          </button>
        </div>
      )}

      <MarketBar
        rate={rateOverride}
        onRate={setRateOverride}
        onUpdatePrices={priceTickers.length > 0 ? () => setPricing(true) : undefined}
        asked={numbersMissing && !nextTotal}
      />

      <details className="card fold options">
        <summary>
          <h2>Options</h2>
          <span className={`fold-summary${optionProblems.length > 0 ? ' warn-text' : ''}`}>
            {optionProblems.length > 0
              ? 'Something to fix'
              : changedOptions.length > 0
                ? `This round: ${changedOptions.join(' · ')}`
                : 'As in Settings'}
          </span>
          <Chevron />
        </summary>
        {chosen && (
          <p className="muted">
            You chose what to buy this round, so the way to spend the money, the minimum order and the number of stocks below
            aren't used.
          </p>
        )}
        <BuyStrategyChoice name="strategy" value={strategy} onChange={setStrategy} />
        <div className="options-grid">
          <label className="checkbox options-whole">
            <input type="checkbox" checked={wholeShares} onChange={(e) => setWholeShares(e.target.checked)} />
            My broker only sells whole shares
          </label>
          <label className={`field${unreadable.has('minOrder') || (minOrder ?? 0) < 0 ? ' has-problem' : ''}`}>
            Minimum order
            <NumberField
              value={minOrder}
              onChange={setMinOrder}
              wrong={(minOrder ?? 0) < 0}
              prefix="$"
              placeholder="0"
              onValidityChange={trackReadable('minOrder')}
            />
            <span className="hint">Skip a stock if less than this would be bought this time.</span>
            {minOrder !== null && minOrder < 0 && <span className="error-text">0 or more (or empty).</span>}
            {unreadable.has('minOrder') && <span className="error-text">{UNREADABLE}</span>}
          </label>
          <label
            className={`field${unreadable.has('maxTickers') || (maxTickers !== null && !(Number.isInteger(maxTickers) && maxTickers >= 1)) ? ' has-problem' : ''}`}
          >
            Max different stocks per purchase
            <NumberField
              value={maxTickers}
              wrong={maxTickers !== null && !(Number.isInteger(maxTickers) && maxTickers >= 1)}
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
          <label
            className={`field${unreadable.has('fee') || (feePercent !== null && !(feePercent >= 0 && feePercent <= 100)) ? ' has-problem' : ''}`}
          >
            Currency conversion fee
            <NumberField
              value={feePercent}
              wrong={feePercent !== null && !(feePercent >= 0 && feePercent <= 100)}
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
            onClick={() => {
              focusSoon('details.options > summary');
              actions.change('These options are the default now.', {
                type: 'updateSettings',
                patch: {
                  wholeShares,
                  minOrderUsd: minOrder ?? 0,
                  maxTickersPerPurchase: maxTickers,
                  fxFeePercent: feePercent ?? 0,
                  buyStrategy: strategy,
                },
              });
            }}
          >
            Save these options as the default
          </button>
        )}
      </details>

      {plan && shown && (
        <CategoryDetails plan={plan} categories={categories} wholeShares={wholeShares} excluded={leaveOut(excluded, chosen)} />
      )}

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

      {pricing && (
        <UpdatePricesModal
          // (the stocks of the orders first, as they are on the page)
          tickers={[...new Set([...(plan?.orders ?? []).map((o) => o.ticker), ...priceTickers])]}
          ordered={plan?.orders.length ?? 0}
          onClose={() => setPricing(false)}
          onSave={(changed) => {
            typedPrices.current = changed;
            setFrozen(null);
          }}
        />
      )}

      {recording && (
        <RecordPurchaseModal
          placed={placed}
          plan={recording.plan}
          newMoneyIls={recording.newMoneyIls}
          // (the rate typed for this purchase, also when it was typed after the orders were placed)
          usdIls={rateOverride ?? recording.usdIls}
          fxFeePercent={recording.fxFeePercent}
          onClose={() => setRecording(null)}
          onRecorded={(txId) => afterRecording('purchase', txId)}
        />
      )}
    </div>
  );
}

/** The plan for screen readers: how many orders, what stays, and orders of an earlier plan that were placed. */
function planInWords(plan: PlanResult | null, placed: Tick[], prices: Record<string, number>, saved: SavedPlan | null): string {
  if (!plan || !saved || plan.errors.length > 0) return '';
  const beyond = placedBeyond(plan.orders, placed, prices);
  const left =
    plan.totals.leftoverIls - beyond.reduce((sum, b) => sum + b.costUsd, 0) * saved.usdIls * (1 + saved.fxFeePercent / 100);
  const money =
    left < 0 && !isZeroMoney(left) ? `They cost ${fmtIls(-left)} more than you have.` : `${fmtIls(left)} stays as cash.`;
  const already = [...placedShares(placed)]
    .filter(([t, n]) => plan.orders.find((o) => o.ticker === t)?.shares !== n)
    .map(([t, n]) => ` You already placed ${fmtOrderShares(n)} ${t}.`)
    .join('');
  return plan.orders.length > 0
    ? `${plan.orders.length} order${plan.orders.length === 1 ? '' : 's'} to place, ${fmtUsd(plan.totals.spentUsd)}. ${money}${already}`
    : `Nothing to buy with these amounts this time.${already}`;
}

const isOld = (asOf: string) => Date.now() - new Date(asOf).getTime() > OLD_PRICE_MS;

/** When the orders' prices are from, said with the orders while they are of today. */
function PricesNote({ asOf }: { asOf: string | null }) {
  const { market } = useApp();
  useClock();
  if (market.loading) return 'Updating prices…';
  if (!asOf || isOld(asOf)) return null;
  const time = new Date(asOf).toLocaleTimeString('en-GB', { timeStyle: 'short' });
  return `Prices from ${sameDay(asOf, new Date()) ? `today, ${time}` : fmtDateTime(asOf)}.`;
}

/** Warnings above orders worked out with prices or a rate more than a day old, and a way to newer ones. */
function OldPrices({
  asOf,
  others,
  rateAsOf,
  onRate,
  onRefresh,
  onType,
}: {
  asOf: string | null;
  /** When the exchange rate was fetched or typed (null: it isn't asked about here). */
  rateAsOf: string | null;
  onRate: (rate: number) => void;
  /** The other stocks whose prices count: they are weighed against, and not bought now. */
  others: string[];
  onRefresh?: () => void;
  onType?: () => void;
}) {
  const { data, market } = useApp();
  const [typingRate, setTypingRate] = useState(false);
  const [rate, setRate] = useState<number | null>(null);
  if (market.loading) return null;
  const typed = data.settings.priceProvider === 'manual';
  const ordersOld = asOf !== null && isOld(asOf);
  // When the orders' own prices are new, only the stocks whose prices aren't are named.
  const old = ordersOld || !asOf ? [] : others.filter((t) => data.prices[t] && isOld(data.prices[t].asOf));
  const one = old.length === 1;
  return (
    <>
      {ordersOld && (
        <p className="warn-text old-prices" role="status">
          These prices are from {fmtAgo(asOf)}, so the number of shares may be off.{' '}
          {!typed && onRefresh && (
            <button type="button" className="link-button" onClick={onRefresh}>
              Refresh prices
            </button>
          )}
          {!typed && onRefresh && onType && ' or '}
          {onType && (
            <button type="button" className="link-button" onClick={onType}>
              {typed ? 'Update prices' : 'type them'}
            </button>
          )}
        </p>
      )}
      {old.length > 0 && (
        <p className="warn-text old-prices" role="status">
          {one
            ? `The price of ${old[0]} is from ${fmtAgo(data.prices[old[0]].asOf)}`
            : `The prices of ${listWords(old)} are more than a day old`}
          , so the balance may be a little off.{' '}
          {onType && (
            <button type="button" className="link-button" onClick={onType}>
              {one ? 'Type it' : 'Type them'}
            </button>
          )}
        </p>
      )}
      {rateAsOf !== null && isOld(rateAsOf) && (
        <div className="warn-text old-prices" role="status">
          The exchange rate is from {fmtAgo(rateAsOf)}, so the number of shares may be off.{' '}
          {typingRate ? (
            <form
              className="inline-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (rate === null || !(rate > 0)) return;
                onRate(rate);
                focusSoon('#orders-title');
              }}
            >
              <NumberField
                value={rate}
                onChange={setRate}
                className="narrow"
                aria-label="Today's USD/ILS rate"
                placeholder="e.g. 3.70"
                autoFocus
              />
              <button type="submit" className="small" disabled={rate === null || !(rate > 0)}>
                Use this rate
              </button>
            </form>
          ) : (
            <button type="button" className="link-button" onClick={() => setTypingRate(true)}>
              Type today's rate
            </button>
          )}
        </div>
      )}
    </>
  );
}
