import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Modal } from './Modal';

function open() {
  const onClose = vi.fn();
  render(
    <Modal title="Edit" onClose={onClose}>
      <input aria-label="Name" />
    </Modal>,
  );
  const dialog = screen.getByRole('dialog');
  return { onClose, dialog, backdrop: dialog.parentElement! };
}

describe('Modal', () => {
  afterEach(() => vi.restoreAllMocks());

  it('closes on a click outside the dialog and on Escape', () => {
    const { onClose, backdrop } = open();
    fireEvent.mouseDown(backdrop);
    fireEvent.mouseUp(backdrop);
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('stays open when dragging the scrollbar of a tall dialog', () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(700);
    const { onClose, backdrop } = open();
    fireEvent.mouseDown(backdrop, { clientX: 1005, clientY: 300 });
    fireEvent.mouseUp(backdrop, { clientX: 1005, clientY: 500 });
    fireEvent.click(backdrop, { clientX: 1005, clientY: 500 });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('stays open when a press starts inside the dialog and ends outside, or the other way round', () => {
    const { onClose, dialog, backdrop } = open();
    const input = screen.getByLabelText('Name');
    // Selecting text in a field and letting go outside: the browser clicks their common parent.
    fireEvent.mouseDown(input);
    fireEvent.mouseUp(backdrop);
    fireEvent.click(backdrop);
    fireEvent.mouseDown(backdrop);
    fireEvent.mouseUp(dialog);
    fireEvent.click(backdrop);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('asks again only when asked to close again', () => {
    const show = (keepOpen: boolean) => (
      <Modal title="Edit" onClose={() => {}} keepOpen={keepOpen}>
        <input aria-label="Name" />
      </Modal>
    );
    const { rerender } = render(show(true));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('alert')).toBeInTheDocument();
    rerender(show(false));
    rerender(show(true));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  describe('on a phone, where Back asks an open CloseWatcher to close', () => {
    const watchers: FakeWatcher[] = [];
    class FakeWatcher extends EventTarget {
      constructor() {
        super();
        watchers.push(this);
      }
      destroy() {
        watchers.splice(watchers.indexOf(this), 1);
      }
    }
    /** Like the browser: the newest watcher is used up by one Back. Returns whether there was one. */
    const back = () => {
      const w = watchers.pop();
      w?.dispatchEvent(new Event('close'));
      return w !== undefined;
    };
    const dialog = (onClose: () => void, keepOpen: boolean) => (
      <Modal title="Edit" onClose={onClose} keepOpen={keepOpen}>
        <input aria-label="Name" />
      </Modal>
    );

    afterEach(() => {
      vi.unstubAllGlobals();
      watchers.length = 0;
    });

    it('closes the dialog, and does nothing each time while something typed would be lost', () => {
      vi.stubGlobal('CloseWatcher', FakeWatcher);
      const onClose = vi.fn();
      const { rerender, unmount } = render(dialog(onClose, true));
      expect([back(), back(), back()]).toEqual([true, true, true]);
      expect(onClose).not.toHaveBeenCalled();
      rerender(dialog(onClose, false));
      expect(back()).toBe(true);
      expect(onClose).toHaveBeenCalledTimes(1);
      unmount();
      expect(watchers).toHaveLength(0);
    });

    it('leaves Back to the page once the dialog is gone', () => {
      vi.stubGlobal('CloseWatcher', FakeWatcher);
      const { unmount } = render(dialog(vi.fn(), false));
      expect(watchers).toHaveLength(1);
      unmount();
      expect(back()).toBe(false);
    });
  });
});
