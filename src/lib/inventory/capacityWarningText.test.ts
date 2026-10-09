import { describe, expect, it } from 'vitest';
import { formatCapacityWarning } from './capacityWarningText';

describe('formatCapacityWarning', () => {
  it('correctly replaces {used}, {incoming}, {capacity} placeholders', () => {
    const template = '입고 후 창고 용량을 넘습니다({used}+{incoming}/{capacity} 파렛트)';
    const warning = {
      capacity: 100,
      used: 80,
      incomingPallets: 30,
    };
    const result = formatCapacityWarning(template, warning);
    expect(result).toBe('입고 후 창고 용량을 넘습니다(80+30/100 파렛트)');
  });

  it('replaces all placeholders when template contains multiple instances', () => {
    const template = '{used} used, {incoming} incoming, {capacity} max. ({used}+{incoming} > {capacity})';
    const warning = {
      capacity: 50,
      used: 40,
      incomingPallets: 15,
    };
    const result = formatCapacityWarning(template, warning);
    expect(result).toBe('40 used, 15 incoming, 50 max. (40+15 > 50)');
  });

  it('uses default template when template is empty', () => {
    const warning = {
      capacity: 200,
      used: 150,
      incomingPallets: 60,
    };
    const result = formatCapacityWarning('', warning);
    expect(result).toBe('입고 후 창고 용량을 넘습니다(150+60/200 파렛트)');
  });

  it('handles optional or missing fields gracefully with 0 defaults', () => {
    const template = '용량: {capacity}, 사용: {used}, 입고: {incoming}';
    const result = formatCapacityWarning(template, {} as any);
    expect(result).toBe('용량: 0, 사용: 0, 입고: 0');
  });

  it('supports incoming alias if incomingPallets is omitted', () => {
    const template = '합계: {used}+{incoming}/{capacity}';
    const warning = {
      capacity: 10,
      used: 5,
      incoming: 6,
    } as any;
    const result = formatCapacityWarning(template, warning);
    expect(result).toBe('합계: 5+6/10');
  });
});
