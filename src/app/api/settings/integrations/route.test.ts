import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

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

describe('GET /api/settings/integrations', () => {
  let docGetMock: any;

  beforeEach(() => {
    vi.clearAllMocks();
    docGetMock = vi.fn();
    mocks.getAdminDb.mockReturnValue({
      doc: vi.fn((path: string) => ({
        get: () => docGetMock(path),
      })),
    });
  });

  const createRequest = () =>
    new NextRequest('http://localhost:3000/api/settings/integrations', { method: 'GET' });

  it('직원(staff) 요청 시 403 반환 및 Firestore 읽기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-staff',
      userData: { company_code: 'COMP_1', role: 'staff' },
    });

    const res = await GET(createRequest());
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toBe('Forbidden');
    expect(docGetMock).not.toHaveBeenCalled();
    expect(mocks.isCodefCardEnabledFor).not.toHaveBeenCalled();
    expect(mocks.getConnectionDoc).not.toHaveBeenCalled();
  });

  it('관리자(admin) 요청 시 200 성공 및 응답 JSON에 비밀키/암호문 미포함', async () => {
    const SECRET_TRACKING_KEY = 'secret-tracking-key-123';
    const SECRET_DHL_KEY = 'secret-dhl-key-456';
    const SECRET_CONNECTED_ID = 'enc_cid_secret_777';

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-admin',
      userData: { company_code: 'COMP_1', role: 'admin' },
    });

    docGetMock.mockImplementation((path: string) => {
      if (path === 'system_config/global_apis') {
        return Promise.resolve({
          exists: true,
          data: () => ({ tracking_enabled: true, tracking_api_key: SECRET_TRACKING_KEY }),
        });
      }
      if (path === 'Companies/COMP_1/Settings/APIs') {
        return Promise.resolve({
          exists: true,
          data: () => ({
            carrier_apis: {
              dhl: { api_key: SECRET_DHL_KEY },
              fedex: { api_key: '' },
            },
          }),
        });
      }
      if (path === 'Companies/COMP_1/Settings/VatApiConfig') {
        return Promise.resolve({
          exists: true,
          data: () => ({ provider: 'POPBILL', apiKey: 'secret-popbill-key' }),
        });
      }
      return Promise.resolve({ exists: false, data: () => null });
    });

    mocks.isCodefCardEnabledFor.mockResolvedValue(true);
    mocks.getConnectionDoc.mockResolvedValue({ connected_id_enc: SECRET_CONNECTED_ID });

    const res = await GET(createRequest());
    expect(res.status).toBe(200);

    const jsonText = await res.text();
    expect(jsonText).not.toContain(SECRET_TRACKING_KEY);
    expect(jsonText).not.toContain(SECRET_DHL_KEY);
    expect(jsonText).not.toContain(SECRET_CONNECTED_ID);
    expect(jsonText).not.toContain('secret-popbill-key');

    const data = JSON.parse(jsonText);
    expect(data.rows).toHaveLength(12);

    const parcelRow = data.rows.find((r: any) => r.id === 'parcel');
    expect(parcelRow.state).toBe('CONNECTED');

    const dhlRow = data.rows.find((r: any) => r.id === 'dhl');
    expect(dhlRow.state).toBe('CONNECTED');

    const fedexRow = data.rows.find((r: any) => r.id === 'fedex');
    expect(fedexRow.state).toBe('NOT_CONNECTED');

    const codefRow = data.rows.find((r: any) => r.id === 'codef_card');
    expect(codefRow.state).toBe('CONNECTED');

    const taxRow = data.rows.find((r: any) => r.id === 'tax_invoice');
    expect(taxRow.state).toBe('MANUAL');
  });

  it('회사 문서가 전혀 없는 경우 200 반환 및 기본 미연결 처리', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-master',
      userData: { company_code: 'COMP_EMPTY', role: 'master' },
    });

    docGetMock.mockResolvedValue({ exists: false, data: () => null });
    mocks.isCodefCardEnabledFor.mockResolvedValue(false);
    mocks.getConnectionDoc.mockResolvedValue(null);

    const res = await GET(createRequest());
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.rows).toHaveLength(12);
  });

  it('EDI 상태: 중계 활성 & SFTP 거래처 수에 따른 CONNECTED / NOT_CONNECTED 반환 (§EDI-1)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'u-admin', userData: { company_code: 'COMP_EDI', role: 'admin' },
    });
    mocks.isCodefCardEnabledFor.mockResolvedValue(false);
    mocks.getConnectionDoc.mockResolvedValue(null);

    docGetMock.mockImplementation((path: string) => {
      if (path === 'system_config/global_apis') {
        return Promise.resolve({ exists: true, data: () => ({ edi_relay_enabled: true }) });
      }
      return Promise.resolve({ exists: false, data: () => null });
    });

    // 1) SFTP 파트너 1건 -> CONNECTED
    mocks.getAdminDb.mockReturnValue({
      doc: vi.fn((path: string) => ({ get: () => docGetMock(path) })),
      collection: vi.fn((col: string) => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            get: async () => ({ docs: [{ data: () => ({ transport: 'SFTP', status: 'LIVE' }) }] }),
          })),
        })),
        where: vi.fn(() => ({ get: async () => ({ docs: [] }) })),
      })),
    });

    const res1 = await GET(createRequest());
    const data1 = await res1.json();
    const ediRow1 = data1.rows.find((r: any) => r.id === 'edi');
    expect(ediRow1).toEqual({ id: 'edi', state: 'CONNECTED', detail: '중계 서버 자동 전송' });

    // 2) SFTP 파트너 0건 -> NOT_CONNECTED
    mocks.getAdminDb.mockReturnValue({
      doc: vi.fn((path: string) => ({ get: () => docGetMock(path) })),
      collection: vi.fn((col: string) => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            get: async () => ({ docs: [{ data: () => ({ transport: 'SFTP', status: 'PAUSED' }) }] }),
          })),
        })),
        where: vi.fn(() => ({ get: async () => ({ docs: [] }) })),
      })),
    });

    const res2 = await GET(createRequest());
    const data2 = await res2.json();
    const ediRow2 = data2.rows.find((r: any) => r.id === 'edi');
    expect(ediRow2).toEqual({ id: 'edi', state: 'NOT_CONNECTED', detail: '거래처 등록 필요' });
  });
});
