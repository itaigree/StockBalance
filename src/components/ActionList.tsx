import { useId } from 'react';
import { Chevron } from './PlanResultView';

export interface ActionItem {
  label: string;
  /** What it does, in a few words. */
  hint: string;
  onClick: () => void;
  danger?: boolean;
}

/** What can be done with something, one labelled line each, so nothing has to be remembered. */
export function ActionList({ items }: { items: ActionItem[] }) {
  const id = useId();
  return (
    <ul className="action-list">
      {items.map((a, i) => (
        <li key={a.label}>
          <button type="button" aria-labelledby={`${id}-${i}`} aria-describedby={`${id}-${i}-hint`} onClick={a.onClick}>
            <span className="action-text">
              <span id={`${id}-${i}`} className={a.danger ? 'bad-text' : undefined}>
                {a.label}
              </span>
              <span id={`${id}-${i}-hint`} className="muted small-text">
                {a.hint}
              </span>
            </span>
            <Chevron />
          </button>
        </li>
      ))}
    </ul>
  );
}
