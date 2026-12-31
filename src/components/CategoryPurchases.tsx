import { useState } from 'react';
import type { Category, Transaction } from '../types';
import { categoryPurchaseSummary, type CategoryPurchaseSummary } from '../engine';
import { fmtDate, fmtIls, fmtRate, fmtShares, fmtUsd } from '../lib/format';
import { UndoModal } from './AllPurchases';
import './CategoryPurchases.css';

/** One category's purchases and its sales, if any, each with Undo: as tables, and on a phone as a list. */
export function CategoryPurchases({ category, transactions }: { category: Category; transactions: Transaction[] }) {
  const s = categoryPurchaseSummary(category, transactions);
  const [undoing, setUndoing] = useState<Transaction | null>(null);
  const undoButton = (txId: string, what: string, inTable = false) => (
    <button
      type="button"
      className={inTable ? 'link-button' : 'secondary small'}
      aria-label={`Undo the ${what}`}
      onClick={() => setUndoing(transactions.find((t) => t.id === txId) ?? null)}
    >
      Undo
    </button>
  );
  return (
    <>
      <h2 className="section-title">Purchases</h2>
      <Purchases category={category} summary={s} undoButton={undoButton} />
      {s.sales.length > 0 && (
        <>
          <h2 className="section-title">Sales</h2>
          <Sales category={category} summary={s} undoButton={undoButton} />
        </>
      )}
      {undoing && <UndoModal tx={undoing} onClose={() => setUndoing(null)} />}
    </>
  );
}

interface ListProps {
  category: Category;
  summary: CategoryPurchaseSummary;
  /** The button that undoes a purchase or sale, named for what it is ("purchase of 23 Dec 2026"). */
  undoButton: (txId: string, what: string, inTable?: boolean) => React.ReactNode;
}

/** The first cell of a line: the date, its note and Undo, so Undo is in sight however wide the table is. */
function DateCell({ date, note, undo }: { date: string; note?: string; undo: React.ReactNode }) {
  return (
    <td className="date-cell">
      <span className="nowrap">{fmtDate(date)}</span>
      {note && <div className="muted small-text">{note}</div>}
      <div className="small-text">{undo}</div>
    </td>
  );
}

/** A line of the list a phone shows in place of the table, which would run off its screen. */
function ListLine({ date, note, undo, children }: { date: string; note?: string; undo: React.ReactNode; children: React.ReactNode }) {
  return (
    <li>
      <div className="purchase-head">
        <strong>{fmtDate(date)}</strong>
        {undo}
      </div>
      {children}
      {note && <div className="muted small-text">{note}</div>}
    </li>
  );
}

/** "3 VOO at $575.30", one line for each stock. */
function Sold({ sold }: { sold: CategoryPurchaseSummary['sales'][number]['sold'] }) {
  return sold.map((x) => (
    <div key={x.ticker}>
      {fmtShares(x.shares)} <span className="ticker">{x.ticker}</span>{' '}
      <span className="muted small-text">at {fmtUsd(x.priceUsd)}</span>
    </div>
  ));
}

function Sales({ category, summary: s, undoButton }: ListProps) {
  return (
    <section className="card" aria-label={`${category.name} sales`}>
      <ul className="purchase-list">
        {[...s.sales].reverse().map((r) => (
          <ListLine key={r.txId} date={r.date} note={r.note} undo={undoButton(r.txId, `sale of ${fmtDate(r.date)}`)}>
            <Sold sold={r.sold} />
            <div className="muted small-text">{fmtIls(r.receivedIls)} added to cash</div>
          </ListLine>
        ))}
      </ul>
      <div className="table-wrap hide-sm">
        <table className="purchases-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Sold</th>
              <th className="num">Sold for ($)</th>
              <th className="num">Added to cash (₪)</th>
            </tr>
          </thead>
          <tbody>
            {s.sales.map((r) => (
              <tr key={r.txId}>
                <DateCell date={r.date} note={r.note} undo={undoButton(r.txId, `sale of ${fmtDate(r.date)}`, true)} />
                <td>
                  <Sold sold={r.sold} />
                </td>
                <td className="num">{fmtUsd(r.soldUsd)}</td>
                <td className="num">{fmtIls(r.receivedIls)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>Total</td>
              <td />
              <td className="num">{fmtUsd(s.sales.reduce((sum, r) => sum + r.soldUsd, 0))}</td>
              <td className="num">{fmtIls(s.totals.receivedIls)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

/** The purchases as a table (one row per purchase) with totals, like a hand-kept spreadsheet. */
function Purchases({ category, summary: s, undoButton }: ListProps) {
  const t = s.totals;

  if (s.rows.length === 0) {
    return (
      <section className="card empty">
        <p>No purchases recorded for {category.name} yet.</p>
      </section>
    );
  }

  return (
    <>
      <section className="card" aria-label={`${category.name} totals`}>
        <div className="grid category-totals-grid">
          <div>
            <div className="muted small-text">Money put in</div>
            <div className="big-number">{fmtIls(t.newMoneyIls, true)}</div>
            <div className="muted small-text">≈ {fmtUsd(t.newMoneyUsd)} at each purchase's rate</div>
          </div>
          <div>
            <div className="muted small-text">Spent on stocks</div>
            <div className="big-number">{fmtUsd(t.spentUsd, true)}</div>
            <div className="muted small-text">{fmtIls(t.spentIls, true)} with conversion</div>
          </div>
          <div>
            <div className="muted small-text">Shares bought</div>
            {s.tickers
              .filter((tk) => t.shares[tk] > 0)
              .map((tk) => (
                <div key={tk}>
                  <strong>{fmtShares(t.shares[tk])}</strong> <span className="ticker">{tk}</span>{' '}
                  <span className="muted small-text">avg {fmtUsd(t.avgPriceUsd[tk])}</span>
                </div>
              ))}
          </div>
        </div>
      </section>

      <section className="card" aria-label={`${category.name} purchases`}>
        {/* On a phone the table would run far off the screen: the same, as a list, newest first. */}
        <ul className="purchase-list">
          {[...s.rows].reverse().map((r) => (
            <ListLine key={r.txId} date={r.date} note={r.note} undo={undoButton(r.txId, `purchase of ${fmtDate(r.date)}`)}>
              {s.tickers
                .filter((tk) => r.buys[tk])
                .map((tk) => (
                  <div key={tk}>
                    {fmtShares(r.buys[tk].shares)} <span className="ticker">{tk}</span>{' '}
                    <span className="muted small-text">at {fmtUsd(r.buys[tk].priceUsd)}</span>
                  </div>
                ))}
              <div className="muted small-text">
                {fmtIls(r.newMoneyIls)} new money · {r.spentIls === 0 ? 'nothing bought' : `${fmtIls(r.spentIls)} spent`}
              </div>
            </ListLine>
          ))}
        </ul>
        <div className="table-wrap hide-sm">
          <table className="purchases-table">
            <thead>
              <tr>
                <th>Date</th>
                <th className="num">Money (₪)</th>
                <th className="num">Rate</th>
                <th className="num">Money ($)</th>
                {s.tickers.map((tk) => (
                  <th key={tk} className="num" colSpan={2}>
                    {tk} bought · price
                  </th>
                ))}
                <th className="num">Bought ($)</th>
                <th className="num">Bought (₪)</th>
              </tr>
            </thead>
            <tbody>
              {s.rows.map((r) => (
                <tr key={r.txId}>
                  <DateCell date={r.date} note={r.note} undo={undoButton(r.txId, `purchase of ${fmtDate(r.date)}`, true)} />
                  <td className="num">{fmtIls(r.newMoneyIls)}</td>
                  <td className="num">{fmtRate(r.usdIls)}</td>
                  <td className="num">{fmtUsd(r.newMoneyUsd)}</td>
                  {s.tickers.map((tk) => {
                    const b = r.buys[tk];
                    return [
                      <td key={`${tk}-n`} className="num">
                        {b ? fmtShares(b.shares) : <span className="muted">0</span>}
                      </td>,
                      <td key={`${tk}-p`} className="num muted">
                        {b ? fmtUsd(b.priceUsd) : ''}
                      </td>,
                    ];
                  })}
                  <td className="num">{fmtUsd(r.spentUsd)}</td>
                  <td className="num">{fmtIls(r.spentIls)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                <td className="num">{fmtIls(t.newMoneyIls)}</td>
                <td />
                <td className="num">{fmtUsd(t.newMoneyUsd)}</td>
                {s.tickers.map((tk) => [
                  <td key={`${tk}-n`} className="num">
                    {fmtShares(t.shares[tk])}
                  </td>,
                  <td key={`${tk}-p`} className="num muted small-text">
                    {t.avgPriceUsd[tk] !== undefined ? `avg ${fmtUsd(t.avgPriceUsd[tk])}` : ''}
                  </td>,
                ])}
                <td className="num">{fmtUsd(t.spentUsd)}</td>
                <td className="num">{fmtIls(t.spentIls)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="muted small-text hide-sm">
          "Money" is the new money given to {category.name} in that purchase; "Bought" is what its share of the orders cost.
          The difference stays as {category.name}'s cash for the next purchase.
        </p>
      </section>
    </>
  );
}
