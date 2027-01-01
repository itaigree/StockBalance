import type { Category } from '../types';
import { fmtIls, isZeroMoney } from '../lib/format';

/** A category's cash, always shown (also 0) and pressed to correct it. */
export function CashButton({ category, whole = false, onClick }: { category: Category; whole?: boolean; onClick: () => void }) {
  const negative = category.cashIls < 0 && !isZeroMoney(category.cashIls);
  return (
    <button type="button" className="go cash-button" aria-haspopup="dialog" onClick={onClick}>
      <span className="muted">Cash</span> <strong className={negative ? 'bad-text' : undefined}>{fmtIls(category.cashIls, whole)}</strong>
    </button>
  );
}
