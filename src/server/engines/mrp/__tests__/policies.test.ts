import { describe, expect, it } from 'vitest';
import { calculateMrp } from '../calc';
import { input, item } from './input';

describe('MRP BOM policy boundaries', () => {
  const bom = { id: 'b', itemId: 'root', revision: '1', validFrom: '2020-01-01',
    validTo: null, yieldRate: '0.9', components: [
      { itemId: 'part', quantity: '0.5', scrapRate: '0.1' }] };

  it('rounds yield and scrap requirements upward at six decimal places', () => {
    const result = calculateMrp(input({ items: [item('root'),item()],boms: [bom],
      demands: [{ itemId: 'root',quantity: '1',date: '2026-01-02' }] }));
    expect(result.requirements.find((r) => r.itemId === 'part')?.grossQuantity).toBe('0.611112');
  });

  it('rejects overlapping and ineffective BOM revisions', () => {
    const data = input({ items: [item('root'),item()],boms: [bom,{ ...bom,id: 'b2' }],
      demands: [{ itemId: 'root',quantity: '1',date: '2026-01-02' }] });
    expect(() => calculateMrp(data)).toThrow('AMBIGUOUS_BOM');
    expect(() => calculateMrp({ ...data,boms: [{ ...bom,validTo: '2025-12-31' }] }))
      .toThrow('BOM_NOT_EFFECTIVE');
  });

  it('rejects missing components and invalid yield rates', () => {
    const data = input({ items: [item('root')],boms: [bom],
      demands: [{ itemId: 'root',quantity: '1',date: '2026-01-02' }] });
    expect(() => calculateMrp(data)).toThrow('ITEM_NOT_FOUND');
    expect(() => calculateMrp({ ...data,boms: [{ ...bom,yieldRate: '0' }] }))
      .toThrow('INVALID_BOM');
  });
});
