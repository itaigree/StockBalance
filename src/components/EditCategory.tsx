import type { Category } from '../types';
import { useApp } from '../state/AppState';
import { CategoryEditor } from './CategoryEditor';

/** The category editor, wherever it is opened from: saves the category (null: a new one) and says so. */
export function EditCategory({ category, onClose }: { category: Category | null; onClose: () => void }) {
  const { data, actions } = useApp();
  return (
    <CategoryEditor
      category={category}
      existing={data.categories}
      onClose={onClose}
      onSave={(c) => {
        actions.change(`${c.name} was ${category ? 'saved' : 'added'}.`, { type: 'upsertCategory', category: c });
        onClose();
      }}
    />
  );
}
