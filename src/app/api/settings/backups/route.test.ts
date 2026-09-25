import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const {
  mockVerifyUser, mockDocSet, mockDocUpdate, mockExportCompanyData, mockDbInstance, mockBackupsRef,
} = vi.hoisted(() => {
  const mockDocSet = vi.fn().mockResolvedValue(undefined);
  const mockDocUpdate = vi.fn().mockResolvedValue(undefined);
  const mockVerifyUser = vi.fn();
  const mockExportCompanyData = vi.fn();
  const mockBackupDoc = { set: mockDocSet, update: mockDocUpdate, get: vi.fn() };
  const mockBackupsRef: any = { doc: vi.fn().mockReturnValue(mockBackupDoc), where: vi.fn(), orderBy: vi.fn() };
  const mockCompanyDoc = { collection: vi.fn().mockImplementation((name: string) => name === 'Backups' ? mockBackupsRef : { doc: vi.fn() }) };
  const mockDbInstance = { collection: vi.fn().mockImplementation((name: string) => name === 'Companies' ? { doc: vi.fn().mockReturnValue(mockCompanyDoc) } : { doc: vi.fn() }) };
  return { mockVerifyUser, mockDocSet, mockDocUpdate, mockExportCompanyData, mockDbInstance, mockBackupsRef };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mockVerifyUser }));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => mockDbInstance,
  adminDb: mockDbInstance,
  getAdminApp: vi.fn(),
  getBackupBucket: vi.fn().mockReturnValue({
    file: vi.fn().mockReturnValue({
      getSignedUrl: vi.fn().mockResolvedValue(['https://storage.googleapis.com/test-bucket/backups/signed-download-url']),
    }),
  }),
}));
vi.mock('@/lib/backup/exportCompanyData', () => ({ exportCompanyData: mockExportCompanyData }));

import { POST } from './route';

describe('settings/backups route tests', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('returns 401 and performs 0 writes when unauthenticated', async () => {
    mockVerifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const req = new NextRequest('http://localhost:3000/api/settings/backups', { method: 'POST' });
    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mockDocSet).not.toHaveBeenCalled();
    expect(mockDocUpdate).not.toHaveBeenCalled();
  });

  it('returns 403 and performs 0 writes when user is employee (not master/admin)', async () => {
    mockVerifyUser.mockResolvedValue({
      uid: 'user_emp',
      userData: { company_code: 'COMP_A', role: 'employee', user_name: '일반사원' },
      status: 200,
    });
    const req = new NextRequest('http://localhost:3000/api/settings/backups', {
      method: 'POST',
      headers: { Authorization: 'Bearer token' },
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mockDocSet).not.toHaveBeenCalled();
    expect(mockDocUpdate).not.toHaveBeenCalled();
  });

  it('returns 429 and performs 0 writes when daily limit of 3 is reached', async () => {
    mockVerifyUser.mockResolvedValue({
      uid: 'admin_1',
      userData: { company_code: 'COMP_A', role: 'admin', user_name: '관리자' },
      status: 200,
    });
    mockBackupsRef.where.mockReturnValue({
      get: vi.fn().mockResolvedValue({ docs: [{ id: 'bk_1' }, { id: 'bk_2' }, { id: 'bk_3' }] }),
    });
    const req = new NextRequest('http://localhost:3000/api/settings/backups', {
      method: 'POST',
      headers: { Authorization: 'Bearer token' },
    });
    const res = await POST(req);
    expect(res.status).toBe(429);
    const data = await res.json();
    expect(data.error).toBe('DAILY_BACKUP_LIMIT_EXCEEDED');
    expect(mockDocSet).not.toHaveBeenCalled();
    expect(mockDocUpdate).not.toHaveBeenCalled();
  });

  it('returns 200, records SUCCESS and returns signed URL on normal backup', async () => {
    mockVerifyUser.mockResolvedValue({
      uid: 'master_1',
      userData: { company_code: 'COMP_A', role: 'master', user_name: '마스터' },
      status: 200,
    });
    mockBackupsRef.where.mockReturnValue({ get: vi.fn().mockResolvedValue({ docs: [] }) });
    mockExportCompanyData.mockResolvedValue({
      countsByCollection: { Companies: 1, SalesOrders: 20 },
      totalCount: 21,
      totalBytes: 4096,
      filePath: 'backups/COMP_A/bk_123.ndjson',
    });
    const req = new NextRequest('http://localhost:3000/api/settings/backups', {
      method: 'POST',
      headers: { Authorization: 'Bearer token' },
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.backup.status).toBe('SUCCESS');
    expect(data.backup.total_count).toBe(21);
    expect(data.download_url).toContain('https://storage.googleapis.com');
    expect(mockDocSet).toHaveBeenCalledWith(expect.objectContaining({ status: 'PROCESSING', requested_by: 'master_1' }));
    expect(mockDocUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'SUCCESS', total_count: 21, total_bytes: 4096 }));
  });

  it('records FAILED and returns 500 without stack trace when export throws', async () => {
    mockVerifyUser.mockResolvedValue({
      uid: 'admin_1',
      userData: { company_code: 'COMP_A', role: 'admin', user_name: '관리자' },
      status: 200,
    });
    mockBackupsRef.where.mockReturnValue({ get: vi.fn().mockResolvedValue({ docs: [] }) });
    mockExportCompanyData.mockRejectedValue(new Error('Storage connection timeout'));

    const req = new NextRequest('http://localhost:3000/api/settings/backups', {
      method: 'POST',
      headers: { Authorization: 'Bearer token' },
    });
    const res = await POST(req);
    expect(res.status).toBe(500);
    const data = await res.json();
    expect(data.error).toBe('Storage connection timeout');
    expect(data.stack).toBeUndefined();
    expect(mockDocUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'FAILED', error_summary: 'Storage connection timeout' }));
  });

  it('records FAILED with 문서 수 상한 초과 and returns 500 when document limit is exceeded', async () => {
    mockVerifyUser.mockResolvedValue({
      uid: 'admin_1',
      userData: { company_code: 'COMP_A', role: 'admin', user_name: '관리자' },
      status: 200,
    });
    mockBackupsRef.where.mockReturnValue({ get: vi.fn().mockResolvedValue({ docs: [] }) });
    mockExportCompanyData.mockRejectedValue(new Error('문서 수 상한 초과'));

    const req = new NextRequest('http://localhost:3000/api/settings/backups', {
      method: 'POST',
      headers: { Authorization: 'Bearer token' },
    });
    const res = await POST(req);
    expect(res.status).toBe(500);
    const data = await res.json();
    expect(data.error).toBe('문서 수 상한 초과');
    expect(data.stack).toBeUndefined();
    expect(mockDocUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'FAILED', error_summary: '문서 수 상한 초과' }));
  });
});

