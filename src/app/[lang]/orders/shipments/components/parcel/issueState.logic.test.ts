import { describe, expect, it, vi } from 'vitest';
import {
  viewerFlags, unresolvedKinds, issueRowActions, issueStateLabel, envBadge,
  summarizeIssueResponse, keyAfterResponse, pageOfIssues, type IssueItem, type ViewerFlags,
} from './issueState.logic';

vi.mock('@/utils/permissions/clientPermissions', () => ({
  hasPermission: (user: any, perm: string) => {
    if (user?.role === 'master' || user?.role === 'admin') return true;
    if (user?.role === 'viewer') return false;
    return Boolean(user?.permissions?.[perm]);
  },
}));

vi.mock('@/components/settings/parcel/carrierContract.logic', () => ({
  canManageContractsUi: (user: any) => user?.role === 'master' || user?.role === 'admin',
}));

describe('issueState.logic', () => {
  const dummyItem = (state: any, overrides?: Partial<IssueItem>): IssueItem => ({
    issue_id: 'ISSUE_1', state, carrier_code: 'CJ', tracking_number: null, issue_env: 'live',
    parcel: {}, recipient: {}, error_code: null, created_at: 1000, manual_required: false, ...overrides,
  });

  describe('viewerFlags', () => {
    it('handles master, admin, warehouse worker, and viewer', () => {
      expect(viewerFlags({ role: 'master' })).toEqual({ isMasterAdmin: true, canWarehouse: true, canManageContract: true });
      expect(viewerFlags({ role: 'admin' })).toEqual({ isMasterAdmin: true, canWarehouse: true, canManageContract: true });
      expect(viewerFlags({ role: 'manager', permissions: { canManageWarehouse: true } })).toEqual({ isMasterAdmin: false, canWarehouse: true, canManageContract: false });
      expect(viewerFlags({ role: 'user', permissions: {} })).toEqual({ isMasterAdmin: false, canWarehouse: false, canManageContract: false });
      expect(viewerFlags({ role: 'viewer', permissions: { canManageWarehouse: true } })).toEqual({ isMasterAdmin: false, canWarehouse: false, canManageContract: false });
    });
  });

  describe('unresolvedKinds', () => {
    it('returns empty array for empty issues or only ISSUED/FAILED/CANCELED/ORPHAN_ACKED', () => {
      expect(unresolvedKinds([])).toEqual([]);
      expect(unresolvedKinds([dummyItem('ISSUED'), dummyItem('FAILED'), dummyItem('CANCELED'), dummyItem('ORPHAN_ACKED')])).toEqual([]);
    });

    it('returns single checking for PENDING and UNKNOWN combined', () => {
      expect(unresolvedKinds([dummyItem('PENDING')])).toEqual(['CHECKING']);
      expect(unresolvedKinds([dummyItem('UNKNOWN')])).toEqual(['CHECKING']);
      expect(unresolvedKinds([dummyItem('PENDING'), dummyItem('UNKNOWN')])).toEqual(['CHECKING']);
    });

    it('returns CANCEL_CHECKING for CANCEL_PENDING', () => {
      expect(unresolvedKinds([dummyItem('CANCEL_PENDING')])).toEqual(['CANCEL_CHECKING']);
    });

    it('returns ORPHAN for ORPHAN', () => {
      expect(unresolvedKinds([dummyItem('ORPHAN')])).toEqual(['ORPHAN']);
    });

    it('preserves strict order ORPHAN, CANCEL_CHECKING, CHECKING when mixed', () => {
      const mixed = [dummyItem('PENDING'), dummyItem('ORPHAN'), dummyItem('CANCEL_PENDING'), dummyItem('UNKNOWN')];
      expect(unresolvedKinds(mixed)).toEqual(['ORPHAN', 'CANCEL_CHECKING', 'CHECKING']);
    });
  });

  describe('issueRowActions', () => {
    const fMaster: ViewerFlags = { isMasterAdmin: true, canWarehouse: true, canManageContract: true };
    const fWarehouse: ViewerFlags = { isMasterAdmin: false, canWarehouse: true, canManageContract: false };
    const fNoPerm: ViewerFlags = { isMasterAdmin: false, canWarehouse: false, canManageContract: false };
    const fViewer: ViewerFlags = { isMasterAdmin: false, canWarehouse: false, canManageContract: false };

    it('returns empty array when canWarehouse is false for any state', () => {
      const states: any[] = ['PENDING', 'ISSUED', 'FAILED', 'UNKNOWN', 'CANCEL_PENDING', 'CANCELED', 'ORPHAN', 'ORPHAN_ACKED'];
      for (const s of states) {
        expect(issueRowActions(dummyItem(s), fNoPerm)).toEqual([]);
        expect(issueRowActions(dummyItem(s), fViewer)).toEqual([]);
      }
    });

    it('evaluates PENDING, ISSUED, CANCEL_PENDING, FAILED, CANCELED, ORPHAN_ACKED', () => {
      expect(issueRowActions(dummyItem('PENDING'), fWarehouse)).toEqual(['resolve']);
      expect(issueRowActions(dummyItem('ISSUED'), fWarehouse)).toEqual(['cancel', 'refresh', 'label']);
      expect(issueRowActions(dummyItem('CANCEL_PENDING'), fWarehouse)).toEqual(['resolve']);
      expect(issueRowActions(dummyItem('FAILED'), fWarehouse)).toEqual([]);
      expect(issueRowActions(dummyItem('CANCELED'), fWarehouse)).toEqual([]);
      expect(issueRowActions(dummyItem('ORPHAN_ACKED'), fWarehouse)).toEqual([]);
    });

    it('handles UNKNOWN with manual_required and isMasterAdmin', () => {
      expect(issueRowActions(dummyItem('UNKNOWN', { manual_required: false }), fWarehouse)).toEqual(['resolve']);
      expect(issueRowActions(dummyItem('UNKNOWN', { manual_required: true }), fWarehouse)).toEqual(['resolve']);
      expect(issueRowActions(dummyItem('UNKNOWN', { manual_required: false }), fMaster)).toEqual(['resolve']);
      expect(issueRowActions(dummyItem('UNKNOWN', { manual_required: true }), fMaster)).toEqual(['resolve', 'markFailed']);
    });

    it('handles ORPHAN only for master/admin', () => {
      expect(issueRowActions(dummyItem('ORPHAN'), fWarehouse)).toEqual([]);
      expect(issueRowActions(dummyItem('ORPHAN'), fMaster)).toEqual(['ackOrphan']);
    });
  });

  describe('issueStateLabel and envBadge', () => {
    const t = (k: string) => k;
    it('returns labels correctly', () => {
      expect(issueStateLabel(dummyItem('PENDING'), t)).toBe('발행 중');
      expect(issueStateLabel(dummyItem('ISSUED'), t)).toBe('발행됨');
      expect(issueStateLabel(dummyItem('FAILED'), t)).toBe('발행 실패');
      expect(issueStateLabel(dummyItem('UNKNOWN'), t)).toBe('결과 확인 중');
      expect(issueStateLabel(dummyItem('CANCEL_PENDING'), t)).toBe('취소 확인 중');
      expect(issueStateLabel(dummyItem('CANCELED'), t)).toBe('취소됨');
      expect(issueStateLabel(dummyItem('ORPHAN'), t)).toBe('업체 송장 정리 필요');
      expect(issueStateLabel(dummyItem('ORPHAN_ACKED'), t)).toBe('확인 종결');
    });

    it('returns envBadge', () => {
      expect(envBadge('live', t)).toBeNull();
      expect(envBadge('test', t)).toBe('시험');
      expect(envBadge('mock', t)).toBe('시험');
      expect(envBadge(null, t)).toBe('시험');
    });
  });

  describe('summarizeIssueResponse', () => {
    it('summarizes 200 with 2 boxes', () => {
      const res = summarizeIssueResponse(200, {
        results: [
          { issue_id: 'abc_1', state: 'ISSUED', tracking_number: '123' },
          { issue_id: 'abc_2', state: 'FAILED', error_code: 'VENDOR_REJECTED' },
        ],
      });
      expect(res.kind).toBe('DONE');
      expect(res.results).toEqual([
        { n: 1, issue_id: 'abc_1', state: 'ISSUED', tracking_number: '123', error_code: null },
        { n: 2, issue_id: 'abc_2', state: 'FAILED', tracking_number: null, error_code: 'VENDOR_REJECTED' },
      ]);
      expect(res.code).toBeNull();
    });

    it('handles 200 with missing results as ERROR', () => {
      expect(summarizeIssueResponse(200, {}).kind).toBe('ERROR');
    });

    it('handles 202 as IN_PROGRESS', () => {
      const res = summarizeIssueResponse(202, {});
      expect(res.kind).toBe('IN_PROGRESS');
      expect(res.results).toEqual([]);
      expect(res.code).toBeNull();
    });

    it('handles 402, 500, and null body as ERROR', () => {
      expect(summarizeIssueResponse(402, { code: 'INSUFFICIENT_COINS' })).toEqual({ kind: 'ERROR', results: [], code: 'INSUFFICIENT_COINS' });
      expect(summarizeIssueResponse(500, { code: 'SERVER_ERROR' })).toEqual({ kind: 'ERROR', results: [], code: 'SERVER_ERROR' });
      expect(summarizeIssueResponse(500, null)).toEqual({ kind: 'ERROR', results: [], code: null });
    });
  });

  describe('keyAfterResponse', () => {
    it('handles KEEP for null, 202, and 5xx', () => {
      expect(keyAfterResponse(null)).toBe('KEEP');
      expect(keyAfterResponse(202)).toBe('KEEP');
      expect(keyAfterResponse(500)).toBe('KEEP');
      expect(keyAfterResponse(503)).toBe('KEEP');
    });

    it('handles ROTATE for 200 and 4xx', () => {
      expect(keyAfterResponse(200)).toBe('ROTATE');
      expect(keyAfterResponse(400)).toBe('ROTATE');
      expect(keyAfterResponse(402)).toBe('ROTATE');
      expect(keyAfterResponse(409)).toBe('ROTATE');
      expect(keyAfterResponse(429)).toBe('ROTATE');
    });
  });

  describe('pageOfIssues', () => {
    it('sorts unresolved -> issued -> failed -> finalized (stable sort)', () => {
      const iCanceled = dummyItem('CANCELED', { issue_id: '1' });
      const iPending = dummyItem('PENDING', { issue_id: '2' });
      const iIssued = dummyItem('ISSUED', { issue_id: '3' });
      const iFailed = dummyItem('FAILED', { issue_id: '4' });
      const iOrphan = dummyItem('ORPHAN', { issue_id: '5' });

      const sorted = pageOfIssues([iCanceled, iPending, iIssued, iFailed, iOrphan]);
      expect(sorted.map((x) => x.issue_id)).toEqual(['2', '5', '3', '4', '1']);
    });
  });
});
