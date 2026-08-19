export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code, uid } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const adminDb = getAdminDb();
    const snap = await adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('ProxyDelegations')
      .where('delegator_uid', '==', uid)
      .where('status', '==', 'ACTIVE')
      .get();

    const delegations = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    return NextResponse.json({ delegations });
  } catch (error: any) {
    console.error('[Proxy Delegate GET Error]', error);
    return NextResponse.json({ error: error.message || '서버 오류' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { company_code, uid, user_name } = authResult.userData;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code missing' }, { status: 401 });
    }

    const body = await req.json();
    const {
      proxy_uid,
      proxy_name,
      start_date,
      end_date,
      reason = '출장/휴가로 인한 결재 권한 대결 위임',
    } = body;

    if (!proxy_uid || !start_date || !end_date) {
      return NextResponse.json({ error: '대리 결재자 ID 및 위임 시작/종료 일자는 필수입니다.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const delegationRef = adminDb.collection('Companies').doc(company_code).collection('ProxyDelegations').doc();

    const delegationData = {
      delegator_uid: uid,
      delegator_name: user_name || '원결재자',
      proxy_uid,
      proxy_name: proxy_name || '대리결재자',
      start_date,
      end_date,
      reason,
      status: 'ACTIVE', // ACTIVE -> REVOKED -> EXPIRED
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    await delegationRef.set(delegationData);

    return NextResponse.json({
      success: true,
      id: delegationRef.id,
      delegation: { id: delegationRef.id, ...delegationData },
    }, { status: 201 });
  } catch (error: any) {
    console.error('[Proxy Delegate POST Error]', error);
    return NextResponse.json({ error: error.message || '서버 오류' }, { status: 500 });
  }
}
