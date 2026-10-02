import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized', code: 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }

    const userData = auth.userData;
    if (userData.role !== 'master' && userData.role !== 'admin') {
      return NextResponse.json({ error: '초대 취소 권한이 없습니다 (master/admin 전용).', code: 'FORBIDDEN' }, { status: 403 });
    }

    const company_code = userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: '소속 회사 정보가 없습니다.', code: 'INVALID_COMPANY' }, { status: 400 });
    }

    const { id } = await context.params;
    const adminDb = getAdminDb();
    const inviteRef = adminDb.collection('Companies').doc(company_code).collection('StaffInvites').doc(id);
    const companyRef = adminDb.collection('Companies').doc(company_code);

    await adminDb.runTransaction(async (transaction) => {
      const inviteSnap = await transaction.get(inviteRef);
      if (!inviteSnap.exists) {
        throw new Error('INVITE_NOT_FOUND');
      }

      const inviteData = inviteSnap.data();
      if (inviteData?.status === 'ACCEPTED') {
        throw new Error('INVITE_ALREADY_ACCEPTED');
      }

      transaction.delete(inviteRef);

      transaction.update(companyRef, {
        invite_quota_rev: FieldValue.increment(1),
      });
    });

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const msg = (error as { message?: string })?.message;
    if (msg === 'INVITE_NOT_FOUND') {
      return NextResponse.json({ error: '초대 문서를 찾을 수 없습니다.', code: 'NOT_FOUND' }, { status: 404 });
    }
    if (msg === 'INVITE_ALREADY_ACCEPTED') {
      return NextResponse.json({ error: '이미 가입 완료된 초대는 취소할 수 없습니다.', code: 'INVITE_ALREADY_ACCEPTED' }, { status: 409 });
    }
    return NextResponse.json({ error: '초대 취소에 실패했습니다.', code: 'SERVER_ERROR' }, { status: 500 });
  }
}
