import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, PUT } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
  logAuditEvent: vi.fn(),
}));

const mockFieldValueDelete = { __delete: true };
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { delete: () => mockFieldValueDelete },
}));

const mockCompanyGet = vi.fn();
const mockApisGet = vi.fn();
const mockApisSet = vi.fn();

const mockApisDoc = { get: mockApisGet, set: mockApisSet };
const mockSettingsCol = { doc: vi.fn((id: string) => (id === 'APIs' ? mockApisDoc : { get: vi.fn() })) };
const mockCompanyDoc = {
  get: mockCompanyGet,
  collection: vi.fn((col: string) => (col === 'Settings' ? mockSettingsCol : { doc: vi.fn() })),
};

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((col: string) => (col === 'Companies' ? { doc: vi.fn(() => mockCompanyDoc) } : {})),
  },
}));

describe('SEC-APIS2 api-keys route (/api/admin/companies/[code]/api-keys)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCompanyGet.mockResolvedValue({ exists: true, data: () => ({ company_name: 'Test Corp' }) });
    mockApisGet.mockResolvedValue({
      exists: true,
      data: () => ({
        weather_api: { enabled: true, api_key: 'SECRET_WEATHER_VAL' },
        bank_api: { enabled: true, codef_client_id: '12345678', codef_client_secret: 'SECRET_BANK_VAL' },
      }),
    });
    mockApisSet.mockResolvedValue({});
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'u1', email: 's@cobil.kr', role: 'admin', sessionToken: 't', superAdmin: true });
  });

  const makeReq = (method: string, body?: any, url = 'http://localhost/api/admin/companies/COMP_01/api-keys') =>
    new NextRequest(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });

  it('1. 일반 관리자 403 & 쓰기 0회', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'u2', email: 'a@cobil.kr', role: 'admin', sessionToken: 't', superAdmin: false });
    const gRes = await GET(makeReq('GET'), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(gRes.status).toBe(403);
    const pRes = await PUT(makeReq('PUT', { weather: { enabled: true } }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(pRes.status).toBe(403);
    expect(mockApisSet).not.toHaveBeenCalled();
  });

  it('2. superAdmin GET 응답에 원문 키·시크릿 0회 & 마스킹 정상', async () => {
    const res = await GET(makeReq('GET'), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain('SECRET_WEATHER_VAL');
    expect(text).not.toContain('SECRET_BANK_VAL');
    const json = JSON.parse(text);
    expect(json.weather).toEqual({ enabled: true, has_key: true });
    expect(json.bank).toEqual({ enabled: true, has_client_id: true, has_client_secret: true, client_id_masked: '1234****' });
    expect(json).not.toHaveProperty('tax_invoice_api');
    expect(json).not.toHaveProperty('carrier_apis');
  });

  it('3. PUT 보낸 칸만 쓰기 & 다른 필드 쓰기 0회', async () => {
    const res = await PUT(makeReq('PUT', { weather: { enabled: false } }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(200);
    expect(mockApisSet).toHaveBeenCalledTimes(1);
    const setArg = mockApisSet.mock.calls[0][0];
    expect(setArg).toEqual({ weather_api: { enabled: false } });
    expect(setArg).not.toHaveProperty('bank_api');
    expect(setArg).not.toHaveProperty('tax_invoice_api');
  });

  it('4. clear 동작: FieldValue.delete() 정상 전달', async () => {
    const res = await PUT(makeReq('PUT', { clear: ['weather_api_key', 'codef_client_secret'] }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(200);
    expect(mockApisSet).toHaveBeenCalledWith(
      {
        weather_api: { api_key: mockFieldValueDelete },
        bank_api: { codef_client_secret: mockFieldValueDelete },
      },
      { merge: true }
    );
  });

  it('5. 모르는 키 및 팝빌 칸 입력 시 400 & 쓰기 0회', async () => {
    const r1 = await PUT(makeReq('PUT', { popbill_id: 'x' }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(r1.status).toBe(400);
    const r2 = await PUT(makeReq('PUT', { weather: { popbill_id: 'x' } }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(r2.status).toBe(400);
    const r3 = await PUT(makeReq('PUT', { clear: ['popbill_auth_key'] }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(r3.status).toBe(400);
    expect(mockApisSet).not.toHaveBeenCalled();
  });

  it('6. 회사 없음 404', async () => {
    mockCompanyGet.mockResolvedValueOnce({ exists: false });
    const gRes = await GET(makeReq('GET'), { params: Promise.resolve({ code: 'NO_COMP' }) });
    expect(gRes.status).toBe(404);
    mockCompanyGet.mockResolvedValueOnce({ exists: false });
    const pRes = await PUT(makeReq('PUT', { weather: { enabled: true } }), { params: Promise.resolve({ code: 'NO_COMP' }) });
    expect(pRes.status).toBe(404);
  });

  it('7. 감사 기록에 값 0 (칸 이름만 전달)', async () => {
    const res = await PUT(makeReq('PUT', { weather: { api_key: 'SUPER_SECRET_KEY_123' } }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(200);
    expect(logAuditEvent).toHaveBeenCalledWith('UPDATE_COMPANY_API_KEYS', expect.anything(), {
      targetId: 'COMP_01',
      changed_fields: ['weather_api.api_key'],
    });
    const auditCalls = JSON.stringify(vi.mocked(logAuditEvent).mock.calls);
    expect(auditCalls).not.toContain('SUPER_SECRET_KEY_123');
  });

  it('8. code 형식 검증 400', async () => {
    const res1 = await GET(makeReq('GET'), { params: Promise.resolve({ code: 'INVALID@CODE!' }) });
    expect(res1.status).toBe(400);
    const res2 = await GET(makeReq('GET'), { params: Promise.resolve({ code: 'a'.repeat(65) }) });
    expect(res2.status).toBe(400);
  });
});
