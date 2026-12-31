import { fmtDate, listWords } from '../lib/format';
import { clearFrom } from '../lib/washSale';

/** Under a purchase: stocks it buys that were sold within 30 days of it (`soldNear`). */
export function BoughtBackNote({ sold }: { sold: Map<string, string> }) {
  if (sold.size === 0) return null;
  return (
    <div className="banner warn" role="status">
      <strong>Possible wash sale.</strong>
      {[...sold].map(([ticker, date]) => (
        <div key={ticker}>
          {ticker} was sold on {fmtDate(date)}, within 30 days of this purchase. To avoid it, buy {ticker} from{' '}
          {fmtDate(clearFrom(date))}.
        </div>
      ))}
      <div>It matters only if you sold at a loss: US tax then doesn't count that loss now.</div>
    </div>
  );
}

/** Under a sale: purchases of the same stock within 30 days of it (`datesNear`). */
export function SoldSoonNote({ ticker, bought }: { ticker: string; bought: string[] }) {
  const last = bought.at(-1);
  if (!last) return null;
  const clear = clearFrom(last);
  return (
    <div className="banner warn" role="status">
      <strong>Possible wash sale.</strong> {ticker} was bought on {listWords([...new Set(bought.map(fmtDate))])}, within 30
      days of this sale.{new Date(clear) > new Date() && ` If you haven't sold yet, wait until ${fmtDate(clear)} to avoid it.`} It
      matters only if you sell at a loss: US tax then doesn't count the loss now, for as many shares as you bought.
    </div>
  );
}
