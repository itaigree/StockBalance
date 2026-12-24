import { describe, expect, it } from 'vitest';
import type { Category } from '../types';
import { applyImport, defaultTarget, parseCsv, parseYahooPortfolioCsv } from './importCsv';
import { YAHOO_CSV } from './importCsv.fixture';
import { yahooSymbol } from './prices';

describe('parseCsv', () => {
  it('handles quotes, escaped quotes, commas and CRLF', () => {
    expect(parseCsv('a,"b,c","d ""e"""\r\n1,,3')).toEqual([
      ['a', 'b,c', 'd "e"'],
      ['1', '', '3'],
    ]);
  });
});

describe('parseYahooPortfolioCsv', () => {
  it('nets buys and sells per portfolio and skips non-USD stocks', () => {
    const r = parseYahooPortfolioCsv(YAHOO_CSV);
    expect(r).toMatchObject({
      ok: true,
      portfolios: [
        { name: 'My Portfolio', holdings: { 'MXWO.L': 3, VT: 12.5 } },
        { name: 'Pension', holdings: { VTI: 5 } },
      ],
    });
    expect(r.ok && r.warnings.join(' ')).toMatch(/TEVA\.TA \(ILA\)/);
  });

  it('turns Yahoo share-class symbols into the app form (BRK-B → BRK.B)', () => {
    const csv = 'Symbol,Portfolio,Currency,Shares Owned,Type\nBRK-B,Pension,USD,10,Buy\nBF-B,Pension,USD,2,Buy\nVOO,Pension,USD,2,Buy\n';
    expect(parseYahooPortfolioCsv(csv)).toMatchObject({ ok: true, portfolios: [{ name: 'Pension', holdings: { 'BRK.B': 10, 'BF.B': 2, VOO: 2 } }] });
  });

  it('rejects files that are not portfolio exports', () => {
    expect(parseYahooPortfolioCsv('name,age\nx,1')).toMatchObject({ ok: false });
    expect(parseYahooPortfolioCsv('Symbol,Shares Owned\n')).toMatchObject({ ok: false, error: /No holdings/ });
  });
});

describe('applyImport', () => {
  it('empties the category of a portfolio that was completely sold', () => {
    const r = parseYahooPortfolioCsv(
      'Symbol,Portfolio,Currency,Shares Owned,Type\nVTI,Pension,USD,5,Buy\nVTI,Pension,USD,5,Sell\nVT,Kids,USD,3,Buy\nVOO,Old,USD,1,Buy\nVOO,Old,USD,1,Sell\nQQQ,Short,USD,1,Sell\n',
    );
    if (!r.ok) throw new Error(r.error);
    // "Short" sold more than it bought: unclear, so it is only warned about.
    expect(r.portfolios).toEqual([
      { name: 'Pension', holdings: {} },
      { name: 'Kids', holdings: { VT: 3 } },
      { name: 'Old', holdings: {} },
    ]);
    const targets = r.portfolios.map((p) => defaultTarget([pension], p));
    // No category called "Old": nothing to empty, and no empty category is made for it.
    expect(targets).toEqual([{ kind: 'existing', categoryId: 'p' }, { kind: 'new', name: 'Kids' }, { kind: 'skip' }]);
    const result = applyImport([pension], r.portfolios, targets);
    expect(result.map((c) => [c.name, c.holdings])).toEqual([
      ['pension', {}],
      ['Kids', { VT: 3 }],
    ]);
    expect(result[0]).toMatchObject({ targets: pension.targets, cashIls: 50 });
  });

  it.each([
    ['a stock in another currency', 'TEVA.TA,Pension,ILA,100,Buy'],
    ['an unreadable number of shares', 'VOO,Pension,USD,"1,000",Buy'],
    ['a type it does not know', 'VOO,Pension,USD,40,Transfer'],
  ])('does not call a portfolio sold out when it skipped %s', (_, row) => {
    const r = parseYahooPortfolioCsv(
      `Symbol,Portfolio,Currency,Shares Owned,Type\nVTI,Pension,USD,5,Buy\nVTI,Pension,USD,5,Sell\n${row}\nVT,Kids,USD,3,Buy\n`,
    );
    expect(r).toMatchObject({ ok: true, portfolios: [{ name: 'Kids', holdings: { VT: 3 } }] });
    expect(r.ok && r.warnings).toHaveLength(1);
  });

  it('does not call a portfolio sold out when nothing was ever sold in it', () => {
    const r = parseYahooPortfolioCsv('Symbol,Portfolio,Currency,Shares Owned,Type\nVTI,Pension,USD,0,Buy\nVT,Kids,USD,3,Buy\n');
    expect(r).toMatchObject({ ok: true, portfolios: [{ name: 'Kids', holdings: { VT: 3 } }] });
  });

  const pension: Category = {
    id: 'p',
    name: 'pension',
    color: '#2563eb',
    targets: [{ ticker: 'VTI', percent: 100 }],
    holdings: { VTI: 1, OLD: 3 },
    cashIls: 50,
    contribution: { kind: 'percent', percent: 70 },
  };

  it('matches categories by name by default', () => {
    expect(defaultTarget([pension], { name: 'Pension', holdings: {} })).toEqual({ kind: 'existing', categoryId: 'p' });
    expect(defaultTarget([pension], { name: 'Kids', holdings: { VT: 3 } })).toEqual({ kind: 'new', name: 'Kids' });
  });

  it('replaces holdings of the chosen category, creates new ones, skips, and adds up shared targets', () => {
    const result = applyImport(
      [pension],
      [
        { name: 'My Portfolio', holdings: { VTI: 5 } },
        { name: 'Eitan', holdings: { VT: 2 } },
        { name: 'Naveh', holdings: { VT: 1, VTI: 1 } },
        { name: 'Galit', holdings: { AMZN: 10 } },
      ],
      [
        { kind: 'existing', categoryId: 'p' },
        { kind: 'new', name: 'Kids' },
        { kind: 'new', name: ' kids ' },
        { kind: 'skip' },
      ],
    );
    expect(result[0]).toEqual({ ...pension, holdings: { VTI: 5 } });
    expect(result).toHaveLength(2);
    expect(result[1]).toMatchObject({ name: 'Kids', holdings: { VT: 3, VTI: 1 }, targets: [], contribution: { kind: 'none' } });
    expect(result[1].color).not.toBe(pension.color);
  });
});

describe('yahooSymbol', () => {
  it('converts US share classes but keeps exchange suffixes', () => {
    expect(yahooSymbol('BRK.B')).toBe('BRK-B');
    expect(yahooSymbol('MXWO.L')).toBe('MXWO.L');
    expect(yahooSymbol('VOO')).toBe('VOO');
  });
});
