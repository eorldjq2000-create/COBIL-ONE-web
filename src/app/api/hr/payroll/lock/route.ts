import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';

function isMasterOrCeo(userData: Record<string, unknown> | null | undefined): boolean {
  if (!userData) return false;
  return userData.role === 'master' || userData.rank === '대표';
}

async function authenticate(request: NextRequest) {
  const authResult = await verifyUser(request);
  if (authResult.error || !authResult.userData) {
    return { uid: '', company_code: '', userData: null };
  }
  const { uid, userData } = authResult;
  return {
    uid,
    company_code: (userData.company_code as string) || '',
    userData,
  };
}

export async function GET(request: NextRequest) {
  try {
    const { uid, company_code } = await authenticate(request);
    if (!uid || !company_code) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const month = searchParams.get('month');
    if (!month || !/^\d{4}-\d{2}$/.test(month)) {
      return NextResponse.json(
        { error: '유효한 month(YYYY-MM)가 필요합니다.' },
        { status: 400 }
      );
    }

    const adminDb = getAdminDb();
    const docSnap = await adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('PayrollLocks')
      .doc(month)
      .get();

    if (!docSnap.exists) {
      return NextResponse.json({ locked: false });
    }

    const data = docSnap.data() || {};
    return NextResponse.json({
      locked: Boolean(data.locked),
      locked_at: data.locked_at,
      locked_by: data.locked_by,
      unlocked_at: data.unlocked_at,
      unlocked_by: data.unlocked_by,
    });
  } catch (error: unknown) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { uid, company_code, userData } = await authenticate(request);
    if (!uid || !company_code) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!isMasterOrCeo(userData)) {
      return NextResponse.json(
        { error: '급여 마감 및 해제 권한이 없습니다. (master 또는 대표만 가능)' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { month, locked } = body;

    if (!month || typeof month !== 'string' || !/^\d{4}-\d{2}$/.test(month)) {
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

    const adminDb = getAdminDb();
    const docRef = adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('PayrollLocks')
      .doc(month);

    const nowIso = new Date().toISOString();
    const updateData = locked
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
    return NextResponse.json({ success: true, locked, month }, { status: 200 });
  } catch (error: unknown) {
    return apiError(error);
  }
}
