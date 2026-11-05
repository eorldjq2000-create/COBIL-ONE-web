import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  set: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: () => ({
      doc: () => ({
        create: mocks.create,
        set: mocks.set,
      }),
    }),
  }),
}));

import { recordSuspectPaymentDlq } from './suspectPaymentDlq';

describe('recordSuspectPaymentDlq (DLQ 재전달 멱등성 및 해결 상태 보존)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('해결된(resolved: true) 건 재전달 시 resolved 가 그대로 유지된다 (.create() ALREADY_EXISTS)', async () => {
    // 기존 건이 이미 생성되어 있어 ALREADY_EXISTS (code 6) 에러 발생 시뮬레이션
    const err: any = new Error('ALREADY_EXISTS');
    err.code = 6;
    mocks.create.mockRejectedValue(err);

    await expect(
      recordSuspectPaymentDlq('pay_123', 'FORBIDDEN_USER', { customer: { id: 'u1' } }, { company_code: 'c1' })
    ).resolves.toBeUndefined();

    // .create() 가 호출되었는지 확인 (.set() 이 아님)
    expect(mocks.create).toHaveBeenCalledTimes(1);
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it('ALREADY_EXISTS 가 아닌 다른 에러는 로그를 남기고 throw 한다', async () => {
    const networkErr = new Error('NETWORK_TIMEOUT');
    mocks.create.mockRejectedValue(networkErr);

    await expect(
      recordSuspectPaymentDlq('pay_123', 'FORBIDDEN_USER', { customer: { id: 'u1' } }, { company_code: 'c1' })
    ).rejects.toThrow('NETWORK_TIMEOUT');
  });
});
