import { useState } from 'react';
import { useApp } from '../state/AppState';
import { fmtIls, fmtOrderShares } from '../lib/format';
import { Modal } from './Modal';
import { MoveModal } from './MoveModal';
import { NumberField } from './NumberField';
import { SellModal } from './SellModal';

/**
 * Corrects how many shares of a stock a category owns: only the number changes, never its cash. Shares
 * that were sold are recorded as a sale instead, so the money goes to the category's cash, and shares
 * that belong to another category are moved there.
 */
export function SharesModal({ categoryId, ticker, onClose }: { categoryId: string; ticker: string; onClose: () => void }) {
  const { data, actions } = useApp();
  const category = data.categories.find((c) => c.id === categoryId);
  const have = category?.holdings[ticker] ?? 0;
  const [opened] = useState(have);
  /** What was typed; until then the field follows what the category owns. */
  const [typed, setTyped] = useState<{ shares: number | null } | null>(null);
  const [instead, setInstead] = useState<'sell' | 'move' | null>(null);

  if (!category) return null;
  if (instead === 'move') return <MoveModal fromId={categoryId} ticker={ticker} onClose={onClose} />;
  if (instead === 'sell') return <SellModal categoryId={categoryId} ticker={ticker} onClose={onClose} />;

  const shares = typed ? typed.shares : have;
  const valid = shares !== null && shares >= 0;
  const save = () => {
    if (!valid) return;
    if (shares !== have) {
      const { [ticker]: _, ...others } = category.holdings;
      actions.upsertCategory({ ...category, holdings: shares > 0 ? { ...others, [ticker]: shares } : others });
    }
    onClose();
  };

  return (
    <Modal
      title={`${ticker} in ${category.name}`}
      onClose={onClose}
      keepOpen={typed !== null && shares !== have}
      footer={
        <>
          {!valid && <span className="error-text footer-reason">Enter the number of shares (0 if none).</span>}
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="shares-form" disabled={!valid}>
            Save shares
          </button>
        </>
      }
    >
      <form
        id="shares-form"
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label className="field">
          Shares owned
          <NumberField
            value={shares}
            onChange={(v) => setTyped({ shares: v })}
            aria-label={`Shares of ${ticker} owned by ${category.name}`}
            autoFocus
          />
          <span className="hint">
            This only corrects the number. {category.name}'s cash stays {fmtIls(category.cashIls)}.
          </span>
        </label>
        {typed && have !== opened && (
          <p className="warn-text" role="status">
            It changed from {fmtOrderShares(opened)} to {fmtOrderShares(have)} somewhere else while this was open.
          </p>
        )}
        {have > 0 && (
          <p>
            Sold some?{' '}
            <button type="button" className="link-button" onClick={() => setInstead('sell')}>
              Record the sale
            </button>{' '}
            instead, so the money is added to the cash.
            {data.categories.length > 1 && (
              <>
                {' '}
                Do some belong to another category?{' '}
                <button type="button" className="link-button" onClick={() => setInstead('move')}>
                  Move them
                </button>
                .
              </>
            )}
          </p>
        )}
      </form>
    </Modal>
  );
}
