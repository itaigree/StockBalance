import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { serializeBackup } from '../data/backup';
import { emptyData } from '../data/schema';
import { renderApp, sample, savedData } from '../test-utils';

const file = (text: string, name = 'stockbalance-backup.json') => new File([text], name, { type: 'application/json' });
const welcome = () => screen.queryByRole('heading', { name: 'Welcome to StockBalance' });

describe('restoring a backup from the first screen', () => {
  it('brings the portfolio back after asking', async () => {
    const { user } = renderApp('portfolio');
    expect(screen.getByRole('button', { name: 'Restore from a backup file…' })).toBeInTheDocument();
    await user.upload(screen.getByLabelText('Backup file to restore'), file(serializeBackup(sample())));
    const dialog = await screen.findByRole('dialog', { name: 'Restore this backup?' });
    expect(dialog).toHaveTextContent('The file has 3 categories and 0 recorded purchases.');
    expect(welcome()).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Replace my data' }));
    expect(welcome()).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Kids' })).toBeInTheDocument();
    // The button is gone with the first screen: the keyboard goes on from the title of the page.
    expect(screen.getByRole('heading', { level: 1, name: 'Portfolio' })).toHaveFocus();
    await waitFor(() => expect(savedData().categories).toHaveLength(3));
  });

  it('changes nothing when it is cancelled, or when the file is something else', async () => {
    const { user } = renderApp('portfolio');
    const input = screen.getByLabelText('Backup file to restore');
    await user.upload(input, file('hello'));
    expect(await screen.findByRole('alert')).toHaveTextContent("This file can't be restored: This is not a StockBalance backup.");

    await user.upload(input, file(serializeBackup(sample())));
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(welcome()).toBeInTheDocument();
  });

  it('says so when the backup had nothing in it', async () => {
    const { user } = renderApp('portfolio');
    await user.upload(screen.getByLabelText('Backup file to restore'), file(serializeBackup(emptyData())));
    await user.click(await screen.findByRole('button', { name: 'Replace my data' }));
    expect(screen.getByRole('status')).toHaveTextContent('Backup restored. There was nothing in it.');
  });
});

describe('a backup given to the Yahoo Finance import', () => {
  it.each(['portfolio', 'settings'])('is offered to be restored instead (%s)', async (page) => {
    const { user } = renderApp(page);
    const input = screen.getByLabelText('Yahoo Finance CSV file to import');
    // The file picker lets a backup be chosen: phones name it .txt.
    expect(input).toHaveAttribute('accept', expect.stringMatching(/\.json.*\.txt/));
    await user.upload(input, new File([serializeBackup(sample())], 'stockbalance-backup.txt', { type: 'text/plain' }));
    const dialog = await screen.findByRole('dialog', { name: 'Restore this backup?' });
    expect(dialog).toHaveTextContent('This is a StockBalance backup, not a Yahoo Finance file.');
    await user.click(within(dialog).getByRole('button', { name: 'Replace my data' }));
    await waitFor(() => expect(savedData().categories).toHaveLength(3));
  });

  it('is not taken for a backup when it is some other JSON', async () => {
    const { user } = renderApp('settings', sample());
    await user.upload(screen.getByLabelText('Yahoo Finance CSV file to import'), file('{"a":1}'));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
