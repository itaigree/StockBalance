import type { ReactNode } from 'react';
import { NumberField } from './NumberField';

interface Props {
  name: ReactNode;
  /** How much there is, said after the name. */
  has: string;
  value: number | null;
  prefix?: string;
  /** What the field is, for screen readers. */
  label: string;
  /** What "All" takes, for screen readers. */
  allLabel?: string;
  autoFocus?: boolean;
  error: string | null;
  onChange: (value: number | null) => void;
  onAll?: () => void;
  onValidityChange: (valid: boolean) => void;
}

/** One line of a purchase, a sale or a move: what there is, a field for how much of it, and "All" where that means something. */
export function AmountLine({ name, has, value, prefix, label, allLabel, autoFocus, error, onChange, onAll, onValidityChange }: Props) {
  return (
    <div className="amount-line-row">
      <span className="amount-line-name">
        {name}
        <span className="muted small-text"> {has}</span>
      </span>
      <NumberField
        className="narrow"
        prefix={prefix}
        value={value}
        placeholder="0"
        aria-label={label}
        autoFocus={autoFocus}
        onChange={onChange}
        onValidityChange={onValidityChange}
      />
      {onAll && (
        <button type="button" className="secondary small" aria-label={allLabel} onClick={onAll}>
          All
        </button>
      )}
      {error && <span className="error-text amount-line-error">{error}</span>}
    </div>
  );
}
