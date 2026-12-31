import { useState } from 'react';
import type { Category } from '../types';
import { useApp } from '../state/AppState';
import { fmtIls, isZeroMoney } from '../lib/format';
import { ActionList, type ActionItem } from './ActionList';
import { CashModal } from './CashModal';
import { MergeModal, SplitModal } from './MergeSplitModals';
import { Modal } from './Modal';
import { MoveModal, canMove } from './MoveModal';

type Action = 'move' | 'cash' | 'merge' | 'split' | 'delete';

/** The less common things that can be done with a category: the same list wherever the category is shown. */
export function CategoryMenu({
  category,
  onClose,
  onGone,
}: {
  category: Category;
  onClose: () => void;
  /** Called when the category was deleted, or merged into the one with this id, so a page about it can go elsewhere. */
  onGone?: (mergedInto?: string) => void;
}) {
  const { data } = useApp();
  const [action, setAction] = useState<Action | null>(null);
  const others = data.categories.length > 1;

  if (action === 'move') return <MoveModal fromId={category.id} onClose={onClose} />;
  if (action === 'cash') return <CashModal categoryId={category.id} onClose={onClose} />;
  if (action === 'split') return <SplitModal category={category} onClose={onClose} />;
  if (action === 'merge') {
    return (
      <MergeModal
        category={category}
        onClose={onClose}
        onDone={(keptId) => {
          onClose();
          if (keptId !== category.id) onGone?.(keptId);
        }}
      />
    );
  }
  if (action === 'delete') {
    return (
      <DeleteModal
        category={category}
        onClose={onClose}
        onDone={() => {
          onClose();
          onGone?.();
        }}
      />
    );
  }

  const items: ActionItem[] = [
    ...(canMove(data.categories, category.id)
      ? [{ label: 'Move shares or cash', hint: 'To another category; nothing is bought or sold', onClick: () => setAction('move') }]
      : []),
    { label: 'Correct the cash', hint: `${fmtIls(category.cashIls)} waiting to be invested`, onClick: () => setAction('cash') },
    ...(others ? [{ label: 'Merge with another category', hint: 'The two become one', onClick: () => setAction('merge') }] : []),
    { label: 'Split into two categories', hint: 'Part of it goes to a new category', onClick: () => setAction('split') },
    {
      label: 'Delete category',
      hint: 'Its shares and cash are no longer tracked',
      onClick: () => setAction('delete'),
      danger: true,
    },
  ];
  return (
    <Modal title={category.name} onClose={onClose}>
      <ActionList items={items} />
    </Modal>
  );
}

function DeleteModal({ category, onClose, onDone }: { category: Category; onClose: () => void; onDone: () => void }) {
  const { actions } = useApp();
  const stocks = Object.values(category.holdings).filter((n) => n > 0).length;
  return (
    <Modal
      title={`Delete ${category.name}?`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="danger"
            onClick={() => {
              actions.change(`${category.name} was deleted.`, { type: 'deleteCategory', id: category.id });
              onDone();
            }}
          >
            Delete category
          </button>
        </>
      }
    >
      <p>
        {stocks > 0 ? `Its holdings (${stocks} stock${stocks === 1 ? '' : 's'}) will no longer be tracked. ` : ''}
        {!isZeroMoney(category.cashIls) ? `Its cash (${fmtIls(category.cashIls)}) will be forgotten too. ` : ''}
        Its past purchases and sales stay in the history.
      </p>
      <p className="muted small-text">You can undo it right after. Later, only restoring a backup brings it back.</p>
    </Modal>
  );
}
