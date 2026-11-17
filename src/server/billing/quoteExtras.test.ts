import { describe, it, expect, vi } from 'vitest';
import type { QuoteInput } from './types';
import {
  hasExtendedFields,
  assertExtendedAllowed,
  priceAddons,
  priceExtraSeats,
} from './quoteExtras';

describe('quoteExtras unit tests', () => {
  it('hasExtendedFields: 새 필드 하나라도 있으면 true, 없으면 false', () => {
    const base: QuoteInput = {
      planVersionId: '018f0000-0000-7000-8000-000000000001',
      seats: 1,
      startsOn: '2026-03-01',
      endsOn: '2026-03-31',
    };
    expect(hasExtendedFields(base)).toBe(false);
    expect(hasExtendedFields({ ...base, couponCode: 'TEN10' })).toBe(true);
    expect(hasExtendedFields({ ...base, addons: { addon_bank: 2 } })).toBe(true);
    expect(hasExtendedFields({ ...base, extraSeats: 1 })).toBe(true);
  });

  it('assertExtendedAllowed: 플래그 false 면 CHECKOUT_FIELD_NOT_ENABLED, 새 필드 없으면 query 0회', async () => {
    const client = { query: vi.fn() };
    const base: QuoteInput = {
      planVersionId: '018f0000-0000-7000-8000-000000000001',
      seats: 1,
      startsOn: '2026-03-01',
      endsOn: '2026-03-31',
    };

    await assertExtendedAllowed(client as any, base);
    expect(client.query).toHaveBeenCalledTimes(0);

    client.query.mockResolvedValueOnce({ rows: [{ v: false }] });
    await expect(
      assertExtendedAllowed(client as any, { ...base, couponCode: 'TEN10' })
    ).rejects.toMatchObject({ status: 400, code: 'CHECKOUT_FIELD_NOT_ENABLED' });
  });

  it('priceAddons: 설정 9000 이면 은행 2계좌 18000n, 설정 범위 밖이면 카탈로그 가격', async () => {
    const client = { query: vi.fn() };

    client.query.mockResolvedValueOnce({ rows: [{ v: 9000 }] });
    const p1 = await priceAddons(client as any, { addon_bank: 2 });
    expect(p1).toBe(BigInt(18000));

    client.query.mockResolvedValueOnce({ rows: [{ v: -1 }] });
    const p2 = await priceAddons(client as any, { addon_bank: 2 });
    expect(p2).toBe(BigInt(14000));
  });

  it('priceExtraSeats: 단가 설정 없으면 409 EXTRA_SEATS_NOT_FOR_SALE, maxStaff null 이면 400', async () => {
    const client = { query: vi.fn() };

    await expect(
      priceExtraSeats(client as any, 'comp-1', 2, null, false)
    ).rejects.toMatchObject({ status: 400, code: 'QUOTE_UNAVAILABLE' });

    client.query.mockResolvedValueOnce({ rows: [{ v: null }] });
    await expect(
      priceExtraSeats(client as any, 'comp-1', 2, 10, false)
    ).rejects.toMatchObject({ status: 409, code: 'EXTRA_SEATS_NOT_FOR_SALE' });
  });

  it('assertExtendedAllowed: renewal 이면 플래그를 읽지 않는다', async () => {
    const client = { query: vi.fn() };
    const extendedInput: QuoteInput = {
      planVersionId: '018f0000-0000-7000-8000-000000000001',
      seats: 1,
      startsOn: '2026-03-01',
      endsOn: '2026-03-31',
      extraSeats: 2,
    };

    await expect(
      assertExtendedAllowed(client as any, extendedInput, { renewal: true })
    ).resolves.toBeUndefined();
    expect(client.query).toHaveBeenCalledTimes(0);

    await expect(
      assertExtendedAllowed(
        client as any,
        { ...extendedInput, couponCode: 'TEN10', prorate: true },
        { renewal: true }
      )
    ).rejects.toMatchObject({ status: 400, code: 'QUOTE_UNAVAILABLE' });
  });

  it('일할이어도 부가 옵션·추가 좌석만 오면 통과한다', async () => {
    const client = { query: vi.fn().mockResolvedValue({ rows: [{ v: true }] }) };
    const extendedInput: QuoteInput = {
      planVersionId: '018f0000-0000-7000-8000-000000000001',
      seats: 1,
      startsOn: '2026-03-01',
      endsOn: '2026-03-31',
      extraSeats: 2,
    };
    await expect(
      assertExtendedAllowed(client as any, { ...extendedInput, prorate: true })
    ).resolves.toBeUndefined();
  });

  it('일할에 쿠폰이 오면 400', async () => {
    const client = { query: vi.fn().mockResolvedValue({ rows: [{ v: true }] }) };
    const extendedInput: QuoteInput = {
      planVersionId: '018f0000-0000-7000-8000-000000000001',
      seats: 1,
      startsOn: '2026-03-01',
      endsOn: '2026-03-31',
      extraSeats: 2,
    };
    await expect(
      assertExtendedAllowed(client as any, { ...extendedInput, couponCode: 'TEN10', prorate: true })
    ).rejects.toMatchObject({ status: 400, code: 'QUOTE_UNAVAILABLE' });
  });
});
