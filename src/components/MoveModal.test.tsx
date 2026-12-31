import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { AppData } from '../types';
import { renderApp, sample, saveFromOtherCopy, savedData } from '../test-utils';

const category = (data: AppData, name: string) => data.categories.find((c) => c.name === name)!;

describe('moving between categories', () => {
  it('moves shares and cash, without recording a purchase or a sale', async () => {
    const { user } = renderApp('portfolio', sample());
    await user.click(screen.getByRole('button', { name: 'Move shares or cash' }));
    const dialog = screen.getByRole('dialog', { name: 'Move between categories' });
    const move = within(dialog).getByRole('button', { name: 'Move' });
    expect(move).toBeDisabled();
    await user.selectOptions(within(dialog).getByLabelText('From'), 'Kids');
    await user.selectOptions(within(dialog).getByLabelText('To'), 'Investments');
    await user.type(within(dialog).getByLabelText('Shares of VOO to move'), '1.5');
    await user.click(within(dialog).getByRole('button', { name: 'All ₪250.00 of cash' }));
    expect(dialog).toHaveTextContent('1.5 VOO and ₪250.00 cash will move from Kids to Investments.');
    await user.click(move);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(category(savedData(), 'Kids')).toMatchObject({ holdings: { VOO: 2, BND: 5 }, cashIls: 0 }));
    expect(category(savedData(), 'Investments')).toMatchObject({ holdings: { VOO: 5.5 }, cashIls: 250 });
    expect(savedData().transactions).toEqual([]);
  });

  it('refuses more than there is, and starts again when the category changes', async () => {
    const { user } = renderApp('portfolio', sample());
    await user.click(screen.getByRole('button', { name: 'Move shares or cash' }));
    const dialog = screen.getByRole('dialog');
    const move = within(dialog).getByRole('button', { name: 'Move' });
    await user.selectOptions(within(dialog).getByLabelText('From'), 'Kids');
    // The two are never the same category.
    expect(within(dialog).getByLabelText('To')).not.toHaveValue('sample-kids');
    const field = within(dialog).getByLabelText('Shares of VOO to move');
    await user.type(field, '4');
    expect(dialog).toHaveTextContent('Only 3.5 here.');
    expect(move).toBeDisabled();
    await user.clear(field);
    await user.type(field, '1,5');
    expect(dialog).toHaveTextContent('Not a number');
    expect(move).toBeDisabled();
    await user.selectOptions(within(dialog).getByLabelText('From'), 'Investments');
    expect(within(dialog).getByLabelText('Shares of VOO to move')).toHaveValue('');
    expect(dialog).toHaveTextContent('Investments has no cash to move.');
    expect(dialog).toHaveTextContent('Enter what to move.');
  });

  it('opens from the stock, on that stock and category', async () => {
    const { user } = renderApp('category/sample-kids', sample());
    await user.click(screen.getByRole('button', { name: 'VOO in Kids' }));
    await user.click(screen.getByRole('button', { name: 'Move to another category' }));
    const dialog = screen.getByRole('dialog', { name: 'Move between categories' });
    expect(within(dialog).getByLabelText('From')).toHaveValue('sample-kids');
    expect(within(dialog).getByLabelText('Shares of VOO to move')).toHaveFocus();
  });

  it('works from what the category has now, when another copy of the app changed it', async () => {
    const data = sample();
    const { user } = renderApp('category/sample-kids', data);
    await user.click(screen.getByRole('button', { name: 'More…' }));
    await user.click(screen.getByRole('button', { name: 'Move shares or cash' }));
    await user.type(screen.getByLabelText('Shares of VOO to move'), '3');
    saveFromOtherCopy({
      ...data,
      categories: data.categories.map((c) => (c.name === 'Kids' ? { ...c, holdings: { VOO: 1, BND: 5 } } : c)),
    });
    expect(screen.getByRole('dialog')).toHaveTextContent('Only 1 here.');
    expect(screen.getByRole('button', { name: 'Move' })).toBeDisabled();
  });

  it('is not offered with one category, or with nothing to move', () => {
    const one = sample();
    one.categories = one.categories.slice(0, 1);
    const { unmount } = renderApp('portfolio', one);
    expect(screen.queryByRole('button', { name: 'Move shares or cash' })).not.toBeInTheDocument();
    unmount();
    const empty = sample();
    empty.categories = empty.categories.map((c) => ({ ...c, holdings: {}, cashIls: 0 }));
    renderApp('portfolio', empty);
    expect(screen.queryByRole('button', { name: 'Move shares or cash' })).not.toBeInTheDocument();
  });
});
