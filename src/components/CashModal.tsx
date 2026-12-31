import { useState } from 'react';
import { useApp } from '../state/AppState';
import { fmtIls } from '../lib/format';
import { Modal } from './Modal';
import { NumberField, UNREADABLE, useUnreadable } from './NumberField';

/** Corrects the money a category has waiting to be invested: added, taken out, or simply wrong. */
export function CashModal({ categoryId, onClose }: { categoryId: string; onClose: () => void }) {
  const { data, actions } = useApp();
  const category = data.categories.find((c) => c.id === categoryId);
  const have = category?.cashIls ?? 0;
  const [opened] = useState(have);
  /** What was typed; until then the field follows what the category has. */
  const [typed, setTyped] = useState<{ cash: number | null } | null>(null);
  const { unreadable, trackReadable } = useUnreadable();
  if (!category) return null;

  const cash = typed ? typed.cash : have;
  const valid = cash !== null && unreadable.size === 0;
  const save = () => {
    if (!valid) return;
    if (cash !== have) {
      actions.change(`${category.name}'s cash is now ${fmtIls(cash)} (it was ${fmtIls(have)}).`, {
        type: 'upsertCategory',
        category: { ...category, cashIls: cash },
      });
    }
    onClose();
  };

  return (
    <Modal
      title={`${category.name}'s cash`}
      onClose={onClose}
      keepOpen={typed !== null && cash !== have}
      footer={
        <>
          {!valid && <span className="error-text footer-reason">{unreadable.size > 0 ? UNREADABLE : 'Enter an amount (0 if none).'}</span>}
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="cash-form" disabled={!valid}>
            Save cash
          </button>
        </>
      }
    >
      <form
        id="cash-form"
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label className="field">
          Cash now
          <NumberField
            prefix="₪"
            value={cash}
            onChange={(v) => setTyped({ cash: v })}
            onValidityChange={trackReadable('cash')}
            aria-label={`Cash of ${category.name} in ILS`}
            autoFocus
            onFocus={(e) => e.currentTarget.select()}
          />
          <span className="hint">
            Money of {category.name} that isn't in stocks yet. It is added to what you invest next time. If you put money in
            or took some out, type what there is now.
          </span>
        </label>
        {typed && have !== opened && (
          <p className="warn-text" role="status">
            It changed from {fmtIls(opened)} to {fmtIls(have)} somewhere else while this was open.
          </p>
        )}
      </form>
    </Modal>
  );
}
