import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  canEdiSettings,
  canEdiConfirm,
  canEdiShip,
  canEdiView,
} from './ediPermissions';
import * as serverPermissions from '@/utils/permissions/serverPermissions';

vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
}));

describe('ediPermissions server permissions integration', () => {
  const mockDb = {} as any;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('allows W when department grants canWriteSales (no user doc flags)', async () => {
    (serverPermissions.checkWritePermission as any).mockImplementation(
      async (_uid: string, _cc: string, moduleKey: string) => moduleKey === 'canWriteSales'
    );
    (serverPermissions.checkViewPermission as any).mockResolvedValue(false);

    const actor = {
      uid: 'user_dept_granted',
      company_code: 'COMP_A',
      userData: {
        role: 'staff',
        is_approved: true,
      },
    };

    expect(await canEdiConfirm(actor, mockDb)).toBe(true);
    expect(await canEdiShip(actor, mockDb)).toBe(true);
    expect(await canEdiView(actor, mockDb)).toBe(true);
  });

  it('rejects when top-level canWriteSales is true but server permission is false', async () => {
    (serverPermissions.checkWritePermission as any).mockResolvedValue(false);
    (serverPermissions.checkViewPermission as any).mockResolvedValue(false);

    const actor = {
      uid: 'user_fake_flag',
      company_code: 'COMP_A',
      userData: {
        role: 'staff',
        is_approved: true,
        canWriteSales: true,
        custom_permissions: { canWriteSales: true },
      },
      canWriteSales: true,
    };

    expect(await canEdiConfirm(actor, mockDb)).toBe(false);
    expect(await canEdiShip(actor, mockDb)).toBe(false);
    expect(await canEdiView(actor, mockDb)).toBe(false);
  });

  it('strictly rejects viewer even if server permissions evaluate to true', async () => {
    (serverPermissions.checkWritePermission as any).mockResolvedValue(true);
    (serverPermissions.checkViewPermission as any).mockResolvedValue(true);

    const viewerActor = {
      uid: 'viewer_user',
      company_code: 'COMP_A',
      userData: {
        role: 'viewer',
        is_approved: true,
      },
    };

    expect(canEdiSettings(viewerActor)).toBe(false);
    expect(await canEdiConfirm(viewerActor, mockDb)).toBe(false);
    expect(await canEdiShip(viewerActor, mockDb)).toBe(false);
    expect(await canEdiView(viewerActor, mockDb)).toBe(false);

    expect(serverPermissions.checkWritePermission).not.toHaveBeenCalled();
    expect(serverPermissions.checkViewPermission).not.toHaveBeenCalled();
  });

  it('returns false when server permission check throws an exception', async () => {
    (serverPermissions.checkWritePermission as any).mockRejectedValue(new Error('Firestore connection timeout'));
    (serverPermissions.checkViewPermission as any).mockRejectedValue(new Error('Firestore connection timeout'));

    const actor = {
      uid: 'user_err',
      company_code: 'COMP_A',
      userData: {
        role: 'staff',
        is_approved: true,
      },
    };

    expect(await canEdiConfirm(actor, mockDb)).toBe(false);
    expect(await canEdiShip(actor, mockDb)).toBe(false);
    expect(await canEdiView(actor, mockDb)).toBe(false);
  });

  it('grants master permissions with 0 calls to server permissions', async () => {
    const masterActor = {
      uid: 'master_user',
      company_code: 'COMP_A',
      userData: {
        role: 'master',
        is_approved: true,
      },
    };

    expect(canEdiSettings(masterActor)).toBe(true);
    expect(await canEdiConfirm(masterActor, mockDb)).toBe(true);
    expect(await canEdiShip(masterActor, mockDb)).toBe(true);
    expect(await canEdiView(masterActor, mockDb)).toBe(true);

    expect(serverPermissions.checkWritePermission).toHaveBeenCalledTimes(0);
    expect(serverPermissions.checkViewPermission).toHaveBeenCalledTimes(0);
  });
});
