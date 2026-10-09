import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as sendRoute } from './send/route';
import { GET as portalExportRoute } from './portal-export/route';
import { POST as portalDoneRoute } from './portal-done/route';
import * as authLib from '@/lib/api-auth';
import * as fbAdmin from '@/lib/firebase-admin';
import * as permMod from '@/services/scm/edi/ediPermissions';
import * as sendMod from '@/services/scm/edi/outboundSend';
import * as portalMod from '@/services/scm/edi/outboundPortal';
import { EdiServiceError } from '@/services/scm/edi/partnerService';
import { isServerDownload } from '@/lib/audit/accessLogScope';

vi.mock('@/lib/api-auth');
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(), adminApp: {} }));
vi.mock('@/services/scm/edi/ediPermissions');
vi.mock('@/services/scm/edi/outboundSend');
vi.mock('@/services/scm/edi/outboundPortal');

describe('EDI Outbound Routes ([id]/send, portal-export, portal-done)', () => {
  const adminUser = { uid: 'u1', userData: { company_code: 'COMP_A', role: 'admin' }, status: 200 };
  const viewerUser = { uid: 'u2', userData: { company_code: 'COMP_A', role: 'viewer' }, status: 200 };

  beforeEach(() => {
    vi.clearAllMocks();
    (fbAdmin.getAdminDb as any).mockReturnValue({});
    (permMod.canEdiShip as any).mockResolvedValue(true);
  });

  describe('POST /documents/[id]/send', () => {
    it('returns 401 when unauthorized', async () => {
      (authLib.verifyUser as any).mockResolvedValue({ status: 401, error: 'UNAUTHORIZED' });
      const req = new NextRequest('http://localhost/api/scm/edi/documents/d1/send', { method: 'POST' });
      const res = await sendRoute(req, { params: { id: 'd1' } });
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: 'UNAUTHORIZED', code: 'UNAUTHORIZED' });
    });

    it('rejects viewer with 403', async () => {
      (authLib.verifyUser as any).mockResolvedValue(viewerUser);
      (permMod.canEdiShip as any).mockResolvedValue(false);
      const req = new NextRequest('http://localhost/api/scm/edi/documents/d1/send', { method: 'POST' });
      const res = await sendRoute(req, { params: { id: 'd1' } });
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: 'EDI_FORBIDDEN', code: 'EDI_FORBIDDEN' });
    });

    it('returns 200 on successful send', async () => {
      (authLib.verifyUser as any).mockResolvedValue(adminUser);
      (sendMod.sendAsn as any).mockResolvedValue({ status: 'SENT', attempts: 1 });
      const req = new NextRequest('http://localhost/api/scm/edi/documents/d1/send', { method: 'POST' });
      const res = await sendRoute(req, { params: { id: 'd1' } });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ status: 'SENT', attempts: 1 });
    });

    it('returns 200 even when transmission FAILED (F11-4)', async () => {
      (authLib.verifyUser as any).mockResolvedValue(adminUser);
      (sendMod.sendAsn as any).mockResolvedValue({ status: 'FAILED', attempts: 1, error_code: 'NAME_CONFLICT' });
      const req = new NextRequest('http://localhost/api/scm/edi/documents/d1/send', { method: 'POST' });
      const res = await sendRoute(req, { params: { id: 'd1' } });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ status: 'FAILED', attempts: 1, error_code: 'NAME_CONFLICT' });
    });

    it('returns 409 when sendAsn throws EdiServiceError', async () => {
      (authLib.verifyUser as any).mockResolvedValue(adminUser);
      (sendMod.sendAsn as any).mockRejectedValue(new EdiServiceError(409, 'SEND_IN_PROGRESS'));
      const req = new NextRequest('http://localhost/api/scm/edi/documents/d1/send', { method: 'POST' });
      const res = await sendRoute(req, { params: { id: 'd1' } });
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: 'SEND_IN_PROGRESS', code: 'SEND_IN_PROGRESS' });
    });
  });

  describe('GET /documents/[id]/portal-export', () => {
    it('returns 400 when format is missing or invalid', async () => {
      (authLib.verifyUser as any).mockResolvedValue(adminUser);
      const req = new NextRequest('http://localhost/api/scm/edi/documents/d1/portal-export?format=json');
      const res = await portalExportRoute(req, { params: { id: 'd1' } });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'INVALID_FORMAT', code: 'INVALID_FORMAT' });
    });

    it('returns 200 with attachment and no-store headers for csv', async () => {
      (authLib.verifyUser as any).mockResolvedValue(adminUser);
      (portalMod.exportPortal as any).mockResolvedValue({
        buffer: Buffer.from('\uFEFFPO,SKU\r\nSO-1,P1'),
        contentType: 'text/csv; charset=utf-8',
        filename: 'PORTAL_856_d1.csv',
      });
      const req = new NextRequest('http://localhost/api/scm/edi/documents/d1/portal-export?format=csv');
      const res = await portalExportRoute(req, { params: { id: 'd1' } });
      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toBe('text/csv; charset=utf-8');
      expect(res.headers.get('Content-Disposition')).toContain('PORTAL_856_d1.csv');
      expect(res.headers.get('Cache-Control')).toBe('no-store');
    });

    it('returns 200 for xlsx', async () => {
      (authLib.verifyUser as any).mockResolvedValue(adminUser);
      (portalMod.exportPortal as any).mockResolvedValue({
        buffer: Buffer.from([0x50, 0x4b, 0x03, 0x04]),
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        filename: 'PORTAL_856_d1.xlsx',
      });
      const req = new NextRequest('http://localhost/api/scm/edi/documents/d1/portal-export?format=xlsx');
      const res = await portalExportRoute(req, { params: { id: 'd1' } });
      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      expect(res.headers.get('Content-Disposition')).toContain('PORTAL_856_d1.xlsx');
      expect(res.headers.get('Cache-Control')).toBe('no-store');
    });
  });

  describe('POST /documents/[id]/portal-done', () => {
    it('rejects viewer with 403', async () => {
      (authLib.verifyUser as any).mockResolvedValue(viewerUser);
      (permMod.canEdiShip as any).mockResolvedValue(false);
      const req = new NextRequest('http://localhost/api/scm/edi/documents/d1/portal-done', { method: 'POST' });
      const res = await portalDoneRoute(req, { params: { id: 'd1' } });
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: 'EDI_FORBIDDEN', code: 'EDI_FORBIDDEN' });
    });

    it('returns 200 on portal-done success', async () => {
      (authLib.verifyUser as any).mockResolvedValue(adminUser);
      (portalMod.markPortalDone as any).mockResolvedValue({ status: 'SENT', sent_via: 'PORTAL_MANUAL' });
      const req = new NextRequest('http://localhost/api/scm/edi/documents/d1/portal-done', { method: 'POST' });
      const res = await portalDoneRoute(req, { params: { id: 'd1' } });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ status: 'SENT', sent_via: 'PORTAL_MANUAL' });
    });
  });

  describe('§8-12 accessLogScope download classification', () => {
    it('isServerDownload is true for portal-export GET', () => {
      expect(isServerDownload('GET', '/api/scm/edi/documents/OUT856_x/portal-export')).toBe(true);
      expect(isServerDownload('POST', '/api/scm/edi/documents/OUT856_x/portal-export')).toBe(false);
    });
  });
});
