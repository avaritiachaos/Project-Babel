import { describe, it, expect } from 'vitest';
import { fmtDate } from '../trpc';

describe('fmtDate', () => {
  it('formats ISO strings (how dates arrive over the wire)', () => {
    const formatted = fmtDate('2026-07-26T08:00:00.000Z');
    expect(formatted).not.toBe('2026-07-26T08:00:00.000Z');
    expect(formatted.length).toBeGreaterThan(0);
  });

  it('formats Date instances', () => {
    expect(fmtDate(new Date(0)).length).toBeGreaterThan(0);
  });

  it('falls back to the raw value for unparseable input', () => {
    expect(fmtDate('not-a-date')).toBe('not-a-date');
  });
});
