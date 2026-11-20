import { describe, expect, it } from 'vitest';
import { calculateAbcClassification, type ProductSalesMargin } from './abcEngine';

const p = (id: string, sales: number): ProductSalesMargin => ({
  product_id: id, product_name: id, sales_amount: sales, cost_amount: 0, margin_amount: sales, margin_rate: 100,
});
const classes = (list: ProductSalesMargin[]) => calculateAbcClassification(list).map((r) => r.abc_class);

describe('PGR144 ABC 등급 — 직전 누적 기준(Business Central Item ABC Analysis)', () => {
  it('단일 품목은 A', () => {
    expect(classes([p('X', 1000)])).toEqual(['A']);
  });
  it('1위가 전체의 85% 이면 1위 A, 2위 B', () => {
    expect(classes([p('X', 85), p('Y', 15)])).toEqual(['A', 'B']);
  });
  it('80/15/5 는 A/B/C', () => {
    expect(classes([p('X', 80), p('Y', 15), p('Z', 5)])).toEqual(['A', 'B', 'C']);
  });
  it('직전 누적이 정확히 80% 인 품목은 B, 정확히 95% 인 품목은 C', () => {
    expect(classes([p('W', 40), p('X', 40), p('Y', 15), p('Z', 5)])).toEqual(['A', 'A', 'B', 'C']);
  });
  it('직전 누적 94% 인 마지막 품목은 B (100000/17500/7500)', () => {
    expect(classes([p('X', 100000), p('Y', 17500), p('Z', 7500)])).toEqual(['A', 'B', 'B']);
  });
  it('반올림으로 80.4% 가 80 으로 바뀌어 다음 품목이 A 가 되지 않는다', () => {
    expect(classes([p('X', 804), p('Y', 196)])).toEqual(['A', 'B']);
  });
  it('매출이 같은 품목은 정렬 위치와 관계없이 같은 등급', () => {
    expect(classes([p('A1', 10), p('B1', 70), p('C1', 10), p('D1', 10)])).toEqual(['A', 'A', 'A', 'A']);
  });
  it('매출 합이 0 이면 빈 배열', () => {
    expect(calculateAbcClassification([p('X', 0), p('Y', 0)])).toEqual([]);
  });
  it('cumulative_sales_ratio 는 지금처럼 자기 포함 누적의 반올림 정수', () => {
    const res = calculateAbcClassification([p('X', 80), p('Y', 15), p('Z', 5)]);
    expect(res.map((r) => r.cumulative_sales_ratio)).toEqual([80, 95, 100]);
  });
});
