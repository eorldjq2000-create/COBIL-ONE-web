import { describe, it, expect, vi, beforeEach } from 'vitest';
import { sendDriverSms } from './sendDriverSms';
import { TokenError } from '@/lib/tokens/tokenPolicy';

vi.mock('@/services/usage/meteredUsage', () => ({
  reserveUsage: vi.fn(),
  refundUsage: vi.fn(),
}));

vi.mock('@/services/usage/usageMonthly', () => ({
  writeUsageExtras: vi.fn(),
}));

import { reserveUsage, refundUsage } from '@/services/usage/meteredUsage';
import { writeUsageExtras } from '@/services/usage/usageMonthly';

describe('sendDriverSms', () => {
  const dummyDb: any = {
    runTransaction: async (cb: (tx: any) => Promise<any>) => cb({ set: vi.fn() }),
  };

  const baseInput = {
    cc: 'cobil',
    uid: 'u_tester',
    to: '01012345678',
    body: '배송 안내 배차표 링크',
    idempotencyKey: 'idemp_key_1',
    now: new Date('2026-10-10T10:00:00Z'),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('mode="off" -> reserve 0, 공급자 0, 환불 0, 503 반환', async () => {
    const provider = vi.fn();
    const res = await sendDriverSms(dummyDb, baseInput, { mode: 'off', provider });
    expect(res).toEqual({ ok: false, code: 'SMS_PROVIDER_OFF', status: 503 });
    expect(reserveUsage).not.toHaveBeenCalled();
    expect(provider).not.toHaveBeenCalled();
    expect(refundUsage).not.toHaveBeenCalled();
  });

  it('형식 오류 3종 -> 400 및 reserve 0', async () => {
    const provider = vi.fn();
    const badPhone = await sendDriverSms(dummyDb, { ...baseInput, to: '02-123' }, { mode: 'mock', provider });
    expect(badPhone).toEqual({ ok: false, code: 'SMS_INVALID_TARGET', status: 400 });

    const badBody = await sendDriverSms(dummyDb, { ...baseInput, body: '' }, { mode: 'mock', provider });
    expect(badBody).toEqual({ ok: false, code: 'SMS_INVALID_MESSAGE', status: 400 });

    const badKeyInMsg = await sendDriverSms(dummyDb, { ...baseInput, idempotencyKey: 'k'.repeat(201) }, { mode: 'mock', provider }).catch((e) => e);
    expect(badKeyInMsg.status).toBe(400);

    expect(reserveUsage).not.toHaveBeenCalled();
  });

  it('키 경계: 200자 통과, 201자 throw, 슬래시 포함 throw', async () => {
    const provider = vi.fn().mockResolvedValue({ ok: true });
    vi.mocked(reserveUsage).mockResolvedValue({ mode: 'COUNT_ONLY', replay: false } as any);

    const key200 = 'a'.repeat(200);
    const res200 = await sendDriverSms(dummyDb, { ...baseInput, idempotencyKey: key200 }, { mode: 'mock', provider });
    expect(res200.ok).toBe(true);

    await expect(sendDriverSms(dummyDb, { ...baseInput, idempotencyKey: 'a'.repeat(201) }, { mode: 'mock', provider })).rejects.toThrow();
    await expect(sendDriverSms(dummyDb, { ...baseInput, idempotencyKey: 'a/b' }, { mode: 'mock', provider })).rejects.toThrow();
  });

  it('정상 발송 -> reserve 1회(인자 단언), 공급자 1회, usage 모드 전달', async () => {
    const modes = ['COUNT_ONLY', 'INCLUDED', 'COIN'] as const;
    for (const mode of modes) {
      vi.clearAllMocks();
      vi.mocked(reserveUsage).mockResolvedValue({ mode, replay: false } as any);
      const provider = vi.fn().mockResolvedValue({ ok: true });

      const res = await sendDriverSms(dummyDb, baseInput, { mode: 'mock', provider });
      expect(res).toEqual({ ok: true, usage: mode });
      expect(reserveUsage).toHaveBeenCalledWith(dummyDb, {
        cc: 'cobil',
        feature: 'sms_driver',
        unitKey: 'idemp_key_1',
        uid: 'u_tester',
        now: baseInput.now,
      });
      expect(provider).toHaveBeenCalledTimes(1);
    }
  });

  it('TokenError(INSUFFICIENT_TOKENS) -> 402 및 공급자 0', async () => {
    vi.mocked(reserveUsage).mockRejectedValue(new TokenError('INSUFFICIENT_TOKENS'));
    const provider = vi.fn();
    const res = await sendDriverSms(dummyDb, baseInput, { mode: 'mock', provider });
    expect(res).toEqual({ ok: false, code: 'INSUFFICIENT_COINS', status: 402 });
    expect(provider).not.toHaveBeenCalled();
  });

  it('reserve replay -> 409 DUPLICATE_KEY 및 공급자 0', async () => {
    vi.mocked(reserveUsage).mockResolvedValue({ replay: true, mode: 'COUNT_ONLY' } as any);
    const provider = vi.fn();
    const res = await sendDriverSms(dummyDb, baseInput, { mode: 'mock', provider });
    expect(res).toEqual({ ok: false, code: 'DUPLICATE_KEY', status: 409 });
    expect(provider).not.toHaveBeenCalled();
  });

  it('그 밖 예외는 그대로 throw', async () => {
    vi.mocked(reserveUsage).mockRejectedValue(new Error('DB_CONNECT_FAIL'));
    await expect(sendDriverSms(dummyDb, baseInput, { mode: 'mock' })).rejects.toThrow('DB_CONNECT_FAIL');
  });

  it('공급자 실패 -> refund 1회, extras 1회, status 502', async () => {
    vi.mocked(reserveUsage).mockResolvedValue({ mode: 'COIN', replay: false } as any);
    vi.mocked(refundUsage).mockResolvedValue({ refunded: true, coins: 1 } as any);
    const provider = vi.fn().mockResolvedValue({ ok: false });

    const res = await sendDriverSms(dummyDb, baseInput, { mode: 'mock', provider });
    expect(res).toEqual({ ok: false, code: 'SMS_SEND_FAILED', status: 502 });
    expect(refundUsage).toHaveBeenCalledWith(
      dummyDb,
      { cc: 'cobil', feature: 'sms_driver', unitKey: 'idemp_key_1' },
      { uid: 'u_tester', description: '배차 기사 문자 발송 실패 환불' }
    );
    expect(writeUsageExtras).toHaveBeenCalledTimes(1);
  });

  it('공급자 시간초과 -> status 504', async () => {
    vi.mocked(reserveUsage).mockResolvedValue({ mode: 'COIN', replay: false } as any);
    vi.mocked(refundUsage).mockResolvedValue({ refunded: true, coins: 1 } as any);
    const hangingProvider = vi.fn().mockImplementation(() => new Promise(() => {}));

    const res = await sendDriverSms(dummyDb, baseInput, { mode: 'mock', provider: hangingProvider, timeoutMs: 15 });
    expect(res).toEqual({ ok: false, code: 'SMS_TIMEOUT', status: 504 });
  });

  it('refund 던지면 console.error 출력 후 rethrow (로그에 원문 없음)', async () => {
    vi.mocked(reserveUsage).mockResolvedValue({ mode: 'COIN', replay: false } as any);
    vi.mocked(refundUsage).mockRejectedValue(new Error('SECRET_INTERNAL_REFUND_FAIL'));
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    await expect(
      sendDriverSms(dummyDb, baseInput, { mode: 'mock', provider: vi.fn().mockResolvedValue({ ok: false }) })
    ).rejects.toThrow('SECRET_INTERNAL_REFUND_FAIL');

    expect(errSpy).toHaveBeenCalledWith('[sms] usage refund failed');
    for (const call of errSpy.mock.calls) {
      expect(call.join(' ')).not.toContain('SECRET_INTERNAL_REFUND_FAIL');
    }
    errSpy.mockRestore();
  });

  it('동시 2회 호출 시 첫 번째만 성공, 두 번째는 DUPLICATE_KEY -> 공급자 1회', async () => {
    let called = false;
    vi.mocked(reserveUsage).mockImplementation(async () => {
      if (!called) {
        called = true;
        return { mode: 'COUNT_ONLY', replay: false } as any;
      }
      return { mode: 'COUNT_ONLY', replay: true } as any;
    });
    const provider = vi.fn().mockResolvedValue({ ok: true });

    const [r1, r2] = await Promise.all([
      sendDriverSms(dummyDb, baseInput, { mode: 'mock', provider }),
      sendDriverSms(dummyDb, baseInput, { mode: 'mock', provider }),
    ]);

    expect(r1.ok).toBe(true);
    expect(r2).toEqual({ ok: false, code: 'DUPLICATE_KEY', status: 409 });
    expect(provider).toHaveBeenCalledTimes(1);
  });
});
