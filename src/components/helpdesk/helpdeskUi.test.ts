import { describe, it, expect, vi } from 'vitest';
import { formatWon, formatKstShort, formatKstFull } from './formatters';
import { CATEGORY_LABELS, PRIORITY_LABELS, STATUS_LABELS } from '@/lib/helpdesk/constants';
import { getSlaStatus } from '@/lib/helpdesk/slaCalculator';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (key: string) => key,
  }),
}));

describe('helpdesk UI formatters & badges logic', () => {
  it('formats Won currency with comma and 원 suffix without currency sign', () => {
    expect(formatWon(0)).toBe('0원');
    expect(formatWon(1234567)).toBe('1,234,567원');
    expect(formatWon(50000)).toBe('50,000원');
    expect(formatWon(50000)).not.toContain('\u20A9');
  });

  it('formats KST dates safely', () => {
    const iso = '2026-11-04T09:30:00.000Z';
    const shortFormatted = formatKstShort(iso);
    expect(shortFormatted).not.toBe('-');
    expect(shortFormatted).toContain(':');

    const fullFormatted = formatKstFull(iso);
    expect(fullFormatted).not.toBe('-');
    expect(fullFormatted).toContain('2026');

    expect(formatKstShort(null)).toBe('-');
    expect(formatKstFull(undefined)).toBe('-');
  });

  it('maps category, priority, and status labels properly', () => {
    expect(CATEGORY_LABELS.IT_EQUIPMENT).toBe('IT 장비/PC');
    expect(CATEGORY_LABELS.SOFTWARE).toBe('소프트웨어/계정');
    expect(PRIORITY_LABELS.URGENT).toBe('긴급');
    expect(PRIORITY_LABELS.HIGH).toBe('높음');
    expect(STATUS_LABELS.OPEN).toBe('접수');
    expect(STATUS_LABELS.RESOLVED).toBe('해결완료');
    expect(STATUS_LABELS.CLOSED).toBe('종결');
  });

  it('evaluates SLA status correctly for indicators', () => {
    const due = new Date(Date.now() + 3600 * 1000).toISOString();
    const status = getSlaStatus(due);
    expect(status).toBe('APPROACHING');
  });
});
