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

/**
 * Moves the focus to the first of these that is there once the page has changed: for a control that goes away
 * when it is pressed, so a keyboard or a screen reader goes on from what took its place.
 */
export function focusSoon(...selectors: string[]): void {
  setTimeout(() => {
    for (const s of selectors) {
      const el = document.querySelector<HTMLElement>(s);
      if (!el) continue;
      el.focus({ preventScroll: el.tabIndex < 0 });
      if (document.activeElement === el) return;
    }
  });
}
