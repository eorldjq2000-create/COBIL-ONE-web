import { NextResponse } from 'next/server';
import type { Firestore } from 'firebase-admin/firestore';
import { checkWritePermission } from '@/utils/permissions';

export interface WarehouseAuthInput {
  uid: string;
  userData?: {
    role?: string;
    company_code?: string;
    [key: string]: unknown;
  } | null;
}

/**
 * 물류 창고 쓰기 권한(W)을 검사한다.
 * master, admin 이거나 canManageWarehouse 쓰기 권한이 있으면 통과(null 반환).
 * 권한이 없으면 403 NextResponse 반환.
 */
export async function requireWarehouseWrite(
  auth: WarehouseAuthInput,
  db: Firestore | FirebaseFirestore.Firestore
): Promise<NextResponse | null> {
  const uid = auth.uid;
  const userData = auth.userData;
  const userRole = userData?.role || 'user';
  const company_code = userData?.company_code || '';

  if (
    userRole !== 'master' &&
    userRole !== 'admin' &&
    !(await checkWritePermission(uid, company_code, 'canManageWarehouse', db as any))
  ) {
    return NextResponse.json(
      { error: '물류 창고 관리 권한(canManageWarehouse)이 없습니다.' },
      { status: 403 }
    );
  }

  return null;
}
