import { DocFolder, DocUser, FolderAccess } from './docTypes';

export interface FolderAccessResult {
  canRead: boolean;
  canWrite: boolean;
}

export function canAccessFolder(user: DocUser, folder: DocFolder): FolderAccessResult {
  // 1. master · admin -> 전체 접근 (읽기/쓰기)
  if (user.role === 'master' || user.role === 'admin') {
    return { canRead: true, canWrite: true };
  }

  // 2. folder.managers 포함 -> 폴더 관리자 (읽기/쓰기)
  if (Array.isArray(folder.managers) && folder.managers.includes(user.uid)) {
    return { canRead: true, canWrite: true };
  }

  // 3. mode ALL -> 전 직원 열람
  if (folder.access.mode === 'ALL') {
    return { canRead: true, canWrite: false };
  }

  // 4. mode MANAGERS -> permission_level >= 7 이상 열람
  if (folder.access.mode === 'MANAGERS') {
    const level = typeof user.permission_level === 'number' ? user.permission_level : 0;
    return { canRead: level >= 7, canWrite: false };
  }

  // 5. mode LIST -> 지정 부서 또는 지정 사용자 열람
  if (folder.access.mode === 'LIST') {
    if (Array.isArray(folder.access.uids) && folder.access.uids.includes(user.uid)) {
      return { canRead: true, canWrite: false };
    }

    const userDepts = new Set<string>();
    if (user.department) userDepts.add(user.department);
    if (user.department_id) userDepts.add(user.department_id);
    if (Array.isArray(user.departments)) {
      user.departments.forEach((d) => {
        if (d) userDepts.add(d);
      });
    }

    if (
      Array.isArray(folder.access.departments) &&
      folder.access.departments.some((d) => userDepts.has(d))
    ) {
      return { canRead: true, canWrite: false };
    }
  }

  // 6. 그 외 거부
  return { canRead: false, canWrite: false };
}

export function isAccessWiderThanParent(
  childAccess: FolderAccess,
  parentAccess: FolderAccess
): boolean {
  if (parentAccess.mode === 'ALL') {
    return false;
  }

  if (parentAccess.mode === 'MANAGERS') {
    return childAccess.mode === 'ALL';
  }

  if (parentAccess.mode === 'LIST') {
    if (childAccess.mode === 'ALL' || childAccess.mode === 'MANAGERS') {
      return true;
    }
    const parentDepts = new Set(parentAccess.departments || []);
    const childDepts = childAccess.departments || [];
    if (childDepts.some((d) => !parentDepts.has(d))) {
      return true;
    }
    const parentUids = new Set(parentAccess.uids || []);
    const childUids = childAccess.uids || [];
    if (childUids.some((u) => !parentUids.has(u))) {
      return true;
    }
    return false;
  }

  return false;
}
