import { useState } from 'react';
import { useApp } from '../state/AppState';
import { NumberField } from './NumberField';

/** Types the USD/ILS rate where it is missed. */
export function RateForm({ buttonClass = 'small', onDone }: { buttonClass?: string; onDone?: () => void }) {
  const { actions } = useApp();
  const [rate, setRate] = useState<number | null>(null);
  return (
    <form
      className="inline-form rate-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (rate === null || !(rate > 0)) return;
        actions.setManualFx(rate);
        onDone?.();
      }}
    >
      <NumberField value={rate} onChange={setRate} className="narrow" aria-label="USD/ILS rate" placeholder="e.g. 3.70" />
      <button type="submit" className={buttonClass} disabled={rate === null || !(rate > 0)}>
        Use this rate
      </button>
    </form>
  );
}
