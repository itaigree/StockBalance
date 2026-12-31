import { useRef, useState } from 'react';
import type { AppData } from '../types';
import { useApp } from '../state/AppState';
import { readBackupFile } from '../data/backup';
import { Modal } from './Modal';

/** Button that restores a backup file, asking first: it replaces everything in the app. */
export function RestoreBackup({ label, onDone }: { label: string; onDone: (message: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [found, setFound] = useState<AppData | null>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <>
      <button type="button" className="secondary" onClick={() => input.current?.click()}>
        {label}
      </button>
      <input
        ref={input}
        type="file"
        accept="application/json,.json,text/plain,.txt"
        className="visually-hidden"
        tabIndex={-1}
        aria-label="Backup file to restore"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          const result = await readBackupFile(file);
          setError(result.ok ? null : result.error);
          if (result.ok) setFound(result.data);
        }}
      />
      {error && (
        <div className="banner error" role="alert">
          This file can't be restored: {error}
        </div>
      )}
      {found && <RestoreDialog backup={found} onClose={() => setFound(null)} onDone={onDone} />}
    </>
  );
}

/** Asks before a backup replaces everything in the app. */
export function RestoreDialog({
  backup,
  intro,
  onClose,
  onDone,
}: {
  backup: AppData;
  intro?: string;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { actions } = useApp();
  return (
    <Modal
      title="Restore this backup?"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              actions.startOver(backup);
              onClose();
              onDone('Backup restored.');
            }}
          >
            Replace my data
          </button>
        </>
      }
    >
      {intro && <p>{intro}</p>}
      <p>
        The file has {backup.categories.length} categor{backup.categories.length === 1 ? 'y' : 'ies'} and{' '}
        {backup.transactions.length} recorded {backup.transactions.some((t) => t.kind === 'sale') ? 'purchases and sales' : `purchase${backup.transactions.length === 1 ? '' : 's'}`}.
      </p>
      <p>It will replace everything currently in the app.</p>
    </Modal>
  );
}
