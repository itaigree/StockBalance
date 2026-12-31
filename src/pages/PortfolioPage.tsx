import { useMemo, useRef, useState } from 'react';
import type { Category } from '../types';
import { unpricedHoldings, valueCategory, type CategoryValuation } from '../engine';
import { sampleData } from '../data/sample';
import { allTickers, missingPrices, priceMap, useApp } from '../state/AppState';
import { categoryHref, navigateTo } from '../lib/router';
import { focusPageTitle } from '../lib/focus';
import { fmtAgo, fmtIls, fmtPercent, fmtShares, fmtUsd, isZeroMoney } from '../lib/format';
import { useClock } from '../lib/useClock';
import { AllPurchases } from '../components/AllPurchases';
import { BackupReminder } from '../components/Backup';
import { ImportHoldings } from '../components/ImportHoldings';
import { MarketFold } from '../components/MarketBar';
import { MoveModal, canMove } from '../components/MoveModal';
import { OnTarget } from '../components/OnTarget';
import { PositionsTable } from '../components/PositionsTable';
import { PriceEditModal } from '../components/PriceEditModal';
import { PriceSetup } from '../components/PriceSetup';
import { RateForm } from '../components/RateForm';
import { RestoreBackup } from '../components/RestoreBackup';
import { SellModal } from '../components/SellModal';
import { UnpricedNote, counted, countedTotal } from '../components/UnpricedNote';
import './PortfolioPage.css';

export function PortfolioPage() {
  const { data } = useApp();
  const [editing, setEditing] = useState<string | null>(null);
  const [selling, setSelling] = useState(false);
  const [moving, setMoving] = useState(false);
  const pricesFold = useRef<HTMLDetailsElement>(null);
  const prices = useMemo(() => priceMap(data.prices), [data.prices]);
  const valuations = useMemo(() => data.categories.map((c) => valueCategory(c, prices)), [data.categories, prices]);

  // A fresh start; with past purchases (all categories deleted), the page still lists them.
  if (data.categories.length === 0 && data.transactions.length === 0) return <Welcome />;

  const ownsShares = data.categories.some((c) => Object.values(c.holdings).some((n) => n > 0));
  const showPrices = () => {
    const fold = pricesFold.current;
    if (!fold) return;
    fold.open = true;
    fold.scrollIntoView?.({ block: 'center' });
    fold.querySelector('summary')?.focus({ preventScroll: true });
  };

  return (
    <>
      <div className="page-header">
        <h1>Portfolio</h1>
        <div className="row">
          {canMove(data.categories) && (
            <button type="button" className="secondary" aria-label="Move between categories" onClick={() => setMoving(true)}>
              Move<span className="hide-sm">&nbsp;between categories</span>
            </button>
          )}
          {ownsShares && (
            <button type="button" className="secondary" onClick={() => setSelling(true)}>
              I sold shares
            </button>
          )}
          <button type="button" onClick={() => navigateTo('invest')}>
            Invest money
          </button>
        </div>
      </div>

      <Summary valuations={valuations} onEditPrice={setEditing} onShowPrices={showPrices} />
      <BackupReminder />

      {data.categories.length === 0 && (
        <section className="card empty">
          <p>There are no categories now. Your past purchases are still listed below.</p>
          <button type="button" onClick={() => navigateTo('categories')}>
            Set up categories
          </button>
        </section>
      )}

      {data.categories.map((c, i) => (
        <CategoryCard key={c.id} category={c} valuation={valuations[i]} rate={data.fx?.usdIls ?? null} onEditPrice={setEditing} />
      ))}

      <MarketFold ref={pricesFold} />

      <BrokerView categories={data.categories} prices={prices} onEditPrice={setEditing} />

      <AllPurchases />

      {editing && <PriceEditModal ticker={editing} onClose={() => setEditing(null)} />}
      {selling && <SellModal onClose={() => setSelling(false)} />}
      {moving && <MoveModal onClose={() => setMoving(false)} />}
    </>
  );
}

/** The one figure the page opens with, what it is made of, and what it still needs. */
function Summary({
  valuations,
  onEditPrice,
  onShowPrices,
}: {
  valuations: CategoryValuation[];
  onEditPrice: (ticker: string) => void;
  onShowPrices: () => void;
}) {
  const { data, market } = useApp();
  const rate = data.fx?.usdIls ?? null;
  const investedUsd = valuations.reduce((s, v) => s + v.investedUsd, 0);
  const cashIls = data.categories.reduce((s, c) => s + c.cashIls, 0);
  const hasCash = !isZeroMoney(cashIls);
  const unpriced = unpricedHoldings(valuations);
  const all = counted(investedUsd, unpriced);
  /** While a price is missing, what prices need is said here; otherwise in the Prices section. */
  const setupHere = missingPrices(data).length > 0;
  // Dollars and shekels can't be one figure without a rate.
  const total = rate
    ? fmtIls(investedUsd * rate + cashIls, true)
    : `${fmtUsd(investedUsd, true)}${hasCash ? ` ${cashIls < 0 ? '−' : '+'} ${fmtIls(Math.abs(cashIls), true)}` : ''}`;

  return (
    <section className="card summary" aria-label="Summary">
      <div className="muted small-text">Total value</div>
      <div className="big-number">{countedTotal(all, total)}</div>
      <div className="category-totals">
        <span>
          <span className="muted">In stocks</span> <strong>{countedTotal(all, fmtUsd(investedUsd, true), true)}</strong>
        </span>
        <span>
          <span className="muted">Not invested yet</span>{' '}
          <strong className={hasCash && cashIls < 0 ? 'bad-text' : undefined}>{fmtIls(cashIls, true)}</strong>
        </span>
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
      <UnpricedNote unpriced={unpriced} counted={all} onEditPrice={market.priceSetup ? undefined : onEditPrice} />
      <PriceSetup when={setupHere} />
      <NotUpdated priceReasonSaid={setupHere && market.priceSetup !== null} onShowPrices={onShowPrices} />
      {investedUsd > 0 && all === 'all' && <CategoryShareBar categories={data.categories} valuations={valuations} total={investedUsd} />}
    </section>
  );
}

/** Says when the total rests on an old price or rate because updating it failed. What was typed by hand is as meant. */
function NotUpdated({
  priceReasonSaid,
  onShowPrices,
}: {
  /** Why the prices are old is said just above, so there is nothing more to see. */
  priceReasonSaid: boolean;
  onShowPrices: () => void;
}) {
  const { data, market } = useApp();
  useClock();
  const old = (asOf: string | undefined) => asOf !== undefined && Date.now() - new Date(asOf).getTime() > 3_600_000;
  const price = allTickers(data.categories)
    .filter((t) => market.priceFailures[t] && data.prices[t]?.source !== 'manual')
    .map((t) => data.prices[t]?.asOf)
    .filter(old)
    .sort()[0];
  const rate = market.fxError && data.fx && data.fx.source !== 'manual' && old(data.fx.asOf) ? data.fx.asOf : undefined;
  if (market.loading || (!price && !rate)) return null;
  const what = [
    ...(price ? [`prices from ${fmtAgo(price)}`] : []),
    ...(rate ? [`an exchange rate from ${fmtAgo(rate)}`] : []),
  ];
  // "prices and an exchange rate from 3 days ago"
  const used = price && rate && fmtAgo(price) === fmtAgo(rate) ? `prices and an exchange rate from ${fmtAgo(price)}` : what.join(' and ');
  return (
    <p className="summary-note">
      The total uses {used}, since updating didn't work.{' '}
      {(rate || !priceReasonSaid) && (
        <button type="button" className="link-button" onClick={onShowPrices}>
          See why
        </button>
      )}
    </p>
  );
}

function Welcome() {
  const { data, actions } = useApp();
  // Only seen when the backup had nothing in it: with categories, the portfolio takes this screen's place.
  const [restored, setRestored] = useState<string | null>(null);
  return (
    <section className="card empty">
      <h1>Welcome to StockBalance</h1>
      {restored && (
        <div className="banner info" role="status">
          {restored} There was nothing in it.
        </div>
      )}
      <p>
        Split your stocks into categories — for example pension, the kids' savings and investments — and set how much of
        each stock every category should hold.
      </p>
      <p>
        When you have money to invest, the app tells you exactly what to buy so every category stays balanced, combined
        into as few orders as possible.
      </p>
      <div className="row" style={{ justifyContent: 'center' }}>
        <button type="button" onClick={() => navigateTo('categories')}>
          Set up categories
        </button>
        <RestoreBackup label="Restore from a backup file…" onDone={setRestored} />
        <ImportHoldings className="secondary" onDone={() => navigateTo('categories')} onRestored={setRestored} />
        <button
          type="button"
          className="secondary"
          onClick={() => {
            // Keep the user's settings (price source, API key, fee).
            const sample = { ...sampleData(), settings: data.settings };
            actions.startOver(sample);
          }}
        >
          Load sample data
        </button>
      </div>
      <p className="small-text" style={{ marginTop: '1rem' }}>
        Your data stays in this browser. It is never uploaded.
      </p>
    </section>
  );
}

function CategoryShareBar({ categories, valuations, total }: { categories: Category[]; valuations: CategoryValuation[]; total: number }) {
  return (
    <div className="category-share">
      <div className="stacked-bar" role="img" aria-label="Share of each category in the stocks you own">
        {categories.map((c, i) =>
          valuations[i].investedUsd > 0 ? (
            <div
              key={c.id}
              style={{ width: `${(valuations[i].investedUsd / total) * 100}%`, background: c.color }}
              title={`${c.name}: ${fmtPercent((valuations[i].investedUsd / total) * 100)}`}
            />
          ) : null,
        )}
      </div>
      <ul className="legend">
        {categories.map((c, i) => (
          <li key={c.id}>
            <span className="dot" style={{ background: c.color }} />
            {c.name} <span className="muted">{fmtPercent((valuations[i].investedUsd / total) * 100, 0)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CategoryCard({
  category,
  valuation,
  rate,
  onEditPrice,
}: {
  category: Category;
  valuation: CategoryValuation;
  rate: number | null;
  onEditPrice: (ticker: string) => void;
}) {
  const hasTargets = category.targets.some((t) => t.percent > 0);
  const all = counted(valuation.investedUsd, unpricedHoldings([valuation]));

  return (
    <section className="card category-card" aria-labelledby={`cat-${category.id}`}>
      <div className="card-header">
        <h2 id={`cat-${category.id}`} className="row">
          <span className="dot" style={{ background: category.color }} />
          <a href={categoryHref(category.id)} className="title-link">
            {category.name} <span aria-hidden="true">›</span>
          </a>
        </h2>
        <div className="category-totals">
          <span>
            <span className="muted">Stocks </span>
            <strong>{countedTotal(all, fmtUsd(valuation.investedUsd), true)}</strong>
            {rate && all !== 'none' && <span className="muted"> ({fmtIls(valuation.investedUsd * rate, true)})</span>}
          </span>
          {!isZeroMoney(category.cashIls) && (
            <span>
              <span className="muted">Cash </span>
              <strong className={category.cashIls < 0 && !isZeroMoney(category.cashIls) ? 'bad-text' : ''}>{fmtIls(category.cashIls)}</strong>
            </span>
          )}
        </div>
        <OnTarget category={category} valuation={valuation} />
      </div>

      {!hasTargets && (
        <p className="banner info">
          This category has no target stocks yet.{' '}
          <button type="button" className="link-button" onClick={() => navigateTo('categories')}>
            Set its targets
          </button>
        </p>
      )}

      {valuation.positions.length > 0 ? (
        <PositionsTable category={category} valuation={valuation} onEditPrice={onEditPrice} />
      ) : (
        <p className="muted">No stocks yet.</p>
      )}
    </section>
  );
}

function BrokerView({
  categories,
  prices,
  onEditPrice,
}: {
  categories: Category[];
  prices: Record<string, number>;
  onEditPrice: (ticker: string) => void;
}) {
  const rows = allTickers(categories)
    .map((ticker) => {
      const owners = categories
        .filter((c) => (c.holdings[ticker] ?? 0) > 0)
        .map((c) => ({ category: c, shares: c.holdings[ticker] }));
      const shares = owners.reduce((s, o) => s + o.shares, 0);
      const price = prices[ticker] ?? null;
      return { ticker, owners, shares, price, value: price !== null ? shares * price : null };
    })
    .filter((r) => r.shares > 0);
  const total = rows.reduce((s, r) => s + (r.value ?? 0), 0);
  const all = counted(total, rows.filter((r) => r.price === null));

  return (
    <details className="card broker-view">
      <summary>
        <h2>Broker view</h2>
        <span className="muted small-text">Total shares of each stock across all categories</span>
      </summary>
      <p className="muted small-text">
        Compare these totals with your broker statement — they should match. If one doesn't, press the stock's number of
        shares in its category above to correct it.
      </p>
      {rows.length === 0 ? (
        <p className="muted">You don't own any shares yet.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Stock</th>
                <th className="num">Total shares</th>
                <th className="num">Price</th>
                <th className="num">Value</th>
                <th>Owned by</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.ticker}>
                  <td className="ticker">{r.ticker}</td>
                  <td className="num">{fmtShares(r.shares)}</td>
                  <td className="num">
                    {r.price !== null ? (
                      fmtUsd(r.price)
                    ) : (
                      <button type="button" className="small warn-button" onClick={() => onEditPrice(r.ticker)}>
                        Enter price
                      </button>
                    )}
                  </td>
                  <td className="num">{r.value !== null ? fmtUsd(r.value) : '—'}</td>
                  <td>
                    <div className="owners">
                      {r.owners.map((o) => (
                        <span key={o.category.id} className="owner-chip">
                          <span className="dot" style={{ background: o.category.color }} />
                          {o.category.name} {fmtShares(o.shares)}
                        </span>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                {/* "at least …" goes across the empty cells, or it would widen the Value column off a phone's screen. */}
                {all !== 'some' && (
                  <>
                    <td />
                    <td />
                  </>
                )}
                <td className="num" colSpan={all === 'some' ? 3 : 1}>
                  {countedTotal(all, fmtUsd(total), true)}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </details>
  );
}
