import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as confirmRoute } from './route';
import * as authLib from '@/lib/api-auth';
import * as fbAdmin from '@/lib/firebase-admin';
import * as permMod from '@/services/scm/edi/ediPermissions';
import * as inboundConfirmMod from '@/services/scm/edi/inboundConfirm';
import { EdiServiceError } from '@/services/scm/edi/partnerService';

vi.mock('@/lib/api-auth');
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(), adminApp: {} }));
vi.mock('@/services/scm/edi/ediPermissions');
vi.mock('@/services/scm/edi/inboundConfirm');

describe('POST /api/scm/edi/documents/[id]/confirm', () => {
  const adminUser = { uid: 'u1', userData: { company_code: 'COMP_A', role: 'admin' }, status: 200 };
  const viewerUser = { uid: 'u2', userData: { company_code: 'COMP_A', role: 'viewer' }, status: 200 };

  beforeEach(() => {
    vi.clearAllMocks();
    (fbAdmin.getAdminDb as any).mockReturnValue({});
    (permMod.canEdiConfirm as any).mockResolvedValue(true);
  });

  it('rejects without Idempotency-Key with 400 and {error, code}', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    const req = new NextRequest('http://localhost/api/scm/edi/documents/d1/confirm', { method: 'POST' });
    const res = await confirmRoute(req, { params: { id: 'd1' } });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe('IDEMPOTENCY_KEY_REQUIRED');
    expect(data.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });

  it('rejects invalid Idempotency-Key (with slash) with 400 and {error, code}', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    const req = new NextRequest('http://localhost/api/scm/edi/documents/d1/confirm', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'invalid/slash/key' },
    });
    const res = await confirmRoute(req, { params: { id: 'd1' } });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe('INVALID_IDEMPOTENCY_KEY');
    expect(data.code).toBe('INVALID_IDEMPOTENCY_KEY');
  });

  it('rejects viewer or forbidden user with 403', async () => {
    (authLib.verifyUser as any).mockResolvedValue(viewerUser);
    (permMod.canEdiConfirm as any).mockResolvedValue(false);
    const req = new NextRequest('http://localhost/api/scm/edi/documents/d1/confirm', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'valid-key-1' },
    });
    const res = await confirmRoute(req, { params: { id: 'd1' } });
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.error).toBe('EDI_FORBIDDEN');
    expect(data.code).toBe('EDI_FORBIDDEN');
  });

  it('confirms document successfully with 200 {sales_order_id, order_status}', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (inboundConfirmMod.confirmInbound850 as any).mockResolvedValue({
      sales_order_id: 'SO-12345',
      order_status: 'PENDING',
    });

    const req = new NextRequest('http://localhost/api/scm/edi/documents/d1/confirm', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'valid-key-1' },
    });
    const res = await confirmRoute(req, { params: { id: 'd1' } });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.sales_order_id).toBe('SO-12345');
    expect(data.order_status).toBe('PENDING');
  });

  it('propagates EdiServiceError (409 CONFIRM_IN_PROGRESS) with {error, code}', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    (inboundConfirmMod.confirmInbound850 as any).mockRejectedValue(
      new EdiServiceError(409, 'CONFIRM_IN_PROGRESS')
    );

    const req = new NextRequest('http://localhost/api/scm/edi/documents/d1/confirm', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'valid-key-1' },
    });
    const res = await confirmRoute(req, { params: { id: 'd1' } });
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.error).toBe('CONFIRM_IN_PROGRESS');
    expect(data.code).toBe('CONFIRM_IN_PROGRESS');
  });

  it('propagates business errors with status and {error, code}', async () => {
    (authLib.verifyUser as any).mockResolvedValue(adminUser);
    const businessErr = new Error('Client not found') as any;
    businessErr.code = 'CLIENT_NOT_FOUND';
    businessErr.status = 404;
    (inboundConfirmMod.confirmInbound850 as any).mockRejectedValue(businessErr);

    const req = new NextRequest('http://localhost/api/scm/edi/documents/d1/confirm', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'valid-key-1' },
    });
    const res = await confirmRoute(req, { params: { id: 'd1' } });
    expect(res.status).toBe(404);
    const data = await res.json();
    expect(data.error).toBe('CLIENT_NOT_FOUND');
    expect(data.code).toBe('CLIENT_NOT_FOUND');
  });
});
