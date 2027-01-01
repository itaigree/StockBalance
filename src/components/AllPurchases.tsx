import { useState } from 'react';
import type { Category, Transaction } from '../types';
import { revertTransaction } from '../engine';
import { useApp } from '../state/AppState';
import { fmtDate, fmtIls, fmtRate, fmtShares, fmtUsd, isZeroMoney } from '../lib/format';
import { navigateTo } from '../lib/router';
import { Modal } from './Modal';
import './AllPurchases.css';

/** The local day of a purchase or sale, whatever its hour (0 if the date can't be read). */
const dayOf = (tx: Transaction) => new Date(tx.date).setHours(0, 0, 0, 0) || 0;

/** What a sale added to the categories' cash (ILS). */
const receivedIls = (tx: Transaction) => 0 - tx.cash.reduce((s, c) => s + c.spentIls, 0);

/** Every recorded purchase and sale, newest first (on the same day: the last one recorded first), each with its orders, per-category details and Undo. */
export function AllPurchases() {
  const { data } = useApp();
  const [undoing, setUndoing] = useState<Transaction | null>(null);
  const byId = new Map(data.categories.map((c) => [c.id, c]));
  const transactions = [...data.transactions].reverse().sort((a, b) => dayOf(b) - dayOf(a));

  if (transactions.length === 0) {
    return (
      <section className="card empty">
        <p>Nothing is recorded yet. What you buy and sell shows here once you record it, and can be undone.</p>
        <button type="button" onClick={() => navigateTo('portfolio')}>
          Back to Portfolio
        </button>
      </section>
    );
  }
  return (
    <>
      <p className="muted">
        {transactions.length} recorded, newest first. If one is wrong, undo it and record it again. Moves and
        corrections aren't listed: move the shares or cash back, or correct the number again.
      </p>
      <section className="card all-purchases">
        {transactions.map((tx) => {
          const Card = tx.kind === 'sale' ? SaleCard : TransactionCard;
          return <Card key={tx.id} tx={tx} byId={byId} onUndo={() => setUndoing(tx)} />;
        })}
        {undoing && <UndoModal tx={undoing} onClose={() => setUndoing(null)} />}
      </section>
    </>
  );
}

interface CardProps {
  tx: Transaction;
  byId: Map<string, Category>;
  onUndo: () => void;
}

/** A category's dot and name in the per-category details. */
function CategoryName({ category }: { category: Category | undefined }) {
  if (!category) return <span className="muted">(deleted category)</span>;
  return (
    <>
      <span className="dot" style={{ background: category.color }} />
      {category.name}
    </>
  );
}

/** The orders of a purchase or sale: "4 × VOO @ $560.00". */
function OrderList({ tx }: { tx: Transaction }) {
  return (
    <ul className="tx-orders">
      {tx.orders.map((o, i) => (
        <li key={`${o.ticker}-${i}`}>
          {fmtShares(o.shares)} × <span className="ticker">{o.ticker}</span> @ {fmtUsd(o.priceUsd)}
        </li>
      ))}
    </ul>
  );
}

function SaleCard({ tx, byId, onUndo }: CardProps) {
  const totalUsd = tx.orders.reduce((s, o) => s + o.shares * o.priceUsd, 0);
  return (
    <article className="tx-card" aria-label={`Sale on ${fmtDate(tx.date)}`}>
      <div className="card-header">
        <div>
          <h2>
            {fmtDate(tx.date)} <span className="badge">sale</span>
          </h2>
          <div className="muted small-text">
            {fmtUsd(totalUsd)} · {fmtIls(receivedIls(tx))} added to cash
          </div>
        </div>
        <button type="button" className="secondary small" onClick={onUndo}>
          Undo
        </button>
      </div>
      <OrderList tx={tx} />
      {tx.note && <p className="tx-note">{tx.note}</p>}
      <details>
        <summary>By category</summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Category</th>
                <th>Sold</th>
                <th className="num">Added to cash</th>
              </tr>
            </thead>
            <tbody>
              {[...new Set(tx.allocations.map((a) => a.categoryId))].map((id) => (
                <tr key={id}>
                  <td>
                    <CategoryName category={byId.get(id)} />
                  </td>
                  <td>
                    {tx.allocations
                      .filter((a) => a.categoryId === id)
                      .map((a) => `${fmtShares(a.shares)} ${a.ticker}`)
                      .join(', ')}
                  </td>
                  <td className="num">{fmtIls(0 - (tx.cash.find((c) => c.categoryId === id)?.spentIls ?? 0))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </article>
  );
}

function TransactionCard({ tx, byId, onUndo }: CardProps) {
  const totalUsd = tx.orders.reduce((s, o) => s + o.shares * o.priceUsd, 0);
  const totalIls = totalUsd * tx.usdIls * (1 + tx.fxFeePercent / 100);
  const categoryIds = [...new Set([...tx.cash.map((c) => c.categoryId), ...tx.allocations.map((a) => a.categoryId)])];

  return (
    <article className="tx-card" aria-label={`Purchase on ${fmtDate(tx.date)}`}>
      <div className="card-header">
        <div>
          <h2>{fmtDate(tx.date)}</h2>
          <div className="muted small-text">
            {tx.orders.length === 0 ? (
              `${fmtIls(tx.cash.reduce((s, c) => s + c.newMoneyIls, 0))} kept as cash`
            ) : (
              <>
                {fmtUsd(totalUsd)} · {fmtIls(totalIls)} at {fmtRate(tx.usdIls)}
                {tx.fxFeePercent > 0 && ` + ${tx.fxFeePercent}% fee`}
              </>
            )}
          </div>
        </div>
        <button type="button" className="secondary small" onClick={onUndo}>
          Undo
        </button>
      </div>
      {tx.orders.length === 0 && <p className="muted">Nothing was bought; the money was added to the categories' cash.</p>}
      <OrderList tx={tx} />
      {tx.note && <p className="tx-note">{tx.note}</p>}
      <details>
        <summary>By category</summary>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Category</th>
                <th>Bought</th>
                <th className="num">New money</th>
                <th className="num">Spent</th>
                <th className="num">Cash change</th>
              </tr>
            </thead>
            <tbody>
              {categoryIds.map((id) => {
                const cash = tx.cash.find((c) => c.categoryId === id);
                const allocations = tx.allocations.filter((a) => a.categoryId === id);
                const change = (cash?.newMoneyIls ?? 0) - (cash?.spentIls ?? 0);
                return (
                  <tr key={id}>
                    <td>
                      <CategoryName category={byId.get(id)} />
                    </td>
                    <td>
                      {allocations.length > 0
                        ? allocations.map((a) => `${fmtShares(a.shares)} ${a.ticker}`).join(', ')
                        : <span className="muted">—</span>}
                    </td>
                    <td className="num">{fmtIls(cash?.newMoneyIls ?? 0)}</td>
                    <td className="num">{fmtIls(cash?.spentIls ?? 0)}</td>
                    <td className={`num${change < 0 && !isZeroMoney(change) ? ' bad-text' : ''}`}>
                      {change >= 0 || isZeroMoney(change) ? '+' : '−'}
                      {fmtIls(Math.abs(change))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </details>
    </article>
  );
}

/** Asks before taking a purchase or a sale back, says what that changes, and does it. */
export function UndoModal({ tx, onClose }: { tx: Transaction; onClose: () => void }) {
  const { data, actions } = useApp();
  const { categories } = data;
  const sale = tx.kind === 'sale';
  /** What it did in each category, since it is undone in all of them, also from the page of one. */
  const parts = [...new Set(tx.allocations.map((a) => a.categoryId))].map((id) => {
    const stocks = tx.allocations.filter((a) => a.categoryId === id).map((a) => `${fmtShares(a.shares)} ${a.ticker}`);
    return `${categories.find((c) => c.id === id)?.name ?? '(deleted category)'}: ${stocks.join(', ')}`;
  });
  const what = parts.length > 0 && (
    <>
      <p>
        <strong>{fmtDate(tx.date)}</strong>, {sale ? 'sold from' : 'bought for'} {parts.length === 1 ? 'one category' : `${parts.length} categories`}
        {parts.length > 1 && '. It is undone in all of them'}:
      </p>
      <ul className="undo-parts">
        {parts.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </>
  );
  // The money it left may have been used since.
  const overspent = revertTransaction(categories, tx).filter(
    (c, i) => c.cashIls < 0 && !isZeroMoney(c.cashIls) && c.cashIls < categories[i].cashIls,
  );
  const overspentNote = overspent.length > 0 && (
    <div className="banner warn">
      Some of {sale ? 'that money' : 'the money it left'} was used since, so this cash will go below 0:
      <ul>
        {overspent.map((c) => (
          <li key={c.id}>
            {c.name}: {fmtIls(c.cashIls)}
          </li>
        ))}
      </ul>
    </div>
  );
  const onConfirm = () => {
    actions.change(`The ${sale ? 'sale' : 'purchase'} of ${fmtDate(tx.date)} was removed.`, {
      type: 'undoTransaction',
      id: tx.id,
    });
    onClose();
  };
  const missing = new Set(tx.allocations.map((a) => a.categoryId).filter((id) => !categories.some((c) => c.id === id))).size;
  if (sale) {
    return (
      <Modal
        title="Undo this sale?"
        onClose={onClose}
        footer={
          <>
            <button type="button" className="secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="danger" onClick={onConfirm}>
              Undo sale
            </button>
          </>
        }
      >
        {what}
        <p>
          The shares go back to your categories, the {fmtIls(receivedIls(tx))} it added comes off their cash, and it is
          deleted from this list. Use this if you recorded something by mistake.
        </p>
        {overspentNote}
        {missing > 0 && <p className="muted small-text">Categories that were deleted since are skipped.</p>}
      </Modal>
    );
  }

  // Holdings that were changed by hand since the purchase may hold fewer shares than it added (all
  // its parts together: a category can get a stock from a planned order and as an added stock).
  const added = new Map<string, { categoryId: string; ticker: string; shares: number }>();
  for (const a of tx.allocations) {
    const key = `${a.categoryId}\u0000${a.ticker}`;
    const sum = added.get(key);
    if (sum) sum.shares += a.shares;
    else added.set(key, { categoryId: a.categoryId, ticker: a.ticker, shares: a.shares });
  }
  const short = [...added.values()].flatMap((a) => {
    const c = categories.find((x) => x.id === a.categoryId);
    if (!c) return [];
    const have = c.holdings[a.ticker] ?? 0;
    return have + 1e-9 < a.shares ? [`${c.name}: ${a.ticker} (has ${fmtShares(have)}, the purchase added ${fmtShares(a.shares)})`] : [];
  });

  return (
    <Modal
      title="Undo this purchase?"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="danger" onClick={onConfirm}>
            Undo purchase
          </button>
        </>
      }
    >
      {what}
      <p>
        The shares it added will be removed from your categories, its cash changes reversed, and it will be deleted from
        the list of purchases. Use this if you recorded something by mistake.
      </p>
      {overspentNote}
      {short.length > 0 && (
        <div className="banner warn">
          These categories now own fewer shares than the purchase gave them, so they will be set to 0:
          <ul>
            {short.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      )}
      {missing > 0 && <p className="muted small-text">Categories that were deleted since are skipped.</p>}
    </Modal>
  );
}
