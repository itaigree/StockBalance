import { useApp } from '../state/AppState';
import { fmtIls, fmtShares, fmtUsd, isZeroMoney } from '../lib/format';
import { TickerList } from './TickerList';

type Unpriced = { ticker: string; shares: number }[];

/** How much of what is owned a total counts: every stock, some of them, or none (no price at all). */
export type Counted = 'all' | 'some' | 'none';

export function counted(investedUsd: number, unpriced: { ticker: string }[]): Counted {
  return unpriced.length === 0 ? 'all' : investedUsd > 0 ? 'some' : 'none';
}

/** A total as far as it is known: "$9,915", "At least $9,915" or "—" (`inline`: in the middle of a line). */
export function countedTotal(all: Counted, total: string, inline = false): string {
  return all === 'all' ? total : all === 'none' ? '—' : `${inline ? 'at least' : 'At least'} ${total}`;
}

/** Stocks and cash as one amount in shekels; dollars and shekels can't be one figure without a rate ("$9,915 + ₪250"). */
export function totalValue(investedUsd: number, cashIls: number, usdIls: number | null): string {
  if (usdIls) return fmtIls(investedUsd * usdIls + cashIls, true);
  const cash = isZeroMoney(cashIls) ? '' : ` ${cashIls < 0 ? '−' : '+'} ${fmtIls(Math.abs(cashIls), true)}`;
  return `${fmtUsd(investedUsd, true)}${cash}`;
}

/** Under a total that isn't whole: which stocks have no price, what that leaves out, and a way to type the price. */
export function UnpricedNote({
  unpriced,
  counted: all,
  onEditPrice,
}: {
  unpriced: Unpriced;
  counted: Counted;
  /** Left out where something beside the note says how to get the prices. */
  onEditPrice?: (ticker: string) => void;
}) {
  const { market } = useApp();
  if (unpriced.length === 0) return null;
  const one = unpriced.length === 1;
  const { ticker, shares } = unpriced[0];
  const count = `${fmtShares(shares)} share${shares === 1 ? '' : 's'}`;
  return (
    <p className="unpriced-note">
      {market.loading ? (
        'Getting prices…'
      ) : (
        <>
          <TickerList tickers={unpriced.map((u) => u.ticker)} /> {one ? 'has' : 'have'} no price, so{' '}
          {all === 'none'
            ? `the value of ${one ? count : 'your shares'} isn't known.`
            : one
              ? `${count} ${shares === 1 ? 'is' : 'are'} not counted.`
              : 'their shares are not counted.'}{' '}
          {onEditPrice && (
            <button type="button" className="link-button" onClick={() => onEditPrice(ticker)}>
              Enter price of {ticker}
            </button>
          )}
        </>
      )}
    </p>
  );
}
