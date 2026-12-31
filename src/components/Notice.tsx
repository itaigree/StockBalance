import { useApp } from '../state/AppState';

/**
 * What the last change did ("Sold 5 AAPL…"), with Undo. It floats at the bottom of the screen, since the
 * change may be about something further down the page, and stays until the next change or ×.
 */
export function Notice() {
  const { notice, actions } = useApp();
  if (!notice) return null;
  return (
    <div className="notice" role="status">
      <span className="notice-text">{notice.text}</span>
      {notice.before && (
        <button type="button" className="secondary small" onClick={actions.undoChange}>
          Undo
        </button>
      )}
      <button type="button" className="icon-button" aria-label="Dismiss" onClick={actions.dismissNotice}>
        ×
      </button>
    </div>
  );
}
