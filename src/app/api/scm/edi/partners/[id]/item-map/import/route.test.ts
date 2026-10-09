import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import * as authLib from '@/lib/api-auth';
import * as fbAdmin from '@/lib/firebase-admin';
import * as itemMapImport from '@/services/scm/edi/itemMapImport';
import { EdiServiceError } from '@/services/scm/edi/partnerService';

vi.mock('@/lib/api-auth');
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(), adminApp: {} }));
vi.mock('@/lib/branch/serverScope', () => ({ readBranchSwitch: vi.fn(async () => true) }));
vi.mock('@/lib/branch/branchScope', () => ({ canSeeDoc: vi.fn(() => true) }));
vi.mock('@/lib/inventory/companyItems', () => ({ listCompanyItems: vi.fn(async () => []) }));
vi.mock('@/services/scm/edi/itemMapImport');

describe('POST /api/scm/edi/partners/[id]/item-map/import', () => {
  const adminUser = { uid: 'u1', userData: { company_code: 'COMP_A', role: 'admin' }, status: 200 };
  const viewerUser = { uid: 'u2', userData: { company_code: 'COMP_A', role: 'viewer' }, status: 200 };

  beforeEach(() => {
    vi.clearAllMocks();
    (fbAdmin.getAdminDb as any).mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn((sub: string) => ({
            doc: vi.fn(() => ({
              get: vi.fn(async () => ({ exists: true, data: () => ({ partner_id: 'p1' }) })),
              collection: vi.fn(() => ({
                limit: vi.fn(() => ({
                  get: vi.fn(async () => ({ docs: [] })),
                })),
              })),
            })),
          })),
        })),
      })),
    });
  });

  it('rejects viewer with 403', async () => {
    (authLib.verifyUser as any).mockResolvedValue(viewerUser);
    const req = new NextRequest('http://localhost/api/scm/edi/partners/p1/item-map/import', {
      method: 'POST',
      body: Buffer.from('dummy'),
    });
    const res = await POST(req, { params: { id: 'p1' } });
    expect(res.status).toBe(403);
  });

  it('rejects empty file with 400', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    const req = new NextRequest('http://localhost/api/scm/edi/partners/p1/item-map/import', {
      method: 'POST',
      body: Buffer.alloc(0),
    });
    const res = await POST(req, { params: { id: 'p1' } });
    expect(res.status).toBe(400);
  });

  it('rejects payload > 2MB with 413', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    const bigBuf = Buffer.alloc(2 * 1024 * 1024 + 1);
    const req = new NextRequest('http://localhost/api/scm/edi/partners/p1/item-map/import', {
      method: 'POST',
      body: bigBuf,
    });
    const res = await POST(req, { params: { id: 'p1' } });
    expect(res.status).toBe(413);
  });

  it('returns preview when commit is not true', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (itemMapImport.previewImport as any).mockResolvedValue({
      rows: [{ partner_sku: 'S1', sku_code: 'C1', uom: 'EA', status: 'NEW' }],
      total: 1,
      valid_count: 1,
      error_count: 0,
    });
    const req = new NextRequest('http://localhost/api/scm/edi/partners/p1/item-map/import', {
      method: 'POST',
      body: Buffer.from('mock-excel'),
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'p1' }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.rows.length).toBe(1);
  });

  it('rejects commit without Idempotency-Key with 400', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    const req = new NextRequest('http://localhost/api/scm/edi/partners/p1/item-map/import?commit=true', {
      method: 'POST',
      body: Buffer.from('mock-excel'),
    });
    const res = await POST(req, { params: { id: 'p1' } });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });

  it('commits successfully with Idempotency-Key', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (itemMapImport.commitImport as any).mockResolvedValue({
      status: 200,
      body: { created: 10, updated: 0, errors: 0 },
    });
    const req = new NextRequest('http://localhost/api/scm/edi/partners/p1/item-map/import?commit=true', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'key-123' },
      body: Buffer.from('mock-excel'),
    });
    const res = await POST(req, { params: { id: 'p1' } });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.created).toBe(10);
  });

  it('returns error code when service throws EdiServiceError', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (itemMapImport.commitImport as any).mockRejectedValue(new EdiServiceError(409, 'IDEMPOTENCY_KEY_REUSED'));
    const req = new NextRequest('http://localhost/api/scm/edi/partners/p1/item-map/import?commit=true', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'key-reused' },
      body: Buffer.from('mock-excel'),
    });
    const res = await POST(req, { params: { id: 'p1' } });
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.error).toBe('IDEMPOTENCY_KEY_REUSED');
  });
});
