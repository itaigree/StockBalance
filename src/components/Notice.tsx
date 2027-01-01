import { useApp } from '../state/AppState';
import { focusPageTitle } from '../lib/focus';

/**
 * What the last change did ("Sale recorded: 5 AAPL…"), with Undo, and Redo after it. It floats at the bottom of the screen, since the
 * change may be about something further down the page, and stays until the next change or ×.
 */
export function Notice() {
  const { notice, actions } = useApp();
  if (!notice) return null;
  return (
    <div className="notice" role="status">
      <span className="notice-text">
        {notice.undone && 'Undone: '}
        {notice.text}
      </span>
      <button type="button" className="secondary small" onClick={actions.undoChange}>
        {notice.undone ? 'Redo' : 'Undo'}
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label="Dismiss"
        onClick={() => {
          actions.dismissNotice();
          focusPageTitle();
        }}
      >
        ×
      </button>
    </div>
  );
}
