import type { Category } from '../types';
import { useApp } from '../state/AppState';
import { fmtPercent, fmtShares, listWords } from '../lib/format';
import { targetSum } from '../engine';
import { groupOf, targetItems, targetsWithout } from '../lib/targetGroups';
import { Modal } from './Modal';

/** Asks before a stock loses its target: its shares stay, and the other targets take its part. */
export function StopBuyingModal({ category, ticker, onClose }: { category: Category; ticker: string; onClose: () => void }) {
  const { actions } = useApp();
  const targets = targetsWithout(category, ticker);
  const group = groupOf(category, ticker);
  /** Its group has other stocks, which take its part. */
  const inGroup = group !== undefined && targets.some((t) => t.group === group);
  const pct = (n: number) => fmtPercent(n, Math.abs(n - Math.round(n)) < 1e-6 ? 0 : 2);
  const have = category.holdings[ticker] ?? 0;
  const kept = have > 0 ? `${fmtShares(have)} ${ticker}` : null;
  return (
    <Modal
      title={`Stop buying ${ticker}?`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              actions.change(`${category.name} no longer buys ${ticker}${kept ? `, and keeps its ${kept}` : ''}.`, {
                type: 'upsertCategory',
                category: { ...category, targets },
              });
              onClose();
            }}
          >
            Stop buying {ticker}
          </button>
        </>
      }
    >
      <p>
        {kept ? `${category.name} keeps its ${kept}, and the app` : 'The app'} won't buy more of it.{' '}
        {inGroup
          ? `${group} keeps its target of ${pct(targetSum({ targets: targets.filter((t) => t.group === group) }))}, for its other stocks.`
          : `Its target goes to the others: ${listWords(
              targetItems({ targets }).map((i) => `${i.kind === 'group' ? i.name : i.ticker} ${pct(i.percent)}`),
            )}.`}
      </p>
    </Modal>
  );
}
