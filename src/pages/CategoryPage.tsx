import { useMemo, useState } from 'react';
import { unpricedHoldings, valueCategory } from '../engine';
import { priceMap, useApp } from '../state/AppState';
import { categoryHref, navigateTo } from '../lib/router';
import { focusPageTitle } from '../lib/focus';
import { describeRule } from '../lib/rules';
import { fmtIls, fmtUsd } from '../lib/format';
import { BuyModal } from '../components/BuyModal';
import { CashButton } from '../components/CashButton';
import { CashModal } from '../components/CashModal';
import { CategoryMenu } from '../components/CategoryMenu';
import { CategoryPurchases } from '../components/CategoryPurchases';
import { EditCategory } from '../components/EditCategory';
import { PositionsTable } from '../components/PositionsTable';
import { PriceEditModal } from '../components/PriceEditModal';
import { RateForm } from '../components/RateForm';
import { SellModal } from '../components/SellModal';
import { StockDonuts } from '../components/StockDonuts';
import { UnpricedNote, counted, countedTotal } from '../components/UnpricedNote';

/** One category in detail: its value, its mix of stocks now vs target, and its purchases. */
export function CategoryPage({ categoryId }: { categoryId: string }) {
  const { data, market } = useApp();
  const [doing, setDoing] = useState<'edit' | 'buy' | 'sell' | 'cash' | 'more' | null>(null);
  const done = () => setDoing(null);
  const [editingPrice, setEditingPrice] = useState<string | null>(null);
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
          {category.notes && <p className="muted small-text">{category.notes}</p>}
        </div>
      </div>

      <section className="card summary" aria-label="Summary">
        <div className="muted small-text">Total value</div>
        <div className="big-number">
          {countedTotal(all, rate ? fmtIls(valuation.investedUsd * rate + category.cashIls, true) : fmtUsd(valuation.investedUsd, true))}
        </div>
        <div className="category-totals">
          <span>
            <span className="muted">In stocks</span> <strong>{countedTotal(all, fmtUsd(valuation.investedUsd, true), true)}</strong>
          </span>
          <CashButton category={category} whole onClick={() => setDoing('cash')} />
        </div>
        {!rate && (
          <div className="summary-note">
            {market.loading ? (
              'Getting the exchange rate…'
            ) : (
              <>
                Enter the USD/ILS rate to see one total in shekels: <RateForm buttonClass="secondary small" onDone={focusPageTitle} />
              </>
            )}
          </div>
        )}
        <UnpricedNote unpriced={unpriced} counted={all} onEditPrice={setEditingPrice} />
      </section>

      <div className="page-actions">
        <button type="button" className="secondary" onClick={() => setDoing('buy')}>
          I bought shares
        </button>
        {Object.values(category.holdings).some((n) => n > 0) && (
          <button type="button" className="secondary" onClick={() => setDoing('sell')}>
            I sold shares
          </button>
        )}
        <button type="button" className="secondary" onClick={() => setDoing('edit')}>
          Edit category
        </button>
        <button type="button" className="secondary" aria-haspopup="dialog" onClick={() => setDoing('more')}>
          More…
        </button>
      </div>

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
            <button type="button" className="link-button" onClick={() => setDoing('edit')}>
              Choose its stocks
            </button>
          </p>
        )}
      </section>

      <CategoryPurchases category={category} transactions={data.transactions} />
      {data.transactions.length > 0 && (
        <p className="small-text">
          <a href="#/history">All purchases and sales, of every category</a>
        </p>
      )}

      {doing === 'edit' && <EditCategory category={category} onClose={done} />}
      {doing === 'buy' && <BuyModal categoryId={category.id} onClose={done} />}
      {doing === 'sell' && <SellModal categoryId={category.id} onClose={done} />}
      {doing === 'cash' && <CashModal categoryId={category.id} onClose={done} />}
      {doing === 'more' && (
        <CategoryMenu
          category={category}
          onClose={done}
          onGone={(mergedInto) => {
            window.location.hash = mergedInto ? categoryHref(mergedInto) : '#/categories';
          }}
        />
      )}
      {editingPrice && <PriceEditModal ticker={editingPrice} onClose={() => setEditingPrice(null)} />}
    </>
  );
}
