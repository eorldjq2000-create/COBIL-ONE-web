import { describe, expect, it } from 'vitest';
import { canAccessFolder, isAccessWiderThanParent } from './docAccess';
import { DocFolder, DocUser } from './docTypes';

describe('docAccess — canAccessFolder', () => {
  const baseFolder: DocFolder = {
    id: 'f-1',
    name: '규정',
    parent_id: null,
    depth: 1,
    access: { mode: 'ALL', departments: [], uids: [] },
    managers: ['mgr-1'],
  };

  it('규칙 1: master/admin은 모든 폴더에 읽기/쓰기 권한을 갖는다', () => {
    const masterUser: DocUser = { uid: 'u-1', role: 'master' };
    const adminUser: DocUser = { uid: 'u-2', role: 'admin' };
    const secretFolder: DocFolder = {
      ...baseFolder,
      access: { mode: 'LIST', departments: ['secret_dept'], uids: ['secret_uid'] },
      managers: ['other_mgr'],
    };

    expect(canAccessFolder(masterUser, secretFolder)).toEqual({ canRead: true, canWrite: true });
    expect(canAccessFolder(adminUser, secretFolder)).toEqual({ canRead: true, canWrite: true });
  });

  it('규칙 2: folder.managers에 포함된 사용자는 폴더 관리자(읽기/쓰기)이다', () => {
    const user: DocUser = { uid: 'mgr-1', role: 'member' };
    const res = canAccessFolder(user, baseFolder);
    expect(res).toEqual({ canRead: true, canWrite: true });
  });

  it('규칙 3: mode ALL은 전 직원이 열람(읽기 전용) 가능하다', () => {
    const user: DocUser = { uid: 'u-common', role: 'member', permission_level: 1 };
    const res = canAccessFolder(user, baseFolder);
    expect(res).toEqual({ canRead: true, canWrite: false });
  });

  it('규칙 4: mode MANAGERS는 permission_level 7 이상만 열람 가능하다', () => {
    const mgrFolder: DocFolder = {
      ...baseFolder,
      access: { mode: 'MANAGERS', departments: [], uids: [] },
      managers: [],
    };
    const leadUser: DocUser = { uid: 'u-lead', permission_level: 7 };
    const staffUser: DocUser = { uid: 'u-staff', permission_level: 6 };

    expect(canAccessFolder(leadUser, mgrFolder)).toEqual({ canRead: true, canWrite: false });
    expect(canAccessFolder(staffUser, mgrFolder)).toEqual({ canRead: false, canWrite: false });
  });

  it('규칙 5: mode LIST는 지정 부서 또는 지정 uid에 포함되어야 열람 가능하다', () => {
    const listFolder: DocFolder = {
      ...baseFolder,
      access: {
        mode: 'LIST',
        departments: ['dev_team', 'hr_team'],
        uids: ['u-special'],
      },
      managers: [],
    };

    const devUser: DocUser = { uid: 'u-dev', department: 'dev_team' };
    const hrUser: DocUser = { uid: 'u-hr', department_id: 'hr_team' };
    const multiDeptUser: DocUser = { uid: 'u-multi', departments: ['sales', 'hr_team'] };
    const specialUser: DocUser = { uid: 'u-special', department: 'marketing' };
    const otherUser: DocUser = { uid: 'u-other', department: 'marketing' };

    expect(canAccessFolder(devUser, listFolder)).toEqual({ canRead: true, canWrite: false });
    expect(canAccessFolder(hrUser, listFolder)).toEqual({ canRead: true, canWrite: false });
    expect(canAccessFolder(multiDeptUser, listFolder)).toEqual({ canRead: true, canWrite: false });
    expect(canAccessFolder(specialUser, listFolder)).toEqual({ canRead: true, canWrite: false });
    expect(canAccessFolder(otherUser, listFolder)).toEqual({ canRead: false, canWrite: false });
  });

  it('규칙 6: 조건에 맞지 않으면 읽기/쓰기 모두 거부된다', () => {
    const listFolder: DocFolder = {
      ...baseFolder,
      access: { mode: 'LIST', departments: ['dev'], uids: ['u-only'] },
      managers: [],
    };
    const deniedUser: DocUser = { uid: 'u-denied', department: 'sales', permission_level: 3 };
    expect(canAccessFolder(deniedUser, listFolder)).toEqual({ canRead: false, canWrite: false });
  });
});

describe('docAccess — isAccessWiderThanParent', () => {
  it('부모가 ALL이면 자식은 ALL, MANAGERS, LIST 모두 허용된다 (더 넓지 않음)', () => {
    const parent = { mode: 'ALL' as const };
    expect(isAccessWiderThanParent({ mode: 'ALL' }, parent)).toBe(false);
    expect(isAccessWiderThanParent({ mode: 'MANAGERS' }, parent)).toBe(false);
    expect(isAccessWiderThanParent({ mode: 'LIST', departments: ['a'] }, parent)).toBe(false);
  });

  it('부모가 MANAGERS일 때 자식이 ALL이면 거부된다 (더 넓음)', () => {
    const parent = { mode: 'MANAGERS' as const };
    expect(isAccessWiderThanParent({ mode: 'ALL' }, parent)).toBe(true);
    expect(isAccessWiderThanParent({ mode: 'MANAGERS' }, parent)).toBe(false);
    expect(isAccessWiderThanParent({ mode: 'LIST', departments: ['a'] }, parent)).toBe(false);
  });

  it('부모가 LIST일 때 자식이 ALL 또는 MANAGERS이면 거부된다', () => {
    const parent = { mode: 'LIST' as const, departments: ['dev'], uids: ['u1'] };
    expect(isAccessWiderThanParent({ mode: 'ALL' }, parent)).toBe(true);
    expect(isAccessWiderThanParent({ mode: 'MANAGERS' }, parent)).toBe(true);
  });

  it('부모가 LIST일 때 자식이 부모에 없는 부서/UID를 추가하면 거부된다', () => {
    const parent = { mode: 'LIST' as const, departments: ['dev'], uids: ['u1'] };
    expect(
      isAccessWiderThanParent({ mode: 'LIST', departments: ['dev', 'marketing'], uids: ['u1'] }, parent)
    ).toBe(true);
    expect(
      isAccessWiderThanParent({ mode: 'LIST', departments: ['dev'], uids: ['u1', 'u2'] }, parent)
    ).toBe(true);
    expect(
      isAccessWiderThanParent({ mode: 'LIST', departments: ['dev'], uids: ['u1'] }, parent)
    ).toBe(false);
  });
});
