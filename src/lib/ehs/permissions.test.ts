import { describe, it, expect } from 'vitest';
import { ehsDenied, isExecutiveApprover } from './permissions';
import type { AppUserData } from '@/lib/api-auth';

describe('EHS Permissions', () => {
  it('allows master and admin always', async () => {
    const masterUser = { uid: 'u1', company_code: 'COMP-1', role: 'master' } as AppUserData;
    const adminUser = { uid: 'u2', company_code: 'COMP-1', role: 'admin' } as AppUserData;

    expect(await ehsDenied('u1', masterUser, 'view')).toBeNull();
    expect(await ehsDenied('u1', masterUser, 'write')).toBeNull();
    expect(await ehsDenied('u2', adminUser, 'view')).toBeNull();
    expect(await ehsDenied('u2', adminUser, 'write')).toBeNull();
  });

  it('denies user when custom_permissions explicitly forbids', async () => {
    const deniedUser = {
      uid: 'u3',
      company_code: 'COMP-1',
      role: 'staff',
      custom_permissions: { canViewEhs: false, canWriteEhs: false },
    } as unknown as AppUserData;

    const viewRes = await ehsDenied('u3', deniedUser, 'view');
    expect(viewRes).not.toBeNull();
    expect(viewRes?.status).toBe(403);

    const writeRes = await ehsDenied('u3', deniedUser, 'write');
    expect(writeRes).not.toBeNull();
    expect(writeRes?.status).toBe(403);
  });

  it('checks executive approver status correctly', () => {
    expect(isExecutiveApprover({ role: 'master' } as AppUserData)).toBe(true);
    expect(isExecutiveApprover({ role: 'admin' } as AppUserData)).toBe(true);
    expect(isExecutiveApprover({ rank: '대표이사' } as AppUserData)).toBe(true);
    expect(isExecutiveApprover({ rank: '이사' } as AppUserData)).toBe(true);
    expect(isExecutiveApprover({ position_name: '안전보건경영책임자' } as AppUserData)).toBe(true);

    expect(isExecutiveApprover({ role: 'staff', rank: '사원', position_name: '담당자' } as AppUserData)).toBe(false);
  });
});
