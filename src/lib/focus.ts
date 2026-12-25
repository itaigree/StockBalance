/**
 * For when the control that had the focus went away with what it did (the last missing price was typed,
 * a backup took the first screen's place): the keyboard and the screen reader go on from the page's
 * title, not from nowhere.
 */
export function focusPageTitle(): void {
  const title = document.querySelector<HTMLElement>('main h1');
  if (!title) return;
  title.tabIndex = -1;
  title.focus({ preventScroll: true });
}
