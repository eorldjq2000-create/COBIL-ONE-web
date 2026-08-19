import { describe, it, expect } from 'vitest';
import { getAqlSampleSize } from './aqlSamplingTable';

describe('getAqlSampleSize (ISO 2859-1 AQL Sampling Table)', () => {
  it('handles small lot size (e.g. lot_size = 50, Level II, AQL 2.5)', () => {
    // 26~50 Level II -> Code D, Sample Size 8, Ac 0, Re 1
    const res = getAqlSampleSize(50, 'II', 2.5);
    expect(res.codeLetter).toBe('D');
    expect(res.sampleSize).toBe(8);
    expect(res.acceptNumber).toBe(0);
    expect(res.rejectNumber).toBe(1);
  });

  it('handles medium lot size (e.g. lot_size = 500, Level II, AQL 2.5)', () => {
    // 281~500 Level II -> Code H, Sample Size 50, Ac 2, Re 3
    const res = getAqlSampleSize(500, 'II', 2.5);
    expect(res.codeLetter).toBe('H');
    expect(res.sampleSize).toBe(50);
    expect(res.acceptNumber).toBe(2);
    expect(res.rejectNumber).toBe(3);
  });

  it('handles large lot size (e.g. lot_size = 5000, Level II, AQL 2.5)', () => {
    // 3201~10000 Level II -> Code L, Sample Size 200, Ac 7, Re 8
    const res = getAqlSampleSize(5000, 'II', 2.5);
    expect(res.codeLetter).toBe('L');
    expect(res.sampleSize).toBe(200);
    expect(res.acceptNumber).toBe(7);
    expect(res.rejectNumber).toBe(8);
  });

  it('handles different inspection levels (e.g. Level I vs Level III for lot_size = 1000)', () => {
    // 501~1200 Level I -> Code G (Sample 32), Level III -> Code K (Sample 125)
    const level1 = getAqlSampleSize(1000, 'I', 2.5);
    const level3 = getAqlSampleSize(1000, 'III', 2.5);

    expect(level1.codeLetter).toBe('G');
    expect(level1.sampleSize).toBe(32);

    expect(level3.codeLetter).toBe('K');
    expect(level3.sampleSize).toBe(125);
  });

  it('handles small lot boundary (< sample size)', () => {
    const res = getAqlSampleSize(5, 'II', 2.5);
    expect(res.codeLetter).toBe('A');
    expect(res.sampleSize).toBe(2); // lotSize 5 is >= 2, sample size is 2
  });
});
