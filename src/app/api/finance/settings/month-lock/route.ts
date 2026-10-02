import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { apiError } from '@/lib/apiErrorResponse';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { extractYearMonth } from '@/lib/finance/monthLock';

function isPrivileged(userData: Record<string, unknown> | null | undefined): boolean {
  if (!userData) return false;
  return (
    userData.role === 'master' ||
    userData.role === 'admin' ||
    Boolean(userData.is_master)
  );
}

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json(
        { error: authResult.error || 'Unauthorized' },
        { status: authResult.status || 401 }
      );
    }

    const { uid, userData } = authResult;
    const cc = userData.company_code as string;
    const db = getAdminDb();

    const canView =
      isPrivileged(userData) ||
      (await checkViewPermission(uid, cc, 'canViewFinance', db, userData));
    if (!canView) {
      return NextResponse.json({ error: '재무 조회 권한이 없습니다.' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const rawMonth = searchParams.get('month');
    let month = '';
    try {
      month = extractYearMonth(rawMonth || '');
    } catch {
      return NextResponse.json(
        { error: '유효한 month(YYYY-MM)가 필요합니다.' },
        { status: 400 }
      );
    }

    const snap = await db
      .collection('Companies')
      .doc(cc)
      .collection('AccountingLocks')
      .doc(month)
      .get();

    if (!snap.exists) {
      return NextResponse.json({
        month,
        locked: false,
        locked_at: null,
        locked_by: null,
      });
    }

    const data = (snap.data() || {}) as Record<string, unknown>;
    return NextResponse.json({
      month,
      locked: Boolean(data.locked),
      locked_at: data.locked_at || null,
      locked_by: data.locked_by || null,
      unlocked_at: data.unlocked_at || null,
      unlocked_by: data.unlocked_by || null,
    });
  } catch (error: unknown) {
    return apiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json(
        { error: authResult.error || 'Unauthorized' },
        { status: authResult.status || 401 }
      );
    }

    const { uid, userData } = authResult;
    const cc = userData.company_code as string;

    if (!isPrivileged(userData)) {
      return NextResponse.json(
        { error: '회계 마감 및 해제 권한이 없습니다. (master 또는 admin만 가능)' },
        { status: 403 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const { month: rawMonth, locked } = body;

    let month = '';
    try {
      month = extractYearMonth(typeof rawMonth === 'string' ? rawMonth : '');
    } catch {
      return NextResponse.json(
        { error: '유효한 month(YYYY-MM)가 필요합니다.' },
        { status: 400 }
      );
    }

    if (typeof locked !== 'boolean') {
      return NextResponse.json(
        { error: 'locked (boolean) 필드가 필요합니다.' },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const docRef = db
      .collection('Companies')
      .doc(cc)
      .collection('AccountingLocks')
      .doc(month);

    const existingSnap = await docRef.get();
    const existingData = existingSnap.exists
      ? (existingSnap.data() as Record<string, unknown>)
      : null;

    const nowIso = new Date().toISOString();
    const updateData: Record<string, unknown> = locked
      ? {
          locked: true,
          locked_at: nowIso,
          locked_by: uid,
          updated_at: FieldValue.serverTimestamp(),
        }
      : {
          locked: false,
          unlocked_at: nowIso,
          unlocked_by: uid,
          updated_at: FieldValue.serverTimestamp(),
        };

    await docRef.set(updateData, { merge: true });

    try {
      await logWORMEvent({
        company_code: cc,
        operator_uid: uid,
        actionType: 'UPDATE',
        targetModule: 'AccountingLocks',
        targetId: month,
        reason: locked ? '회계 월 마감 잠금' : '회계 월 마감 잠금 해제',
        before_state: existingData ? { locked: Boolean(existingData.locked) } : { locked: false },
        after_state: { locked },
      });
    } catch (auditErr: unknown) {
      console.error('[month-lock WORM audit error]', auditErr);
    }

    return NextResponse.json({
      success: true,
      month,
      locked,
      locked_at: updateData.locked_at || null,
      unlocked_at: updateData.unlocked_at || null,
    });
  } catch (error: unknown) {
    return apiError(error);
  }
}
