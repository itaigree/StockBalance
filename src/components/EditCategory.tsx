import type { Category } from '../types';
import { useApp } from '../state/AppState';
import { fmtIls, fmtShares, listWords } from '../lib/format';
import { CategoryEditor } from './CategoryEditor';

/** The category editor, wherever it is opened from: saves the category (null: a new one) and says so. */
export function EditCategory({ category, startAt, onClose }: { category: Category | null; startAt?: string; onClose: () => void }) {
  const { data, actions } = useApp();
  return (
    <CategoryEditor
      category={category}
      startAt={startAt}
      existing={data.categories}
      onClose={onClose}
      onSave={(c) => {
        // As it is now, not as it was when the editor opened: a purchase may have come in meanwhile.
        const before = data.categories.find((x) => x.id === c.id);
        const changes = before && whatChanged(before, c);
        // Saved as it was: nothing to say, and the last change can still be undone.
        if (!before || changes!.length > 0) {
          actions.change(before ? `${c.name} was saved: ${listWords(changes!)}.` : `${c.name} was added.`, {
            type: 'upsertCategory',
            category: c,
          });
        }
        onClose();
      }}
    />
  );
}

/** What is different in a saved category, in a few words: the shares and the cash with their numbers. */
function whatChanged(before: Category, after: Category): string[] {
  const differs = (k: keyof Category) => JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null);
  const shares = [...new Set([...Object.keys(before.holdings), ...Object.keys(after.holdings)])]
    .filter((t) => (before.holdings[t] ?? 0) !== (after.holdings[t] ?? 0))
    .map((t) => `${fmtShares(after.holdings[t] ?? 0)} ${t} (it was ${fmtShares(before.holdings[t] ?? 0)})`);
  return [
    ...(differs('name') ? [`a new name (it was ${before.name})`] : []),
    ...(differs('targets') ? ['new targets'] : []),
    ...(shares.length > 3 ? [`the shares of ${shares.length} stocks`] : shares),
    ...(before.cashIls !== after.cashIls ? [`${fmtIls(after.cashIls)} cash (it was ${fmtIls(before.cashIls)})`] : []),
    ...(differs('contribution') ? ['a new share of the money you invest'] : []),
    ...(differs('color') || differs('notes') ? ['its details'] : []),
  ];
}
