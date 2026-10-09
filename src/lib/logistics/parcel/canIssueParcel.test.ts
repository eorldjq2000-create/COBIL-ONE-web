import { describe, expect, it, vi } from 'vitest';
import * as serverPermissions from '@/utils/permissions/serverPermissions';
import { canIssueParcel } from './canIssueParcel';

describe('canIssueParcel', () => {
  const dummyDb = {} as any;

  it('returns true for master without calling server permissions', async () => {
    const spy = vi.spyOn(serverPermissions, 'checkWritePermission');
    const result = await canIssueParcel(
      { uid: 'u1', company_code: 'CC1', userData: { role: 'master' } },
      dummyDb
    );
    expect(result).toBe(true);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('returns true for admin without calling server permissions', async () => {
    const spy = vi.spyOn(serverPermissions, 'checkWritePermission');
    const result = await canIssueParcel(
      { uid: 'u2', company_code: 'CC1', userData: { role: 'admin' } },
      dummyDb
    );
    expect(result).toBe(true);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('returns false for viewer without calling server permissions', async () => {
    const spy = vi.spyOn(serverPermissions, 'checkWritePermission');
    const result = await canIssueParcel(
      { uid: 'u3', company_code: 'CC1', userData: { role: 'viewer' } },
      dummyDb
    );
    expect(result).toBe(false);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('delegates to checkWritePermission for regular users (true case)', async () => {
    const spy = vi
      .spyOn(serverPermissions, 'checkWritePermission')
      .mockResolvedValue(true);

    const result = await canIssueParcel(
      { uid: 'u4', company_code: 'CC1', userData: { role: 'user' } },
      dummyDb
    );
    expect(result).toBe(true);
    expect(spy).toHaveBeenCalledWith('u4', 'CC1', 'canManageWarehouse', dummyDb);
    spy.mockRestore();
  });

  it('delegates to checkWritePermission for regular users (false case)', async () => {
    const spy = vi
      .spyOn(serverPermissions, 'checkWritePermission')
      .mockResolvedValue(false);

    const result = await canIssueParcel(
      { uid: 'u5', company_code: 'CC1', userData: { role: 'user' } },
      dummyDb
    );
    expect(result).toBe(false);
    expect(spy).toHaveBeenCalledWith('u5', 'CC1', 'canManageWarehouse', dummyDb);
    spy.mockRestore();
  });

  it('returns false when checkWritePermission throws an error', async () => {
    const spy = vi
      .spyOn(serverPermissions, 'checkWritePermission')
      .mockRejectedValue(new Error('DB failure'));

    const result = await canIssueParcel(
      { uid: 'u6', company_code: 'CC1', userData: { role: 'user' } },
      dummyDb
    );
    expect(result).toBe(false);
    expect(spy).toHaveBeenCalledWith('u6', 'CC1', 'canManageWarehouse', dummyDb);
    spy.mockRestore();
  });
});
