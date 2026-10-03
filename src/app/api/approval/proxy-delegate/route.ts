export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { toKstDateString } from '@/lib/kst';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidYyyyMmDd(val: unknown): val is string {
  if (typeof val !== 'string' || !DATE_REGEX.test(val)) return false;
  const [y, m, d] = val.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function validateDates(start: unknown, end: unknown): string | null {
  if (!isValidYyyyMmDd(start) || !isValidYyyyMmDd(end)) {
    return '날짜 형식이 올바르지 않습니다. (YYYY-MM-DD)';
  }
  if (start > end) return '시작일은 종료일보다 앞서야 합니다.';
  const diffDays = Math.round(
    (new Date(`${end}T00:00:00Z`).getTime() - new Date(`${start}T00:00:00Z`).getTime()) / 86400000
  );
  if (diffDays > 90) return '위임 기간은 최대 90일까지만 설정할 수 있습니다.';
  if (end < toKstDateString()) return '종료일은 오늘 이후여야 합니다.';
  return null;
}

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { company_code, uid } = auth.userData;
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });

    const snap = await getAdminDb()
      .collection('Companies').doc(company_code).collection('ProxyDelegations')
      .where('delegator_uid', '==', uid).where('status', '==', 'ACTIVE').get();
    return NextResponse.json({ delegations: snap.docs.map((d) => ({ id: d.id, ...d.data() })) });
  } catch (err: unknown) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { company_code, uid, user_name } = auth.userData;
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });

    const body = await req.json();
    const { proxy_uid, start_date, end_date, reason = '출장/휴가로 인한 결재 권한 대결 위임' } = body || {};
    if (!proxy_uid || !start_date || !end_date) {
      return apiError(new Error('대리 결재자 ID 및 위임 시작/종료 일자는 필수입니다.'), undefined, 400);
    }
    if (typeof proxy_uid !== 'string' || typeof start_date !== 'string' || typeof end_date !== 'string') {
      return apiError(new Error('날짜 형식이 올바르지 않습니다. (YYYY-MM-DD)'), undefined, 400);
    }
    if (proxy_uid === uid) return apiError(new Error('자신을 대리 결재자로 지정할 수 없습니다.'), undefined, 400);

    const dateErr = validateDates(start_date, end_date);
    if (dateErr) return apiError(new Error(dateErr), undefined, 400);

    const db = getAdminDb();
    const proxyUserDocRef = db.collection('Users').doc(proxy_uid);
    const proxyDoc = await proxyUserDocRef.get();
    if (!proxyDoc.exists) return apiError(new Error('유효하지 않은 대리 결재자입니다.'), undefined, 400);
    const pData = proxyDoc.data() || {};
    if (pData.company_code !== company_code || pData.is_approved !== true) {
      return apiError(new Error('동일 회사 소속의 승인된 사용자만 대리 결재자로 지정할 수 있습니다.'), undefined, 400);
    }
    const isWithdrawn =
      pData.status === 'WITHDRAWN' ||
      pData.status === 'SUSPENDED' ||
      pData.status === 'DELETED' ||
      pData.is_withdrawn === true ||
      pData.is_blocked === true ||
      pData.isActive === false;
    if (isWithdrawn) return apiError(new Error('탈퇴 또는 정지된 사용자는 대리 결재자로 지정할 수 없습니다.'), undefined, 400);
    const proxy_name = pData.user_name || '대리결재자';

    const lockRef = db.collection('Companies').doc(company_code).collection('ProxyDelegationLocks').doc(uid);
    const delegationsCol = db.collection('Companies').doc(company_code).collection('ProxyDelegations');
    const overlapQuery = delegationsCol
      .where('delegator_uid', '==', uid)
      .where('status', '==', 'ACTIVE');
    const newDocRef = delegationsCol.doc();
    const nowIso = new Date().toISOString();

    const delegationData = {
      delegator_uid: uid,
      delegator_name: user_name || '원결재자',
      proxy_uid,
      proxy_name,
      start_date,
      end_date,
      reason,
      status: 'ACTIVE',
      created_at: nowIso,
      updated_at: nowIso,
    };

    await db.runTransaction(async (t) => {
      await t.get(lockRef);
      const existingSnap = await t.get(overlapQuery);
      for (const doc of existingSnap.docs) {
        const d = doc.data() || {};
        if (
          typeof d.start_date === 'string' &&
          typeof d.end_date === 'string' &&
          start_date <= d.end_date &&
          d.start_date <= end_date
        ) {
          const err = new Error('이미 해당 기간에 활성화된 결재 위임 내역이 존재합니다.') as Error & { status?: number };
          err.status = 409;
          throw err;
        }
      }
      t.set(newDocRef, delegationData);
      t.set(lockRef, { updated_at: nowIso });
    });

    return NextResponse.json({ success: true, id: newDocRef.id, delegation: { id: newDocRef.id, ...delegationData } }, { status: 201 });
  } catch (err: unknown) {
    const status =
      err && typeof err === 'object' && 'status' in err && typeof (err as { status?: number }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    return apiError(err, undefined, status);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if ('error' in auth) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { company_code, uid } = auth.userData;
    if (!company_code) return NextResponse.json({ error: 'Company code missing' }, { status: 401 });

    const { id, status } = await req.json();
    if (!id || status !== 'REVOKED') {
      return apiError(new Error('위임 ID 및 변경할 상태(REVOKED)를 올바르게 입력해주세요.'), undefined, 400);
    }

    const docRef = getAdminDb().collection('Companies').doc(company_code).collection('ProxyDelegations').doc(id);
    const snap = await docRef.get();
    if (!snap.exists) return apiError(new Error('위임 내역을 찾을 수 없습니다.'), undefined, 404);
    if (snap.data()?.delegator_uid !== uid) {
      return apiError(new Error('본인의 위임 내역만 취소할 수 있습니다.'), undefined, 403);
    }

    await docRef.update({ status: 'REVOKED', updated_at: new Date().toISOString() });
    return NextResponse.json({ success: true, id, status: 'REVOKED' });
  } catch (err: unknown) {
    return apiError(err);
  }
}
