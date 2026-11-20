import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  getEco: vi.fn(),
  updateEcoStatus: vi.fn(),
  applyEffectiveEcos: vi.fn(),
  backfillBomRevisions: vi.fn(),
  listBomVersions: vi.fn(),
  createBomVersion: vi.fn(),
  listDrawings: vi.fn(),
  registerDrawing: vi.fn(),
  loadEcoImpactData: vi.fn()
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/services/production/ecos/ecoService', () => ({
  getEco: mocks.getEco,
  updateEcoStatus: mocks.updateEcoStatus,
  applyEffectiveEcos: mocks.applyEffectiveEcos
}));
vi.mock('@/services/production/ecos/bomRevisionService', () => ({
  backfillBomRevisions: mocks.backfillBomRevisions,
  listBomVersions: mocks.listBomVersions,
  createBomVersion: mocks.createBomVersion
}));
vi.mock('@/services/production/ecos/drawingService', () => ({
  listDrawings: mocks.listDrawings,
  registerDrawing: mocks.registerDrawing
}));
vi.mock('@/services/production/ecos/ecoImpactLoader', () => ({
  loadEcoImpactData: mocks.loadEcoImpactData
}));

import { POST as approvePost } from './[id]/approve/route';
import { EcoTransitionError } from '@/lib/production/ecos/ecoTransition';
import { POST as backfillPost } from './backfill/route';
import { POST as applyPost } from './apply-effective/route';
import { GET as versionsGet, POST as versionsPost } from './versions/route';
import { GET as drawingsGet, POST as drawingsPost } from './drawings/route';

describe('ECO Sub Endpoints', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.getAdminDb.mockReturnValue({});
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u-1',
      userData: { company_code: 'COMP_A' }
    });
  });

  describe('POST /api/production/ecos/[id]/approve', () => {
    it('submits approval and approves when action is APPROVE', async () => {
      mocks.getEco.mockResolvedValue({ id: 'ECO_1', status: 'REVIEW' });
      const res = await approvePost(
        new NextRequest('http://localhost/api/production/ecos/ECO_1/approve', {
          method: 'POST',
          body: JSON.stringify({ action: 'APPROVE' })
        }),
        { params: Promise.resolve({ id: 'ECO_1' }) }
      );

      expect(res.status).toBe(200);
      expect((await res.json()).status).toBe('APPROVED');
      expect(mocks.updateEcoStatus).toHaveBeenCalledWith(expect.anything(), 'COMP_A', 'ECO_1', 'APPROVED', { actor_uid: 'u-1' });
    });

    it('전이 규칙 위반은 409 로 돌려준다', async () => {
      mocks.getEco.mockResolvedValue({ id: 'ECO_1', status: 'DRAFT' });
      mocks.updateEcoStatus.mockRejectedValueOnce(new EcoTransitionError('ECO_STATE_INVALID', 409));
      const res = await approvePost(
        new NextRequest('http://localhost/api/production/ecos/ECO_1/approve', {
          method: 'POST',
          body: JSON.stringify({ action: 'APPROVE' })
        }),
        { params: Promise.resolve({ id: 'ECO_1' }) }
      );
      expect(res.status).toBe(409);
      expect((await res.json()).error).toBe('현재 상태에서는 이 단계로 바꿀 수 없습니다.');
    });

    it('작성자 본인 승인은 403 으로 돌려준다', async () => {
      mocks.getEco.mockResolvedValue({ id: 'ECO_1', status: 'REVIEW', created_by: 'u-1' });
      mocks.updateEcoStatus.mockRejectedValueOnce(new EcoTransitionError('ECO_SELF_APPROVAL', 403));
      const res = await approvePost(
        new NextRequest('http://localhost/api/production/ecos/ECO_1/approve', {
          method: 'POST',
          body: JSON.stringify({ action: 'APPROVE' })
        }),
        { params: Promise.resolve({ id: 'ECO_1' }) }
      );
      expect(res.status).toBe(403);
    });
  });

  describe('POST /api/production/ecos/backfill', () => {
    it('triggers backfill successfully', async () => {
      mocks.backfillBomRevisions.mockResolvedValue({ total: 5, backfilled: 3, skipped: 2 });
      const res = await backfillPost(new NextRequest('http://localhost/api/production/ecos/backfill', { method: 'POST' }));
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.backfilled).toBe(3);
    });
  });

  describe('POST /api/production/ecos/apply-effective', () => {
    it('applies effective date', async () => {
      mocks.applyEffectiveEcos.mockResolvedValue({ appliedEcoIds: ['ECO_1'], skippedCount: 0 });
      const res = await applyPost(
        new NextRequest('http://localhost/api/production/ecos/apply-effective', {
          method: 'POST',
          body: JSON.stringify({ asOfDate: '2026-11-20' })
        })
      );
      expect(res.status).toBe(200);
      expect((await res.json()).count).toBe(1);
    });
  });

  describe('BOM Versions & Drawings Endpoints', () => {
    it('lists versions and creates a new version', async () => {
      mocks.listBomVersions.mockResolvedValue([{ rev: 'A', status: 'ACTIVE' }]);
      mocks.createBomVersion.mockResolvedValue('B');

      const getRes = await versionsGet(new NextRequest('http://localhost/api/production/ecos/versions?bomId=BOM_1'));
      expect((await getRes.json()).versions).toHaveLength(1);

      const postRes = await versionsPost(
        new NextRequest('http://localhost/api/production/ecos/versions', {
          method: 'POST',
          body: JSON.stringify({
            bomId: 'BOM_1',
            rev: 'B',
            effective_date: '2026-11-20',
            materials: [{ name: '철판', qty: 1 }],
            product_name: '브래킷'
          })
        })
      );
      expect(postRes.status).toBe(200);
    });

    it('lists and registers drawings', async () => {
      mocks.listDrawings.mockResolvedValue([]);
      mocks.registerDrawing.mockResolvedValue('DWG_1');

      const getRes = await drawingsGet(new NextRequest('http://localhost/api/production/ecos/drawings?itemId=ITEM_1'));
      expect((await getRes.json()).drawings).toEqual([]);

      const postRes = await drawingsPost(
        new NextRequest('http://localhost/api/production/ecos/drawings', {
          method: 'POST',
          body: JSON.stringify({
            item_id: 'ITEM_1',
            rev: 'A',
            file: { name: 'bracket.pdf' }
          })
        })
      );
      expect(postRes.status).toBe(200);
    });
  });
});
