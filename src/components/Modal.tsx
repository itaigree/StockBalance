import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { enterDialog, stayInDialog } from '../lib/dialogHistory';
import { focusPageTitle } from '../lib/focus';

/** Chrome's way to hear Android's Back button (and Escape) while something is open; missing in other browsers. */
interface CloseWatcher extends EventTarget {
  destroy(): void;
}
declare global {
  interface Window {
    CloseWatcher?: new () => CloseWatcher;
  }
}

interface Props {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Buttons shown at the bottom. */
  footer?: ReactNode;
  wide?: boolean;
  /**
   * Something typed in the dialog would be lost: ×, Escape and Back ask before closing it, and a click
   * outside it does nothing, so a stray tap can't throw the edits away. (Cancel still closes it.)
   */
  keepOpen?: boolean;
}

/** Where each open dialog gives the focus back to, for a dialog that takes its place. */
const returnsTo = new WeakMap<Element, HTMLElement | null>();

/** The page stays where it is behind a dialog, also in width when its scrollbar goes. Call what is returned to let go. */
function lockPage(): () => void {
  const { style, clientWidth } = document.documentElement;
  const before = { overflow: style.overflow, paddingRight: style.paddingRight };
  const bar = window.innerWidth - clientWidth;
  style.overflow = 'hidden';
  if (bar > 0 && bar < 40) style.paddingRight = `${bar}px`;
  return () => Object.assign(style, before);
}

/** Simple accessible modal dialog. Closes on Escape, the browser's or phone's Back or a backdrop click; Tab stays inside it. */
export function Modal({ title, onClose, children, footer, wide, keepOpen = false }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const keepOpenRef = useRef(keepOpen);
  keepOpenRef.current = keepOpen;
  // Where focus was when the dialog opened, read while rendering — before an autoFocus field inside
  // the dialog takes it — so it can go back there on close. A dialog opened from another one, in its
  // place, goes back to where that one was opened from.
  const [previous] = useState(() => {
    const active = document.activeElement as HTMLElement | null;
    const replaced = active?.closest('.modal');
    return replaced ? (returnsTo.get(replaced) ?? null) : active;
  });
  /** Asking whether to throw away what was typed. */
  const [asking, setAsking] = useState(false);
  /** Where the focus was when it asked. */
  const askedFrom = useRef<HTMLElement | null>(null);
  const keepButton = useRef<HTMLButtonElement>(null);
  const requestClose = () => {
    if (!keepOpenRef.current) return onCloseRef.current();
    askedFrom.current = ref.current?.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    setAsking(true);
  };
  const requestCloseRef = useRef(requestClose);
  requestCloseRef.current = requestClose;
  const askingNow = asking && keepOpen;
  // What was typed is gone again: there is nothing to ask, now or when typing goes on.
  useEffect(() => {
    if (!keepOpen) setAsking(false);
  }, [keepOpen]);
  useEffect(() => {
    if (askingNow) keepButton.current?.focus();
  }, [askingNow]);
  /** The field inside the dialog that took focus on opening (autoFocus), to keep it there. */
  const initialFocus = useRef<HTMLElement | null>(null);
  /** Whether the last press started on the backdrop itself (not on its scrollbar, not in the dialog). */
  const pressedOutside = useRef(false);

  // Read before a dialog this one takes the place of gives focus back to the page (its cleanup below).
  useLayoutEffect(() => {
    if (ref.current) returnsTo.set(ref.current, previous);
    if (ref.current?.contains(document.activeElement)) initialFocus.current = document.activeElement as HTMLElement;
  }, []);

  // Runs once per opening: parents often pass a new onClose on every render, and re-running this
  // would steal focus from inputs inside the dialog.
  useEffect(() => {
    // In development React runs this twice, and the first cleanup has given focus back to `previous`.
    if (!ref.current?.contains(document.activeElement)) (initialFocus.current ?? ref.current)?.focus();
    const unlock = lockPage();
    // Back closes the dialog (or asks, when something was typed) instead of leaving the page with it.
    const leave = enterDialog(() => {
      if (keepOpenRef.current) stayInDialog();
      requestCloseRef.current();
    });
    let watcher: CloseWatcher | null = null;
    const watch = () => {
      if (!window.CloseWatcher) return;
      watcher = new window.CloseWatcher();
      watcher.addEventListener('close', () => {
        // A watcher works once. Kept open: the next Back needs a new one.
        if (keepOpenRef.current) watch();
        requestCloseRef.current();
      });
    };
    watch();
    const onKey = (e: KeyboardEvent) => {
      // (with a watcher, Escape comes through it)
      if (e.key === 'Escape' && !watcher) requestCloseRef.current();
      // Tab and Shift+Tab go round the dialog's own controls, never to the page behind it.
      if (e.key === 'Tab' && ref.current) {
        const focusable = [
          ...ref.current.querySelectorAll<HTMLElement>(
            'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])',
          ),
        ].filter((el) => !el.closest('[hidden]'));
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const inside = ref.current.contains(document.activeElement);
        if (e.shiftKey && (!inside || document.activeElement === first || document.activeElement === ref.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (!inside || document.activeElement === last)) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      watcher?.destroy();
      leave();
      unlock();
      if (previous?.isConnected) previous.focus();
      // (another dialog may have opened in its place and taken the focus)
      else if (document.activeElement === document.body) focusPageTitle();
    };
  }, [previous]);

  return (
    <div
      className="modal-backdrop"
      // Close on a click outside the dialog: pressed and released on the backdrop. Dragging the
      // backdrop's scrollbar (a tall dialog), or a press that starts in the dialog, doesn't close it.
      onMouseDown={(e) => {
        const el = e.currentTarget;
        const box = el.getBoundingClientRect();
        const x = e.clientX - box.left;
        const y = e.clientY - box.top;
        const onScrollbar = (el.clientWidth > 0 && x >= el.clientWidth) || (el.clientHeight > 0 && y >= el.clientHeight);
        pressedOutside.current = e.target === el && !onScrollbar;
      }}
      onMouseUp={(e) => {
        if (e.target !== e.currentTarget) pressedOutside.current = false;
      }}
      onClick={(e) => {
        if (pressedOutside.current && e.target === e.currentTarget && !keepOpen) onCloseRef.current();
        pressedOutside.current = false;
      }}
    >
      <div
        className={`modal${wide ? ' wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        tabIndex={-1}
        ref={ref}
      >
        <header className="modal-header">
          <h2 id="modal-title">{title}</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={requestClose}>
            ×
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {askingNow ? (
          <footer className="modal-footer" role="alert">
            <span className="footer-reason">Close without saving what you typed?</span>
            <button
              type="button"
              className="secondary"
              ref={keepButton}
              onClick={() => {
                setAsking(false);
                (askedFrom.current ?? ref.current)?.focus();
              }}
            >
              Keep editing
            </button>
            <button type="button" className="danger" onClick={onClose}>
              Discard
            </button>
          </footer>
        ) : (
          footer && <footer className="modal-footer">{footer}</footer>
        )}
      </div>
    </div>
  );
}
