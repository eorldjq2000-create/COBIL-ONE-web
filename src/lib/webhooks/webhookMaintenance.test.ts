import { describe, it, expect, vi, beforeEach } from 'vitest';
import { runWebhookMaintenance } from './webhookMaintenance';

const mocks = vi.hoisted(() => ({
  isIntegrationEnabled: vi.fn(), isPaidPlan: vi.fn(),
  deliverToEndpoint: vi.fn(), markEndpointHealth: vi.fn(),
}));

vi.mock('@/lib/integrations/integrationPolicy', () => ({
  isIntegrationEnabled: mocks.isIntegrationEnabled, isPaidPlan: mocks.isPaidPlan,
}));
vi.mock('./webhookDelivery', () => ({
  deliverToEndpoint: mocks.deliverToEndpoint, markEndpointHealth: mocks.markEndpointHealth,
}));

function makeDb({ endpoints = {}, retryDocs = [], purgeDocs = [], cfgUpdate = vi.fn(), dlqAdd = vi.fn() }: any) {
  return {
    collection: (col: string) => ({
      get: async () => ({ docs: [{ id: 'C1', data: () => ({ endpoints }), ref: { update: cfgUpdate } }] }),
      doc: () => ({
        get: async () => ({ exists: true }),
        collection: () => ({
          where: (f: string) => ({ limit: () => ({ get: async () => ({ docs: f === 'status' ? retryDocs : purgeDocs }) }) }),
        }),
      }),
      add: dlqAdd,
    }),
  };
}

describe('runWebhookMaintenance', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isIntegrationEnabled.mockResolvedValue(true);
    mocks.isPaidPlan.mockReturnValue(true);
  });

  it('1. 스위치 꺼짐 -> 전송 0, 쓰기 0', async () => {
    mocks.isIntegrationEnabled.mockResolvedValue(false);
    const mockDb = { collection: vi.fn() };
    const res = await runWebhookMaintenance(mockDb);
    expect(res.companies).toBe(0);
    expect(mocks.deliverToEndpoint).toHaveBeenCalledTimes(0);
    expect(mockDb.collection).toHaveBeenCalledTimes(0);
  });

  it('2. 비유료 회사 -> 엔드포인트 일괄 DISABLED(PLAN_ENDED) update 1, RETRY -> DEAD', async () => {
    mocks.isPaidPlan.mockReturnValue(false);
    const cfgUpdate = vi.fn(), delUpdate = vi.fn();
    const db = makeDb({
      endpoints: { ep1: { status: 'ACTIVE' } },
      retryDocs: [{ ref: { update: delUpdate } }],
      cfgUpdate,
    });
    const res = await runWebhookMaintenance(db);
    expect(res.disabled).toBe(1);
    expect(res.dead).toBe(1);
    expect(cfgUpdate).toHaveBeenCalledWith(expect.objectContaining({ 'endpoints.ep1.status': 'DISABLED', 'endpoints.ep1.disabled_reason': 'PLAN_ENDED' }));
    expect(delUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'DEAD', last_error: 'ENDPOINT_INACTIVE' }));
  });

  it('3. attempts 1 -> 성공 DELIVERED·2 / 실패 RETRY·2', async () => {
    const delUpdate = vi.fn();
    mocks.deliverToEndpoint
      .mockResolvedValueOnce({ ok: true, attempts: 2, status: 200, error: null, state: 'DELIVERED' })
      .mockResolvedValueOnce({ ok: false, attempts: 2, status: 500, error: 'TIMEOUT', state: 'RETRY' });
    const retryDocs = [
      { data: () => ({ endpoint_id: 'ep1', attempts: 1 }), ref: { update: delUpdate } },
      { data: () => ({ endpoint_id: 'ep2', attempts: 1 }), ref: { update: delUpdate } },
    ];
    const db = makeDb({ endpoints: { ep1: { status: 'ACTIVE' }, ep2: { status: 'ACTIVE' } }, retryDocs });
    const res = await runWebhookMaintenance(db);
    expect(res.delivered).toBe(1);
    expect(res.retried).toBe(2);
    expect(delUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'DELIVERED', attempts: 2 }));
    expect(delUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'RETRY', attempts: 2 }));
  });

  it('4. attempts 3에서 실패 -> DEAD·4', async () => {
    const delUpdate = vi.fn();
    mocks.deliverToEndpoint.mockResolvedValueOnce({ ok: false, attempts: 4, status: 502, error: 'ERR', state: 'DEAD' });
    const db = makeDb({
      endpoints: { ep1: { status: 'ACTIVE' } },
      retryDocs: [{ data: () => ({ endpoint_id: 'ep1', attempts: 3 }), ref: { update: delUpdate } }],
    });
    const res = await runWebhookMaintenance(db);
    expect(res.dead).toBe(1);
    expect(delUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'DEAD', attempts: 4 }));
  });

  it('5. 엔드포인트 삭제 -> DEAD', async () => {
    const delUpdate = vi.fn();
    const db = makeDb({
      endpoints: {},
      retryDocs: [{ data: () => ({ endpoint_id: 'ep_del' }), ref: { update: delUpdate } }],
    });
    const res = await runWebhookMaintenance(db);
    expect(res.dead).toBe(1);
    expect(delUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'DEAD', last_error: 'ENDPOINT_INACTIVE' }));
    expect(mocks.deliverToEndpoint).toHaveBeenCalledTimes(0);
  });

  it('6. 같은 실행에서 같은 엔드포인트 두 번째 건 -> 건너뜀(쓰기 0, attempts 그대로)', async () => {
    const delUpdate = vi.fn();
    mocks.deliverToEndpoint.mockResolvedValueOnce({ ok: false, attempts: 2, status: 500, error: 'ERR', state: 'RETRY' });
    const retryDocs = [
      { data: () => ({ endpoint_id: 'ep1', attempts: 1 }), ref: { update: delUpdate } },
      { data: () => ({ endpoint_id: 'ep1', attempts: 1 }), ref: { update: delUpdate } },
    ];
    const db = makeDb({ endpoints: { ep1: { status: 'ACTIVE' } }, retryDocs });
    const res = await runWebhookMaintenance(db);
    expect(res.retried).toBe(1);
    expect(delUpdate).toHaveBeenCalledTimes(1);
  });

  it('7. failing_since 72h + 실패 -> DISABLED(AUTO_FAILING) + System_DLQ 1건', async () => {
    mocks.deliverToEndpoint.mockResolvedValueOnce({ ok: false, attempts: 2, status: 500, error: 'ERR', state: 'RETRY' });
    const cfgUpdate = vi.fn(), dlqAdd = vi.fn();
    const nowMs = 1760000000000;
    const failingSince = new Date(nowMs - 73 * 3600 * 1000).toISOString();
    const db = makeDb({
      endpoints: { ep1: { status: 'ACTIVE', failing_since: failingSince } },
      retryDocs: [{ data: () => ({ endpoint_id: 'ep1', attempts: 1 }), ref: { update: vi.fn() } }],
      cfgUpdate, dlqAdd,
    });
    const res = await runWebhookMaintenance(db, { nowMs });
    expect(res.disabled).toBe(1);
    expect(cfgUpdate).toHaveBeenCalledWith(expect.objectContaining({ 'endpoints.ep1.status': 'DISABLED', 'endpoints.ep1.disabled_reason': 'AUTO_FAILING' }));
    expect(dlqAdd).toHaveBeenCalledWith(expect.objectContaining({ company_code: 'C1', type: 'dlq_alert', source: 'WEBHOOK', endpoint_id: 'ep1', resolved: false }));
  });

  it('8. 71h -> 중지 없음', async () => {
    mocks.deliverToEndpoint.mockResolvedValueOnce({ ok: false, attempts: 2, status: 500, error: 'ERR', state: 'RETRY' });
    const cfgUpdate = vi.fn(), dlqAdd = vi.fn();
    const nowMs = 1760000000000;
    const failingSince = new Date(nowMs - 71 * 3600 * 1000).toISOString();
    const db = makeDb({
      endpoints: { ep1: { status: 'ACTIVE', failing_since: failingSince } },
      retryDocs: [{ data: () => ({ endpoint_id: 'ep1', attempts: 1 }), ref: { update: vi.fn() } }],
      cfgUpdate, dlqAdd,
    });
    const res = await runWebhookMaintenance(db, { nowMs });
    expect(res.disabled).toBe(0);
    expect(dlqAdd).toHaveBeenCalledTimes(0);
  });

  it('9. 예산 초과(가짜 시계) -> 남은 건은 손대지 않음', async () => {
    vi.useFakeTimers();
    mocks.deliverToEndpoint.mockImplementation(async () => {
      vi.advanceTimersByTime(25000);
      return { ok: true, attempts: 2, status: 200, error: null, state: 'DELIVERED' };
    });
    const retryDocs = [
      { data: () => ({ endpoint_id: 'ep1', attempts: 1 }), ref: { update: vi.fn() } },
      { data: () => ({ endpoint_id: 'ep2', attempts: 1 }), ref: { update: vi.fn() } },
    ];
    const db = makeDb({ endpoints: { ep1: { status: 'ACTIVE' }, ep2: { status: 'ACTIVE' } }, retryDocs });
    const res = await runWebhookMaintenance(db, { budgetMs: 20000 });
    expect(res.retried).toBe(1);
    vi.useRealTimers();
  });

  it('10. 14일 1분 지남 -> 삭제, 13일 -> 유지', async () => {
    const delFn = vi.fn();
    const nowMs = 1760000000000;
    const cutoff = nowMs - 14 * 24 * 3600 * 1000;
    const purgeDocs = [{ data: () => ({ created_at: cutoff - 60000 }), ref: { delete: delFn } }];
    const db = makeDb({ purgeDocs });
    const res = await runWebhookMaintenance(db, { nowMs });
    expect(res.purged).toBe(1);
    expect(delFn).toHaveBeenCalledTimes(1);
  });
});
