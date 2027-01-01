import { useEffect } from 'react';
import { leaveOldDialog } from './lib/dialogHistory';
import { PAGES, useRoute } from './lib/router';
import { allTickers, useApp } from './state/AppState';
import { priceSource } from './data/prices';
import { PortfolioPage } from './pages/PortfolioPage';
import { InvestPage } from './pages/InvestPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { CategoryPage } from './pages/CategoryPage';
import { HistoryPage } from './pages/HistoryPage';
import { SettingsPage } from './pages/SettingsPage';
import { Notice } from './components/Notice';

export function App() {
  const route = useRoute();
  const { data, actions, market, loadError, saveError } = useApp();
  const tab = route.page === 'category' ? 'categories' : route.page === 'history' ? 'portfolio' : route.page;
  const where = route.page === 'category' ? `category/${route.categoryId}` : route.page;

  useEffect(leaveOldDialog, []);

  // Start each page at the top.
  useEffect(() => {
    window.scrollTo?.(0, 0);
  }, [where]);

  // Another price source was chosen in this copy (a key pasted, typing prices by hand…): ask it, but not
  // from Settings, where the key may still be being typed. The exchange rate stays as it is.
  const source = priceSource(data.settings);
  const askAgain = market.sourceChanged && route.page !== 'settings';
  useEffect(() => {
    if (askAgain) void actions.refreshMarket(allTickers(data.categories));
  }, [askAgain, source]);

  return (
    <>
      <header className="app-header">
        <div className="app-header-inner">
          <div className="brand">⚖️ StockBalance</div>
          <nav className="tabs" aria-label="Main">
            {PAGES.map((p) => (
              <a key={p.id} href={`#/${p.id}`} aria-current={tab === p.id ? 'page' : undefined}>
                {p.label}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main>
        {loadError && (
          <div className="banner error" role="alert">
            {loadError}
          </div>
        )}
        {saveError && (
          <div className="banner error" role="alert">
            Your changes could not be saved in this browser: {saveError} Download a backup in{' '}
            <a href="#/settings">Settings</a> to keep them.
          </div>
        )}
        {route.page === 'portfolio' && <PortfolioPage />}
        {route.page === 'invest' && <InvestPage />}
        {route.page === 'categories' && <CategoriesPage />}
        {route.page === 'category' && <CategoryPage categoryId={route.categoryId} />}
        {route.page === 'history' && <HistoryPage />}
        {route.page === 'settings' && <SettingsPage />}
      </main>
      <Notice />
    </>
  );
}
