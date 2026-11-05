import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkViewPermission: vi.fn(),
  buildHometaxProvider: vi.fn(),
  fetchAndSaveJobResults: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
}));
vi.mock('@/lib/finance/taxInvoice/hometaxProviderFactory.server', () => ({
  buildHometaxProvider: mocks.buildHometaxProvider,
}));
vi.mock('@/services/finance/vat/hometaxService', () => ({
  fetchAndSaveJobResults: mocks.fetchAndSaveJobResults,
}));

import { GET } from './route';

describe('GET /api/finance/vat/hometax/jobs/[jobId]', () => {
  const jobStore = new Map<string, any>();

  beforeEach(() => {
    vi.clearAllMocks();
    jobStore.clear();

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_admin',
      userData: { company_code: 'COMP-1', role: 'admin' },
    });
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.getAdminDb.mockReturnValue({
      collection: () => ({
        doc: (id: string) => ({
          get: async () => ({
            exists: jobStore.has(id),
            data: () => jobStore.get(id),
          }),
          set: async (data: any) => {
            jobStore.set(id, { ...jobStore.get(id), ...data });
          },
        }),
      }),
      doc: () => ({
        get: async () => ({
          exists: true,
          data: () => ({ biz_no: '220-81-62517' }),
        }),
      }),
    });
  });

  it('returns 404 if job does not exist', async () => {
    const req = new NextRequest('http://localhost:3000/api/finance/vat/hometax/jobs/JOB_UNKNOWN');
    const res = await GET(req, { params: Promise.resolve({ jobId: 'JOB_UNKNOWN' }) });
    expect(res.status).toBe(404);
  });

  it('returns completed job data', async () => {
    jobStore.set('JOB_DONE', {
      jobId: 'JOB_DONE',
      status: 'COMPLETED',
      inserted: 15,
      duplicates: 1,
      total: 16,
    });

    const req = new NextRequest('http://localhost:3000/api/finance/vat/hometax/jobs/JOB_DONE');
    const res = await GET(req, { params: Promise.resolve({ jobId: 'JOB_DONE' }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.job.status).toBe('COMPLETED');
    expect(json.job.inserted).toBe(15);
  });

  it('polls provider and transitions from RUNNING to COMPLETED', async () => {
    jobStore.set('JOB_RUNNING', {
      jobId: 'JOB_RUNNING',
      status: 'RUNNING',
      quarter: '2026Q4',
    });

    mocks.buildHometaxProvider.mockResolvedValue({
      ok: true,
      provider: {
        getJobState: vi.fn().mockResolvedValue({ ok: true, status: 'COMPLETED' }),
      },
    });

    mocks.fetchAndSaveJobResults.mockResolvedValue({
      inserted: 20,
      duplicates: 0,
      total: 20,
    });

    const req = new NextRequest('http://localhost:3000/api/finance/vat/hometax/jobs/JOB_RUNNING');
    const res = await GET(req, { params: Promise.resolve({ jobId: 'JOB_RUNNING' }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.job.status).toBe('COMPLETED');
    expect(json.job.inserted).toBe(20);
  });

  it('returns 400 BIZ_NO_REQUIRED when job is RUNNING and company biz_no is invalid or missing', async () => {
    jobStore.set('JOB_RUNNING_NO_BIZ', {
      jobId: 'JOB_RUNNING_NO_BIZ',
      status: 'RUNNING',
      quarter: '2026Q4',
    });

    const mockGetJobState = vi.fn();
    mocks.buildHometaxProvider.mockResolvedValue({
      ok: true,
      provider: { getJobState: mockGetJobState },
    });

    mocks.getAdminDb.mockReturnValue({
      collection: () => ({
        doc: (id: string) => ({
          get: async () => ({
            exists: jobStore.has(id),
            data: () => jobStore.get(id),
          }),
          set: async (data: any) => {
            jobStore.set(id, { ...jobStore.get(id), ...data });
          },
        }),
      }),
      doc: () => ({
        get: async () => ({
          exists: true,
          data: () => ({ biz_no: '' }),
        }),
      }),
    });

    const req = new NextRequest('http://localhost:3000/api/finance/vat/hometax/jobs/JOB_RUNNING_NO_BIZ');
    const res = await GET(req, { params: Promise.resolve({ jobId: 'JOB_RUNNING_NO_BIZ' }) });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.code).toBe('BIZ_NO_REQUIRED');
    expect(mockGetJobState).not.toHaveBeenCalled();
    expect(mocks.fetchAndSaveJobResults).not.toHaveBeenCalled();
  });
});
