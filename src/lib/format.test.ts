import { describe, expect, it, vi } from 'vitest';
import { fmtDate, fmtDateTime, parseNumber } from './format';

describe('parseNumber', () => {
  it('reads plain numbers, money signs and thousands separators', () => {
    expect(parseNumber('2.5')).toBe(2.5);
    expect(parseNumber(' ₪10,000 ')).toBe(10000);
    expect(parseNumber('$1,234,567.89')).toBe(1234567.89);
    expect(parseNumber('-1,000')).toBe(-1000);
    expect(parseNumber('.5')).toBe(0.5);
  });

  it('does not read a decimal comma as a thousands separator', () => {
    expect(parseNumber('3,5')).toBeNull();
    expect(parseNumber('12,34')).toBeNull();
    expect(parseNumber('1,0000')).toBeNull();
    expect(parseNumber('1000,')).toBeNull();
    for (const s of ['0,125', '0,250', '00,125', '012,500', '-0,125']) expect(parseNumber(s)).toBeNull();
    expect(parseNumber('100,250.5')).toBe(100250.5);
  });

  it('reads an amount copied from a Hebrew page, with its invisible direction marks', () => {
    const copied = new Intl.NumberFormat('he-IL', { style: 'currency', currency: 'ILS' }).format(20000);
    expect(copied).toMatch(/[\u200e\u200f]/);
    expect(parseNumber(copied)).toBe(20000);
    expect(parseNumber('\u2066-1,234.5\u2069')).toBe(-1234.5);
    expect(parseNumber('\u200f')).toBeNull();
  });

  it('rejects what is not a number', () => {
    for (const s of ['', '-', '.', 'abc', '1.2.3', '1e5']) expect(parseNumber(s)).toBeNull();
  });
});

describe('dates', () => {
  it("are in English whatever the browser's language is", () => {
    const iso = new Date(2026, 11, 23, 17, 3).toISOString();
    const locales: unknown[] = [];
    const spy = (name: 'toLocaleString' | 'toLocaleDateString') => {
      const real = Date.prototype[name] as (l?: string, o?: Intl.DateTimeFormatOptions) => string;
      return vi.spyOn(Date.prototype, name).mockImplementation(function (this: Date, l?: unknown, o?: Intl.DateTimeFormatOptions) {
        locales.push(l);
        return real.call(this, (l as string) ?? 'he-IL', o); // a browser set to Hebrew
      });
    };
    const spies = [spy('toLocaleString'), spy('toLocaleDateString')];
    expect(fmtDate(iso)).toBe('23 Dec 2026');
    expect(fmtDateTime(iso)).toBe('23 Dec 2026, 17:03');
    expect(locales).not.toContain(undefined);
    spies.forEach((x) => x.mockRestore());
  });
});
