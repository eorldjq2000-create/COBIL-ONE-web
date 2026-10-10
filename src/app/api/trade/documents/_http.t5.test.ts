import { describe, it, expect, vi } from 'vitest';
import { TradeDocError } from '@/lib/trade/tradeDocModel';
import { TradeAdapterError } from '@/lib/trade/adapters/tradeAdapterTypes';

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(),
}));

import { tradeErrorResponse } from './_http';

describe('tradeErrorResponse detail handling (T-5a)', () => {
  it('includes detail keys in response body when detail is present', async () => {
    const blockers = [{ field: 'bl_number', reason: 'REQUIRED' }];
    const err = new TradeDocError('CONFIRM_BLOCKED', null, { blockers });
    const res = tradeErrorResponse(err);

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('CONFIRM_BLOCKED');
    expect(body.error).toBe('확정할 수 없는 칸이 남아 있습니다.');
    expect(body.blockers).toEqual(blockers);
  });

  it('does not allow detail to overwrite code or error properties', async () => {
    const err = new TradeDocError('REV_CONFLICT', null, {
      code: 'FAKE_CODE',
      error: 'FAKE_ERROR',
      current_rev: 3,
    });
    const res = tradeErrorResponse(err);

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('REV_CONFLICT');
    expect(body.error).toBe('다른 변경이 먼저 저장되었습니다. 새로 고친 뒤 다시 시도하세요.');
    expect(body.current_rev).toBe(3);
  });

  it('keeps response body with only error and code when detail is absent', async () => {
    const err = new TradeDocError('INVALID_INPUT');
    const res = tradeErrorResponse(err);

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body).toEqual({
      error: '입력값이 올바르지 않습니다.',
      code: 'INVALID_INPUT',
    });
    expect(Object.keys(body).sort()).toEqual(['code', 'error']);
  });

  it('maintains Retry-After header when status is 429 and retryAfterSec is given', async () => {
    const err = new TradeDocError('RATE_LIMITED', 30, { reason: 'too_fast' });
    const res = tradeErrorResponse(err);

    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('30');
    const body = await res.json();
    expect(body.code).toBe('RATE_LIMITED');
    expect(body.reason).toBe('too_fast');
  });

  it('keeps TradeAdapterError and generic Error behavior unchanged', async () => {
    const storageErr = new TradeAdapterError('TRADE_STORAGE_NOT_CONFIGURED');
    const resStorage = tradeErrorResponse(storageErr);
    expect(resStorage.status).toBe(503);
    const bodyStorage = await resStorage.json();
    expect(bodyStorage.code).toBe('TRADE_STORAGE_NOT_CONFIGURED');

    const genericAdapterErr = new TradeAdapterError('STORE_ERROR');
    const resGenericAdapter = tradeErrorResponse(genericAdapterErr);
    expect(resGenericAdapter.status).toBe(502);
    const bodyGenericAdapter = await resGenericAdapter.json();
    expect(bodyGenericAdapter.code).toBe('STORE_ERROR');

    const standardErr = new Error('unexpected crash');
    const resStandard = tradeErrorResponse(standardErr);
    expect(resStandard.status).toBe(500);
    const bodyStandard = await resStandard.json();
    expect(bodyStandard.code).toBe('INTERNAL_SERVER_ERROR');
    expect(bodyStandard.error).toBe('요청 처리 중 오류가 발생했습니다.');
  });
});
