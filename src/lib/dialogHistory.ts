/*
 * The browser's Back closes an open dialog instead of leaving the page with it. While a dialog is open there
 * is one more entry in the history, at the same address: Back takes that one. Closing the dialog any other
 * way takes it back. A dialog that opens in another one's place keeps the same entry, and going to another
 * page from a dialog takes its place.
 */

const MARK = 'stockbalance-dialog';
const isOurs = () => (window.history.state as { [MARK]?: boolean } | null)?.[MARK] === true;

let open = 0;
let leaving: ReturnType<typeof setTimeout> | undefined;

/** The page stays where it is scrolled to: the browser would put it back where it was when the dialog opened. */
function keepScroll(keep: boolean): void {
  if ('scrollRestoration' in window.history) window.history.scrollRestoration = keep ? 'manual' : 'auto';
}

function addEntry(): void {
  if (isOurs()) return;
  // (of the page's own entry, which the step back returns to)
  keepScroll(true);
  window.history.pushState({ [MARK]: true }, '');
}

function stepBack(): void {
  // (once the browser is there: its entry scrolls as usual again)
  window.addEventListener('popstate', () => keepScroll(false), { once: true });
  window.history.back();
}

/** A moment later, since another dialog may be taking a closed one's place. */
function leaveSoon(): void {
  clearTimeout(leaving);
  leaving = setTimeout(() => {
    // Only from our own entry: the dialog may have closed by going to another page.
    if (open === 0 && isOurs()) stepBack();
  });
}

/** A dialog opened: `onBack` hears the browser's Back. Call what is returned when it closes. */
export function enterDialog(onBack: () => void): () => void {
  open++;
  clearTimeout(leaving);
  addEntry();
  const onPop = () => {
    // Our own step back, after a dialog closed.
    if (isOurs()) return;
    keepScroll(false);
    onBack();
  };
  window.addEventListener('popstate', onPop);
  return () => {
    window.removeEventListener('popstate', onPop);
    open--;
    leaveSoon();
  };
}

/** The dialog stays open after Back (something was typed in it): the next Back must find an entry again. */
export const stayInDialog = addEntry;

/** The app was reloaded while a dialog was open, and it isn't any more: its entry would be a Back that does nothing. */
export const leaveOldDialog = leaveSoon;

/** Goes to another address of the app. From a dialog, which closes with it, the new page takes its entry's place. */
export function goTo(hash: string): void {
  if (isOurs()) window.location.replace(hash);
  else window.location.hash = hash;
}
