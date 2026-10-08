import { beforeEach, describe, expect, it, vi, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { resetIntegrationPolicyCache } from '@/lib/integrations/integrationPolicy';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  isCodefCardEnabledFor: vi.fn(),
  getConnectionDoc: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/codef/codefConfig', () => ({ isCodefCardEnabledFor: mocks.isCodefCardEnabledFor }));
vi.mock('@/lib/codef/codefConnectionStore', () => ({ getConnectionDoc: mocks.getConnectionDoc }));

import { GET } from './route';

describe('GET /api/settings/integrations live verification', () => {
  let companyGets = 0;
  let webhookConfigGets = 0;
  let publicApiKeyQueries = 0;
  let writesCount = 0;
  let companyData: any = null;
  let webhookConfigData: any = null;
  let publicApiKeysList: any[] = [];
  let killSwitches: Record<string, boolean> = { public_api: true, customer_webhook: true };
  const origSecret = process.env.WEBHOOK_SECRET_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    resetIntegrationPolicyCache();
    companyGets = 0;
    webhookConfigGets = 0;
    publicApiKeyQueries = 0;
    writesCount = 0;
    companyData = { status: 'ACTIVE', subscription_status: 'ACTIVE' };
    webhookConfigData = { endpoints: { ep1: { status: 'ACTIVE' } } };
    publicApiKeysList = [{ revoked: false }];
    killSwitches = { public_api: true, customer_webhook: true };
    process.env.WEBHOOK_SECRET_KEY = Buffer.alloc(32, 1).toString('hex');

    mocks.isCodefCardEnabledFor.mockResolvedValue(false);
    mocks.getConnectionDoc.mockResolvedValue(null);

    const makeDocResult = (path: string) => {
      if (path === 'System_Config/MasterAPIs') {
        return { exists: true, data: () => ({ kill_switches: killSwitches }) };
      }
      if (path === 'system_config/global_apis') {
        return { exists: true, data: () => ({ tracking_enabled: false }) };
      }
      if (path === 'Companies/COMP_TEST') {
        companyGets++;
        return { exists: companyData !== null, data: () => companyData };
      }
      if (path === 'WebhookConfigs/COMP_TEST') {
        webhookConfigGets++;
        return { exists: webhookConfigData !== null, data: () => webhookConfigData };
      }
      return { exists: false, data: () => null };
    };

    const docMock = (path: string) => ({
      get: async () => makeDocResult(path),
      set: async () => { writesCount++; },
      update: async () => { writesCount++; },
      delete: async () => { writesCount++; },
    });

    mocks.getAdminDb.mockReturnValue({
      doc: vi.fn((path: string) => docMock(path)),
      collection: vi.fn((col: string) => ({
        doc: (id: string) => docMock(`${col}/${id}`),
        where: (field: string, op: string, val: string) => ({
          get: async () => {
            if (col === 'PublicApiKeys' && field === 'company_code' && op === '==' && val === 'COMP_TEST') {
              publicApiKeyQueries++;
              return {
                docs: publicApiKeysList.map((d, idx) => ({
                  id: `k_${idx}`,
                  data: () => d,
                })),
              };
            }
            return { docs: [] };
          },
        }),
        add: async () => { writesCount++; return { id: 'new_id' }; },
      })),
    });
  });

  afterEach(() => {
    if (origSecret !== undefined) {
      process.env.WEBHOOK_SECRET_KEY = origSecret;
    } else {
      delete process.env.WEBHOOK_SECRET_KEY;
    }
  });

  const createRequest = () =>
    new NextRequest('http://localhost:3000/api/settings/integrations', { method: 'GET' });

  it('비관리자(staff) 요청 시 403 반환 및 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-staff',
      userData: { company_code: 'COMP_TEST', role: 'staff' },
    });

    const res = await GET(createRequest());
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toBe('Forbidden');
    expect(writesCount).toBe(0);
  });

  it('관리자 요청 시 회사 1·설정 1·키 쿼리 1번 읽고 쓰기 0회 및 실제 상태 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-admin',
      userData: { company_code: 'COMP_TEST', role: 'admin' },
    });

    const res = await GET(createRequest());
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(companyGets).toBe(1);
    expect(webhookConfigGets).toBe(1);
    expect(publicApiKeyQueries).toBe(1);
    expect(writesCount).toBe(0);

    const publicApiRow = data.rows.find((r: any) => r.id === 'public_api');
    expect(publicApiRow).toEqual({
      id: 'public_api',
      state: 'CONNECTED',
      detail: 'API 키 사용 중',
    });

    const webhookRow = data.rows.find((r: any) => r.id === 'webhook');
    expect(webhookRow).toEqual({
      id: 'webhook',
      state: 'CONNECTED',
      detail: '엔드포인트 연결됨',
    });
  });

  it('웹훅 실패 및 API 키 만료 상태 반영 및 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-master',
      userData: { company_code: 'COMP_TEST', role: 'master' },
    });

    webhookConfigData = {
      endpoints: {
        ep1: { status: 'ACTIVE', failing_since: '2026-10-01T00:00:00.000Z' },
      },
    };
    publicApiKeysList = [
      { revoked: false, expires_at: Date.now() - 1000 },
    ];

    const res = await GET(createRequest());
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(companyGets).toBe(1);
    expect(webhookConfigGets).toBe(1);
    expect(publicApiKeyQueries).toBe(1);
    expect(writesCount).toBe(0);

    const publicApiRow = data.rows.find((r: any) => r.id === 'public_api');
    expect(publicApiRow).toEqual({
      id: 'public_api',
      state: 'NOT_CONNECTED',
      detail: 'API 키 발급 필요',
    });

    const webhookRow = data.rows.find((r: any) => r.id === 'webhook');
    expect(webhookRow).toEqual({
      id: 'webhook',
      state: 'NOT_CONNECTED',
      detail: '전송 실패 — 확인 필요',
    });
  });
});
