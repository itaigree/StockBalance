import { AllPurchases } from '../components/AllPurchases';

/** Everything that was recorded, with Undo. */
export function HistoryPage() {
  return (
    <>
      <a href="#/portfolio" className="back-link">
        ‹ Portfolio
      </a>
      <h1>All purchases and sales</h1>
      <AllPurchases />
    </>
  );
}
