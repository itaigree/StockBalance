import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures';

test('first run: sample data, live prices and the broker view', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Welcome to StockBalance' })).toBeVisible();
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByRole('heading', { name: 'Pension' })).toBeVisible();
  // The stubbed "live" price replaced the sample price.
  await expect(page.getByRole('region', { name: 'Pension' }).getByRole('cell', { name: '$575.30' })).toBeVisible();
  await expect(page.getByText('3.6512')).toBeVisible();
  await page.getByText('Broker view').click();
  const voo = page.locator('.broker-view tr', { hasText: 'VOO' });
  await expect(voo).toContainText('47.5');
});

test('create a category, with validation', async ({ page }) => {
  await page.goto('/#/categories');
  await page.getByRole('button', { name: 'Add your first category' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Kids');
  await dialog.getByLabel('Ticker, row 1').fill('vti');
  await dialog.getByLabel('Target percent, row 1').fill('70');
  await dialog.getByLabel('Shares owned, row 1').fill('3');
  await dialog.getByRole('button', { name: '+ Add stock' }).click();
  await dialog.getByLabel('Ticker, row 2').fill('BND');
  await dialog.getByLabel('Target percent, row 2').fill('20');
  await dialog.getByRole('button', { name: 'Save category' }).click();
  await expect(dialog.getByText('Targets add up to 90.00%; they must add up to 100%.')).toBeVisible();
  await dialog.getByLabel('Target percent, row 2').fill('30');
  await dialog.getByRole('button', { name: 'Save category' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Kids' })).toBeVisible();
  await expect(page.getByText('VTI 70%')).toBeVisible();

  await page.getByRole('link', { name: 'Portfolio' }).click();
  await expect(page.getByRole('region', { name: 'Kids' })).toContainText('$900.00'); // 3 × $300
});

test('invest, record, check holdings and the category page, undo', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('3.6512')).toBeVisible();
  await page.getByRole('navigation').getByRole('link', { name: 'Invest' }).click();
  await page.getByLabel('Amount to invest in ILS').fill('10000');

  const orders = page.getByRole('region', { name: 'Orders to place' });
  await expect(orders).toBeVisible();
  const rows = orders.locator('tbody tr.order-row');
  const count = await rows.count();
  expect(count).toBeGreaterThan(0);
  const planned: Record<string, number> = {};
  for (let i = 0; i < count; i++) {
    const cells = rows.nth(i).locator('td');
    planned[(await cells.nth(1).locator('.order-ticker').textContent())!] = Number(await cells.nth(2).textContent());
  }
  // One order per stock, whole shares.
  expect(new Set(Object.keys(planned)).size).toBe(count);
  for (const n of Object.values(planned)) expect(Number.isInteger(n)).toBe(true);

  await page.getByRole('button', { name: 'I made a purchase' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Record purchase' }).click();
  await expect(page.getByText(/Purchase recorded/)).toBeVisible();

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('stockbalance:data')!));
  expect(saved.transactions).toHaveLength(1);
  for (const [ticker, shares] of Object.entries(planned)) {
    const total = saved.categories.reduce((s: number, c: { holdings: Record<string, number> }) => s + (c.holdings[ticker] ?? 0), 0);
    const before = { VOO: 47.5, BND: 65, VXUS: 150, QQQ: 8, GLD: 6 }[ticker] ?? 0;
    expect(total).toBeCloseTo(before + shares, 6);
  }

  // The purchase shows on the category's own page…
  await page.getByRole('link', { name: 'Portfolio' }).click();
  await page.getByRole('link', { name: 'Kids' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Kids' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Kids purchases' }).locator('tbody tr')).toHaveCount(1);
  await expect(page.getByRole('img', { name: /^Now: VOO/ })).toBeVisible();

  // …and can be undone from the history.
  await page.getByRole('link', { name: 'Portfolio' }).click();
  await page.getByRole('button', { name: 'History and undo' }).click();
  await expect(page.getByRole('article')).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: 'Undo purchase' }).click();
  await expect(page.getByText(/^Nothing is recorded yet/)).toBeVisible();
  const reverted = await page.evaluate(() => JSON.parse(localStorage.getItem('stockbalance:data')!));
  expect(reverted.categories.find((c: { id: string }) => c.id === 'sample-pension').holdings).toEqual({ VOO: 40, VXUS: 150, BND: 60 });
  expect(reverted.categories.find((c: { id: string }) => c.id === 'sample-kids').cashIls).toBeCloseTo(250, 6);
});

test('phone: correct a number of shares, then record a sale, also after a reload', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const noSidewaysScroll = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  const kids = async () =>
    (await page.evaluate(() => JSON.parse(localStorage.getItem('stockbalance:data')!))).categories.find(
      (c: { id: string }) => c.id === 'sample-kids',
    );
  await page.goto('/');
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('3.6512')).toBeAttached();

  // Only the number changes.
  const card = page.getByRole('region', { name: 'Kids' });
  await card.getByRole('button', { name: 'VOO in Kids' }).click();
  await noSidewaysScroll();
  await page.getByRole('button', { name: 'Correct the number of shares' }).click();
  await page.getByLabel('Shares of VOO owned by Kids').fill('6');
  await noSidewaysScroll();
  await page.getByRole('button', { name: 'Save shares' }).click();
  await expect(card.getByRole('cell', { name: '6', exact: true })).toBeVisible();
  expect(await kids()).toMatchObject({ holdings: { VOO: 6, BND: 5 }, cashIls: 250 });

  // A sale adds its money to the cash: 2 × $575.30 × 3.6512.
  await page.getByRole('button', { name: 'I sold shares' }).click();
  const dialog = page.getByRole('dialog', { name: 'Record a sale' });
  await dialog.getByLabel('Stock').selectOption('VOO');
  await dialog.getByLabel('Shares of VOO sold from Kids').fill('2');
  await expect(dialog.getByText("₪4,201.07 will be added to Kids's cash")).toBeVisible();
  await noSidewaysScroll();
  expect(await dialog.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0);
  await dialog.getByRole('button', { name: 'Record sale' }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(card.getByRole('cell', { name: '4', exact: true })).toBeVisible();
  expect(await kids()).toMatchObject({ holdings: { VOO: 4, BND: 5 }, cashIls: 4451.07 });

  await page.getByRole('button', { name: 'History and undo' }).click();
  await expect(page.getByRole('article', { name: /^Sale on/ })).toContainText('$1,150.60 · ₪4,201.07 added to cash');
  await noSidewaysScroll();
  await page.getByRole('link', { name: '‹ Portfolio' }).click();
  await page.getByRole('link', { name: 'Kids' }).click();
  await expect(page.getByRole('region', { name: 'Kids sales' })).toContainText('2 VOO at $575.30');
  await noSidewaysScroll();
});

test('phone: move between categories, sell, and choose what to buy without the stock just sold', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fits = async () => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    const dialog = page.getByRole('dialog');
    if (await dialog.isVisible()) expect(await dialog.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(0);
  };
  const saved = async () => page.evaluate(() => JSON.parse(localStorage.getItem('stockbalance:data')!));
  const category = async (id: string) => (await saved()).categories.find((c: { id: string }) => c.id === id);
  await page.goto('/');
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('3.6512')).toBeAttached();

  await page.getByRole('button', { name: 'Move shares or cash' }).click();
  await page.getByLabel('From').selectOption({ label: 'Kids' });
  await page.getByLabel('Shares of VOO to move').fill('1.5');
  await page.getByLabel('Cash to move in ILS').fill('100');
  await fits();
  await page.getByRole('button', { name: 'Move', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(await category('sample-kids')).toMatchObject({ holdings: { VOO: 2, BND: 5 }, cashIls: 150 });
  expect(await category('sample-pension')).toMatchObject({ holdings: { VOO: 41.5 }, cashIls: 100 });
  expect((await saved()).transactions).toEqual([]);

  await page.getByRole('button', { name: 'I sold shares' }).click();
  await page.getByRole('dialog').getByLabel('Stock').selectOption('BND');
  await page.getByLabel('Shares of BND sold from Pension').fill('3');
  await expect(page.getByText(/^Invest leaves BND out until/)).toBeVisible();
  await fits();
  await page.getByRole('button', { name: 'Record sale' }).click();

  // BND is left out by itself; then only two stocks are chosen, and the choice survives a reload.
  await page.getByRole('link', { name: 'Invest', exact: true }).click();
  await page.getByLabel('Amount to invest in ILS').fill('20000');
  const orders = page.getByRole('region', { name: 'Orders to place' });
  const copy = orders.getByRole('button', { name: /^Copy .* shares? of/ });
  await expect(orders.getByRole('button', { name: 'Buy anyway: BND' })).toBeVisible();
  await expect(copy).toHaveText(['7', '17', '1']);
  for (const t of ['VOO', 'VXUS', 'QQQ']) await expect(orders.getByRole('button', { name: `Skip ${t}…` })).toBeVisible();
  await fits();
  await page.getByRole('button', { name: 'Choose which stocks to buy' }).click();
  await expect(page.getByRole('checkbox', { name: /^BND.*possible wash sale/ })).not.toBeChecked();
  await page.getByRole('button', { name: 'Untick all' }).click();
  await page.getByText('QQQ', { exact: true }).last().click();
  await page.getByRole('checkbox', { name: /^VXUS/ }).check();
  await fits();
  await page.getByRole('button', { name: 'Buy these' }).click();
  await expect(copy).toHaveCount(2);
  await page.reload();
  await expect(copy).toHaveCount(2);
  await expect(orders.getByText('You chose what to buy this round.')).toBeVisible();
  await fits();
});

test('data survives a reload, and backups download and restore', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Investments' })).toBeVisible();

  await page.getByRole('link', { name: 'Settings' }).click();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download backup' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^stockbalance-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const path = await download.path();
  const backup = JSON.parse(readFileSync(path, 'utf8'));
  expect(backup.categories).toHaveLength(3);

  await page.getByRole('button', { name: 'Delete all data' }).click();
  await page.getByLabel('Type DELETE to confirm').fill('DELETE');
  await page.getByRole('button', { name: 'Delete everything' }).click();
  await page.getByLabel('Backup file to restore').setInputFiles(path);
  await page.getByRole('button', { name: 'Replace my data' }).click();
  await page.reload();
  await page.getByRole('link', { name: 'Portfolio' }).click();
  await expect(page.getByRole('heading', { name: 'Pension' })).toBeVisible();
});

test('works on a phone-sized screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await page.getByRole('navigation').getByRole('link', { name: 'Invest' }).click();
  await page.getByLabel('Amount to invest in ILS').fill('10000');
  await expect(page.getByRole('region', { name: 'Orders to place' })).toBeVisible();
  // Nothing makes the whole page scroll sideways.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('phone: the broker view shows every value and the total whole while a price is missing', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/chart/VOO?**', (route) =>
    route.fulfill({ status: 404, json: { chart: { result: null, error: { code: 'Not Found', description: 'No data found' } } } }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByRole('region', { name: 'Market data' })).toContainText('3.6512');
  await page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem('stockbalance:data')!);
    delete data.prices.VOO;
    localStorage.setItem('stockbalance:data', JSON.stringify(data));
  });
  await page.reload();
  await page.getByText('Broker view').click();
  const table = page.locator('.broker-view .table-wrap');
  const total = table.locator('tfoot').getByText('at least $22,175.10');
  await expect(total).toBeVisible();
  const card = (await table.boundingBox())!;
  for (const cell of [total, table.getByRole('cell', { name: '$9,915.00' })]) {
    const box = (await cell.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(card.x + card.width);
  }
});

test('groups on a phone: move stocks into a group and split it by shares of the group', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await page.getByRole('navigation').getByRole('link', { name: 'Categories' }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '+ Add group' }).click();
  const box = dialog.getByRole('group', { name: /^Group/ });
  await box.getByLabel('Group name, group 1').fill('Abroad');
  const moveIn = box.getByLabel("Move one of the category's stocks into the group");
  await moveIn.selectOption({ label: 'VXUS (25%)' });
  await box.getByRole('button', { name: 'Move in' }).click();
  await moveIn.selectOption({ label: 'BND (15%)' });
  await box.getByRole('button', { name: 'Move in' }).click();
  await expect(box.getByLabel('Group target percent, group 1')).toHaveValue('40');
  await box.getByRole('radio', { name: /My own split/ }).check();
  await box.getByLabel('Share of the group, row 2').fill('60');
  await box.getByLabel('Share of the group, row 3').fill('40');
  await expect(box.getByText('Shares add up to 100%')).toBeVisible();
  // The box fits the screen: nothing scrolls sideways.
  const overflow = await dialog.evaluate((d) => d.scrollWidth - d.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await box.getByRole('button', { name: 'Done' }).click();
  await expect(dialog.getByText('VXUS 60% · BND 40%')).toBeVisible();
  await dialog.getByRole('button', { name: 'Save category' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('(VXUS 60%, BND 40%)')).toBeVisible();

  await page.getByRole('navigation').getByRole('link', { name: 'Invest' }).click();
  await page.getByLabel('Amount to invest in ILS').fill('10000');
  await expect(page.getByRole('region', { name: 'Orders to place' })).toBeVisible();
});

test('a stock typed wrong gets a suggestion, and the one put in shows its price (phone)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/categories');
  await page.getByRole('button', { name: 'Add your first category' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Fun');
  await dialog.getByLabel('Ticker, row 1').fill('appl');
  await dialog.getByLabel('Target percent, row 1').fill('100');
  await expect(dialog.getByText(/No price found for APPL\. Did you mean/)).toBeVisible();
  await dialog.getByRole('button', { name: /^Use AAPL/ }).click();
  await expect(dialog.getByLabel('Ticker, row 1')).toHaveValue('AAPL');
  await dialog.getByLabel('Target percent, row 1').click();
  await expect(dialog.getByText('$235.40')).toBeVisible();
  // The short note stays on one line under the ticker (nothing below moves when it changes).
  const note = dialog.locator('.ticker-note').first();
  expect((await note.boundingBox())!.height).toBeLessThan(24);
  const overflow = await dialog.evaluate((d) => d.scrollWidth - d.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await dialog.getByRole('button', { name: 'Save category' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('AAPL 100%')).toBeVisible();
});


test('narrow phone: order lines that do not fit go to two lines inside the receipt, and back when wider', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await expect(page.getByText('3.6512')).toBeVisible();
  await page.getByRole('navigation').getByRole('link', { name: 'Invest' }).click();
  // Fractional shares make the longest order lines ("12.982877").
  await page.locator('details.options > summary').click();
  await page.getByRole('checkbox', { name: 'My broker only sells whole shares' }).uncheck();
  await page.getByLabel('Amount to invest in ILS').fill('5000');
  const orders = page.getByRole('region', { name: 'Orders to place' });
  await expect(orders.locator('table.orders-stacked')).toBeVisible();
  await expect(orders.locator('.order-cost-under').first()).toBeVisible();
  const inside = await page.evaluate(() => {
    const card = document.querySelector('.receipt')!;
    const inner = card.getBoundingClientRect().right - parseFloat(getComputedStyle(card).paddingRight);
    return document.querySelector('table.orders')!.getBoundingClientRect().right <= inner + 0.5;
  });
  expect(inside, 'the orders stay inside the receipt').toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  // On a wider phone the same orders fit on one line each again.
  await page.setViewportSize({ width: 430, height: 780 });
  await expect(orders.locator('table.orders-stacked')).toHaveCount(0);
});

test('phone: Back closes an open dialog, asks when something was typed, and then leaves the page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await page.getByRole('link', { name: 'Invest', exact: true }).click();
  await page.getByLabel('Amount to invest in ILS').fill('10000');
  const dialog = page.getByRole('dialog');
  const open = () => page.getByRole('button', { name: 'I made a purchase' }).click();

  await open();
  await page.evaluate(() => history.back());
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/#\/invest$/);

  await open();
  await dialog.getByLabel('Price paid for BND').fill('73.33');
  await page.evaluate(() => history.back());
  await expect(dialog.getByRole('alert')).toContainText('Close without saving what you typed?');
  await dialog.getByRole('button', { name: 'Keep editing' }).click();
  await expect(dialog.getByLabel('Price paid for BND')).toHaveValue('73.33');
  // A reload in the middle brings the dialog back as it was.
  await page.reload();
  await expect(dialog.getByLabel('Price paid for BND')).toHaveValue('73.33');
  await page.evaluate(() => history.back());
  await dialog.getByRole('button', { name: 'Discard' }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/#\/invest$/);

  // One dialog in another one's place, closed by hand: Back then leaves the page at once.
  await page.getByRole('link', { name: 'Portfolio' }).click();
  await page.getByRole('button', { name: 'VOO in Pension' }).click();
  await page.getByRole('button', { name: 'Correct the number of shares' }).click();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  await page.evaluate(() => history.back());
  await expect(page).toHaveURL(/#\/invest$/);
});

test('phone: the confirmation is in sight after recording from further down, and no Back press does nothing', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Load sample data' }).click();
  await page.getByRole('link', { name: 'Invest', exact: true }).click();
  await page.getByLabel('Amount to invest in ILS').fill('10000');
  const dialog = page.getByRole('dialog');
  await page.evaluate(() => scrollBy(0, 400));
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(200);
  await page.getByRole('button', { name: 'I made a purchase' }).click();
  await dialog.getByRole('button', { name: 'Record purchase' }).click();
  await expect(dialog).toBeHidden();
  await page.waitForTimeout(400);
  await expect(page.getByRole('heading', { name: 'Purchase recorded' })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => [scrollY, history.scrollRestoration])).toEqual([0, 'auto']);

  // To another page from inside a dialog, and back: one press.
  await page.getByLabel('Amount to invest in ILS').fill('10000');
  await page.getByRole('link', { name: 'Portfolio' }).click();
  await page.getByRole('button', { name: 'I bought shares' }).click();
  await dialog.getByRole('button', { name: 'record them there' }).click();
  await expect(page).toHaveURL(/#\/invest$/);
  await page.evaluate(() => history.back());
  await expect(page).toHaveURL(/#\/portfolio$/);
  await page.evaluate(() => history.back());
  await expect(page).toHaveURL(/#\/invest$/);

  // A reload with an untouched dialog open closes it, and leaves nothing behind.
  await page.getByRole('button', { name: 'I made a purchase' }).click();
  await expect(dialog).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Amount to invest in ILS')).toHaveValue('10,000');
  await expect(dialog).toBeHidden();
  await page.waitForTimeout(300);
  await page.evaluate(() => history.back());
  await expect(page).not.toHaveURL(/#\/invest$/);

  // Deleting a category from its own page goes to Categories in the dialog's place.
  await page.goto('/#/categories');
  await page.getByRole('link', { name: /^Kids/ }).click();
  await expect(page).toHaveURL(/#\/category\//);
  await page.getByRole('button', { name: 'More…' }).click();
  await page.getByRole('button', { name: /^Delete category/ }).click();
  await dialog.getByRole('button', { name: 'Delete category' }).click();
  await expect(page).toHaveURL(/#\/categories$/);
  await page.evaluate(() => history.back());
  await expect(page.getByText(/no longer exists/)).toBeVisible();
  await page.evaluate(() => history.back());
  await expect(page).toHaveURL(/#\/categories$/);
});
