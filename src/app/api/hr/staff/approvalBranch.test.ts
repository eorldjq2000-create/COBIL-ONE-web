import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  readBranchSwitch: vi.fn(),
  resolveBranchRef: vi.fn(),
}));

vi.mock('@/lib/branch/serverScope', () => ({
  readBranchSwitch: mocks.readBranchSwitch,
}));
vi.mock('@/lib/branch/branchMaster', () => ({
  resolveBranchRef: mocks.resolveBranchRef,
}));

import { applyApprovalBranch } from './approvalBranch';

describe('applyApprovalBranch', () => {
  const mockDb = {} as any;
  const cc = 'COMP_A';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('skips Firestore reads if update is not an approval', async () => {
    const safeUpdates: any = { rank: '대리' };
    const res = await applyApprovalBranch(mockDb, cc, { is_approved: false }, safeUpdates, 'B1');
    expect(res).toEqual({ ok: true });
    expect(mocks.readBranchSwitch).not.toHaveBeenCalled();
    expect(mocks.resolveBranchRef).not.toHaveBeenCalled();
    expect(safeUpdates).not.toHaveProperty('branch_uid');
  });

  it('skips Firestore reads if target user is already approved', async () => {
    const safeUpdates: any = { is_approved: true };
    const res = await applyApprovalBranch(mockDb, cc, { is_approved: true }, safeUpdates, 'B1');
    expect(res).toEqual({ ok: true });
    expect(mocks.readBranchSwitch).not.toHaveBeenCalled();
    expect(mocks.resolveBranchRef).not.toHaveBeenCalled();
    expect(safeUpdates).not.toHaveProperty('branch_uid');
  });

  it('ignores approveBranchUid and keeps safeUpdates unchanged when branch isolation is off', async () => {
    mocks.readBranchSwitch.mockResolvedValue(false);
    const safeUpdates: any = { is_approved: true };
    const res = await applyApprovalBranch(mockDb, cc, { is_approved: false }, safeUpdates, 'B1');
    expect(res).toEqual({ ok: true });
    expect(mocks.readBranchSwitch).toHaveBeenCalledWith(mockDb, cc);
    expect(mocks.resolveBranchRef).not.toHaveBeenCalled();
    expect(safeUpdates).not.toHaveProperty('branch_uid');
    expect(safeUpdates).not.toHaveProperty('branch');
  });

  it('assigns branch_uid and branch name when branch isolation is on and branch is valid', async () => {
    mocks.readBranchSwitch.mockResolvedValue(true);
    mocks.resolveBranchRef.mockResolvedValue({ uid: 'B1', name: '강남점' });
    const safeUpdates: any = { is_approved: true };
    const res = await applyApprovalBranch(mockDb, cc, { is_approved: false }, safeUpdates, 'B1');
    expect(res).toEqual({ ok: true });
    expect(safeUpdates.branch_uid).toBe('B1');
    expect(safeUpdates.branch).toBe('강남점');
  });

  it('sets branch_uid to null and branch to "본사" for HQ approval', async () => {
    mocks.readBranchSwitch.mockResolvedValue(true);
    mocks.resolveBranchRef.mockResolvedValue({ uid: null, name: '본사' });
    const safeUpdates: any = { is_approved: true };
    const res = await applyApprovalBranch(mockDb, cc, { is_approved: false }, safeUpdates, 'HQ');
    expect(res).toEqual({ ok: true });
    expect(safeUpdates.branch_uid).toBeNull();
    expect(safeUpdates.branch).toBe('본사');
  });

  it('returns BRANCH_NOT_FOUND and leaves safeUpdates unchanged if branch is not found', async () => {
    mocks.readBranchSwitch.mockResolvedValue(true);
    mocks.resolveBranchRef.mockResolvedValue(null);
    const safeUpdates: any = { is_approved: true };
    const res = await applyApprovalBranch(mockDb, cc, { is_approved: false }, safeUpdates, 'NON_EXISTENT');
    expect(res).toEqual({
      ok: false,
      status: 400,
      code: 'BRANCH_NOT_FOUND',
      error: '존재하지 않는 지점입니다.',
    });
    expect(safeUpdates).not.toHaveProperty('branch_uid');
    expect(safeUpdates).not.toHaveProperty('branch');
  });

  it('succeeds without approveBranchUid if target already has a non-empty branch_uid', async () => {
    mocks.readBranchSwitch.mockResolvedValue(true);
    const safeUpdates: any = { is_approved: true };
    const res = await applyApprovalBranch(mockDb, cc, { is_approved: false, branch_uid: 'B2' }, safeUpdates, undefined);
    expect(res).toEqual({ ok: true });
    expect(mocks.resolveBranchRef).not.toHaveBeenCalled();
    expect(safeUpdates).not.toHaveProperty('branch_uid');
  });

  it('returns BRANCH_REQUIRED when approveBranchUid is omitted and target has no branch_uid', async () => {
    mocks.readBranchSwitch.mockResolvedValue(true);
    const safeUpdates: any = { is_approved: true };
    const res = await applyApprovalBranch(mockDb, cc, { is_approved: false, branch_uid: null }, safeUpdates, undefined);
    expect(res).toEqual({
      ok: false,
      status: 400,
      code: 'BRANCH_REQUIRED',
      error: '승인할 직원의 지점을 지정하세요.',
    });
  });
});
