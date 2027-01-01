/*
 * The browser's Back closes an open dialog instead of leaving the page with it. While a dialog is open there
 * is one more entry in the history, at the same address: Back takes that one. Closing the dialog any other
 * way takes it back. A dialog that opens in another one's place keeps the same entry.
 */

const MARK = 'stockbalance-dialog';
const isOurs = () => (window.history.state as { [MARK]?: boolean } | null)?.[MARK] === true;

let open = 0;
let leaving: ReturnType<typeof setTimeout> | undefined;

/** A dialog opened: `onBack` hears the browser's Back. Call what is returned when it closes. */
export function enterDialog(onBack: () => void): () => void {
  open++;
  clearTimeout(leaving);
  if (!isOurs()) window.history.pushState({ [MARK]: true }, '');
  const onPop = () => {
    // Our own step back, after a dialog closed.
    if (isOurs()) return;
    onBack();
  };
  window.addEventListener('popstate', onPop);
  return () => {
    window.removeEventListener('popstate', onPop);
    open--;
    clearTimeout(leaving);
    // A moment later: another dialog may be taking this one's place. And only from our own entry: the
    // dialog may have closed by going to another page.
    leaving = setTimeout(() => {
      if (open === 0 && isOurs()) window.history.back();
    });
  };
}

/** The dialog stays open after Back (something was typed in it): the next Back must find an entry again. */
export function stayInDialog(): void {
  if (!isOurs()) window.history.pushState({ [MARK]: true }, '');
}
