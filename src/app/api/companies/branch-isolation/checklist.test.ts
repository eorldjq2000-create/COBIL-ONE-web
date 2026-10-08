import { describe, expect, it } from 'vitest';
import {
  summarizeResidual,
  classifyCompanyWide,
  hqListVersion,
  countOrphans,
} from './checklist';

describe('checklist.ts pure functions', () => {
  describe('summarizeResidual', () => {
    it('excludes 0 difference collections and clamps negative difference to 0', () => {
      const counts = {
        SalesOrders: { total: 10, withUid: 7 }, // diff 3
        PurchaseOrders: { total: 5, withUid: 5 }, // diff 0 -> excluded
        Inventory: { total: 2, withUid: 5 }, // diff -3 -> clamped to 0 -> excluded
        InboundOrders: { total: 8, withUid: 2 }, // diff 6
      };

      const result = summarizeResidual(counts);
      expect(result.total).toBe(9);
      expect(result.byCollection).toEqual({
        SalesOrders: 3,
        InboundOrders: 6,
      });
      expect(result.byCollection).not.toHaveProperty('PurchaseOrders');
      expect(result.byCollection).not.toHaveProperty('Inventory');
    });
  });

  describe('classifyCompanyWide', () => {
    it('classifies 5 distinct reasons, excludes regular branch staff, unapproved staff, and master', () => {
      const users = [
        // 1. HQ reason
        { uid: 'u-hq', name: '본사직원', role: 'staff', rank: '사원', is_approved: true, branch_uid: null },
        // 2. ROLE reason
        { uid: 'u-role', name: '어드민', role: 'admin', rank: '대리', is_approved: true, branch_uid: 'BR-1' },
        // 3. RANK reason
        { uid: 'u-rank', name: '이사님', role: 'staff', rank: '이사', is_approved: true, branch_uid: 'BR-1' },
        // 4. ALL_BRANCHES reason
        {
          uid: 'u-all',
          name: '전지점열람',
          role: 'staff',
          rank: '과장',
          is_approved: true,
          branch_uid: 'BR-1',
          custom_permissions: { canViewAllBranches: true },
        },
        // 5. EXTRA_BRANCHES reason
        {
          uid: 'u-extra',
          name: '추가지점열람',
          role: 'staff',
          rank: '대리',
          is_approved: true,
          branch_uid: 'BR-1',
          allowed_branch_uids: ['BR-2', 'BR-3'],
        },
        // Excluded: regular branch staff with no reasons
        { uid: 'u-regular', name: '지점직원', role: 'staff', rank: '사원', is_approved: true, branch_uid: 'BR-1' },
        // Excluded: unapproved staff
        { uid: 'u-unapproved', name: '미승인자', role: 'staff', rank: '이사', is_approved: false, branch_uid: null },
        // Excluded: master
        { uid: 'u-master', name: '대표', role: 'master', rank: '대표', is_approved: true, branch_uid: null },
      ];

      const classified = classifyCompanyWide(users);
      expect(classified).toHaveLength(5);

      const findUser = (uid: string) => classified.find((c) => c.uid === uid);

      expect(findUser('u-hq')?.reasons).toEqual(['HQ']);
      expect(findUser('u-role')?.reasons).toEqual(['ROLE']);
      expect(findUser('u-rank')?.reasons).toEqual(['RANK']);
      expect(findUser('u-all')?.reasons).toEqual(['ALL_BRANCHES']);
      expect(findUser('u-extra')?.reasons).toEqual(['EXTRA_BRANCHES']);
      expect(findUser('u-regular')).toBeUndefined();
      expect(findUser('u-unapproved')).toBeUndefined();
      expect(findUser('u-master')).toBeUndefined();
    });

    it('orders reasons deterministically when a user has multiple reasons', () => {
      const user = {
        uid: 'u-multi',
        name: '멀티권한자',
        role: 'admin',
        rank: '대표',
        is_approved: true,
        branch_uid: 'HQ',
        custom_permissions: { canViewAllBranches: true },
        allowed_branch_uids: ['BR-99'],
      };
      const [res] = classifyCompanyWide([user]);
      expect(res.reasons).toEqual(['HQ', 'ROLE', 'RANK', 'ALL_BRANCHES', 'EXTRA_BRANCHES']);
    });
  });

  describe('hqListVersion', () => {
    it('is order-independent but changes when reasons change', () => {
      const listA = [
        { uid: 'u-1', reasons: ['HQ', 'ROLE'] },
        { uid: 'u-2', reasons: ['RANK'] },
      ];
      const listB = [
        { uid: 'u-2', reasons: ['RANK'] },
        { uid: 'u-1', reasons: ['HQ', 'ROLE'] },
      ];
      const listC = [
        { uid: 'u-1', reasons: ['HQ'] },
        { uid: 'u-2', reasons: ['RANK'] },
      ];

      const verA = hqListVersion(listA);
      const verB = hqListVersion(listB);
      const verC = hqListVersion(listC);

      expect(verA).toBe(verB);
      expect(verA).toHaveLength(16);
      expect(verA).not.toBe(verC);
    });
  });

  describe('countOrphans', () => {
    it('handles HQ aliases, empty/whitespace branch, and deduplicates HR branch names', () => {
      const users = [
        // HQ aliases without branch_uid -> not an orphan
        { uid: '1', is_approved: true, branch: '본사', branch_uid: null },
        { uid: '2', is_approved: true, branch: 'HQ', branch_uid: '' },
        { uid: '3', is_approved: true, branch: '  hq  ', branch_uid: undefined },
        // Empty / whitespace branch -> not an orphan
        { uid: '4', is_approved: true, branch: '', branch_uid: null },
        { uid: '5', is_approved: true, branch: '   ', branch_uid: null },
        // Normal branch with branch_uid -> not an orphan
        { uid: '6', is_approved: true, branch: '강남점', branch_uid: 'BR-GANGNAM' },
        // Normal branch WITHOUT branch_uid -> orphan!
        { uid: '7', is_approved: true, branch: '판교점', branch_uid: null },
        { uid: '8', is_approved: true, branch: '서초점', branch_uid: '' },
        // Unapproved user without branch_uid -> not counted
        { uid: '9', is_approved: false, branch: '미승인점', branch_uid: null },
      ];

      const hrBranches = ['강남점', ' 강남점 ', '판교점', '폐점1', ' 폐점1 ', '', '   '];
      const activeBranchNames = new Set(['강남점', '판교점']);

      const orphans = countOrphans(users, hrBranches, activeBranchNames);
      expect(orphans.staff).toBe(2); // 판교점, 서초점
      expect(orphans.branchNames).toBe(1); // 폐점1 (중복 '폐점1'과 ' 폐점1 '은 1건으로 처리)
    });
  });
});
