import { useMemo, useState } from 'react';
import { unpricedHoldings, valueCategory } from '../engine';
import { priceMap, useApp } from '../state/AppState';
import { navigateTo } from '../lib/router';
import { describeRule } from '../lib/rules';
import { fmtIls, fmtUsd, isZeroMoney } from '../lib/format';
import { CategoryEditor } from '../components/CategoryEditor';
import { CategoryPurchases } from '../components/CategoryPurchases';
import { MoveModal, canMove } from '../components/MoveModal';
import { PositionsTable } from '../components/PositionsTable';
import { PriceEditModal } from '../components/PriceEditModal';
import { SellModal } from '../components/SellModal';
import { StockDonuts } from '../components/StockDonuts';
import { UnpricedNote, counted, countedTotal } from '../components/UnpricedNote';

/** One category in detail: its value, its mix of stocks now vs target, and its purchases. */
export function CategoryPage({ categoryId }: { categoryId: string }) {
  const { data, actions } = useApp();
  const [editing, setEditing] = useState(false);
  const [editingPrice, setEditingPrice] = useState<string | null>(null);
  const [selling, setSelling] = useState(false);
  const [moving, setMoving] = useState(false);
  const prices = useMemo(() => priceMap(data.prices), [data.prices]);
  const category = data.categories.find((c) => c.id === categoryId);

  if (!category) {
    return (
      <section className="card empty">
        <p>This category no longer exists — it may have been deleted or merged into another one.</p>
        <button type="button" onClick={() => navigateTo('categories')}>
          See all categories
        </button>
      </section>
    );
  }

  const valuation = valueCategory(category, prices);
  const rate = data.fx?.usdIls ?? null;
  const unpriced = unpricedHoldings([valuation]);
  const all = counted(valuation.investedUsd, unpriced);
  const negativeCash = category.cashIls < 0 && !isZeroMoney(category.cashIls);

  return (
    <>
      <a href="#/categories" className="back-link">
        ‹ All categories
      </a>
      <div className="page-header">
        <div>
          <h1 className="row">
            <span className="dot" style={{ background: category.color }} />
            {category.name}
          </h1>
          <p className="muted">{describeRule(category.contribution)}</p>
        </div>
        <div className="row">
          {canMove(data.categories, category.id) && (
            <button type="button" className="secondary" aria-label="Move to another category" onClick={() => setMoving(true)}>
              Move<span className="hide-sm">&nbsp;to another category</span>
            </button>
          )}
          {Object.values(category.holdings).some((n) => n > 0) && (
            <button type="button" className="secondary" onClick={() => setSelling(true)}>
              I sold shares
            </button>
          )}
          <button type="button" className="secondary" onClick={() => setEditing(true)}>
            Edit category
          </button>
        </div>
      </div>

      <section className="card summary" aria-label="Summary">
        <div className="grid">
          <div>
            <div className="muted small-text">Total value</div>
            <div className="big-number">
              {countedTotal(
                all,
                rate ? fmtIls(valuation.investedUsd * rate + category.cashIls, true) : fmtUsd(valuation.investedUsd, true),
              )}
            </div>
            <div className="muted small-text">{rate ? 'Stocks and cash' : 'Set the USD/ILS rate to see shekel values'}</div>
          </div>
          <div>
            <div className="muted small-text">In stocks</div>
            <div className="big-number">{countedTotal(all, fmtUsd(valuation.investedUsd, true))}</div>
            {rate && all !== 'none' && (
              <div className="muted small-text">{countedTotal(all, fmtIls(valuation.investedUsd * rate, true))}</div>
            )}
          </div>
          <div>
            <div className="muted small-text">Cash</div>
            <div className={`big-number${negativeCash ? ' bad-text' : ''}`}>{fmtIls(category.cashIls, true)}</div>
            <div className="muted small-text">Kept for the next purchase</div>
          </div>
        </div>
        <UnpricedNote unpriced={unpriced} counted={all} onEditPrice={setEditingPrice} />
      </section>

      <section className="card" aria-labelledby="mix-title">
        <h2 id="mix-title">Stocks now and target</h2>
        {valuation.positions.length > 0 ? (
          <>
            <StockDonuts category={category} valuation={valuation} />
            <PositionsTable category={category} valuation={valuation} onEditPrice={setEditingPrice} />
          </>
        ) : (
          <p className="muted">
            No stocks yet.{' '}
            <button type="button" className="link-button" onClick={() => setEditing(true)}>
              Choose its stocks
            </button>
          </p>
        )}
      </section>

      <CategoryPurchases category={category} transactions={data.transactions} />
      {data.transactions.length > 0 && (
        <p className="muted small-text">
          To undo a purchase or a sale, open "All purchases and sales" at the bottom of the Portfolio page.
        </p>
      )}

      {editing && (
        <CategoryEditor
          category={category}
          existing={data.categories}
          onClose={() => setEditing(false)}
          onSave={(c) => {
            actions.upsertCategory(c);
            setEditing(false);
          }}
        />
      )}
      {editingPrice && <PriceEditModal ticker={editingPrice} onClose={() => setEditingPrice(null)} />}
      {selling && <SellModal categoryId={category.id} onClose={() => setSelling(false)} />}
      {moving && <MoveModal fromId={category.id} onClose={() => setMoving(false)} />}
    </>
  );
}
