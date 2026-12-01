import { describe, expect, it } from 'vitest';
import { formatCarbonKg, formatCurrency, formatIntervalTime, formatKw, formatPct } from './format';

describe('formatters', () => {
  it('formats power and percentages with fixed decimals', () => {
    expect(formatKw(123.45)).toBe('123.5 kW');
    expect(formatPct(82.34)).toBe('82.3%');
  });

  it('formats interval indices to HH:MM 24h clock', () => {
    expect(formatIntervalTime(0)).toBe('00:00');
    expect(formatIntervalTime(72)).toBe('18:00');
    expect(formatIntervalTime(95)).toBe('23:45');
  });

  it('formats currency and estimated carbon', () => {
    expect(formatCurrency(1250, 'INR')).toContain('1,250');
    expect(formatCarbonKg(42.5)).toBe('42.5 kg CO2e (est.)');
  });
});
