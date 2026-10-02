import { NextRequest, NextResponse } from 'next/server';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { generateInviteCode, formatInviteCode, hashInviteCode } from '@/lib/hr/staffInvites/inviteCode';
import { getPlanLimits } from '@/lib/planLimits';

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
      return NextResponse.json({ error: '초대 재발급 권한이 없습니다 (master/admin 전용).', code: 'FORBIDDEN' }, { status: 403 });
    }

    const company_code = userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: '소속 회사 정보가 없습니다.', code: 'INVALID_COMPANY' }, { status: 400 });
    }

    const { id } = await context.params;
    const adminDb = getAdminDb();
    const inviteRef = adminDb.collection('Companies').doc(company_code).collection('StaffInvites').doc(id);
    const companyRef = adminDb.collection('Companies').doc(company_code);

    const now = new Date();
    const newExpiresDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const newExpiresTimestamp = Timestamp.fromDate(newExpiresDate);

    const rawNewCode = generateInviteCode();
    const formattedCode = formatInviteCode(rawNewCode);
    const newHash = hashInviteCode(company_code, rawNewCode);

    await adminDb.runTransaction(async (transaction) => {
      const inviteSnap = await transaction.get(inviteRef);
      if (!inviteSnap.exists) {
        throw new Error('INVITE_NOT_FOUND');
      }

      const inviteData = inviteSnap.data();
      const currentStatus = inviteData?.status;

      if (currentStatus === 'ACCEPTED' || currentStatus === 'CANCELED') {
        throw new Error('INVITE_NOT_REISSUABLE');
      }

      const isExpired = currentStatus === 'EXPIRED' ||
        (inviteData?.expires_at && inviteData.expires_at.toDate() <= now);

      const companySnap = await transaction.get(companyRef);
      if (!companySnap.exists) {
        throw new Error('INVALID_COMPANY');
      }

      const companyData = companySnap.data();

      if (isExpired) {
        let currentStaffCount = companyData?.currentStaffCount || 0;
        if (currentStaffCount === 0) {
          const usersSnap = await transaction.get(
            adminDb.collection('Users').where('company_code', '==', company_code)
          );
          currentStaffCount = usersSnap.size || 0;
        }

        const pendingSnap = await transaction.get(
          adminDb.collection('Companies').doc(company_code).collection('StaffInvites').where('status', '==', 'PENDING')
        );

        const pendingCount = (pendingSnap.docs || []).filter((d) => {
          if (d.id === id) return false;
          const exp = d.data()?.expires_at;
          return exp && exp.toDate() > now;
        }).length;

        const maxStaff = getPlanLimits(companyData).maxStaff;
        if (currentStaffCount + pendingCount + 1 > maxStaff) {
          throw new Error('SEAT_LIMIT');
        }
      }

      transaction.update(inviteRef, {
        code_hash: newHash,
        status: 'PENDING',
        expires_at: newExpiresTimestamp,
        reissued_at: FieldValue.serverTimestamp(),
        reissued_by: auth.uid,
      });

      transaction.update(companyRef, {
        invite_quota_rev: FieldValue.increment(1),
      });
    });

    const link = `/ko/register-staff#invite=${formattedCode}`;

    return NextResponse.json(
      {
        inviteId: id,
        code: formattedCode,
        link,
        expires_at: newExpiresDate.toISOString(),
      },
      {
        headers: {
          'Cache-Control': 'no-store, private',
        },
      }
    );
  } catch (error: unknown) {
    const msg = (error as { message?: string })?.message;
    if (msg === 'INVITE_NOT_FOUND') {
      return NextResponse.json({ error: '초대 문서를 찾을 수 없습니다.', code: 'NOT_FOUND' }, { status: 404 });
    }
    if (msg === 'INVITE_NOT_REISSUABLE') {
      return NextResponse.json({ error: '재발급할 수 없는 상태입니다.', code: 'INVITE_NOT_REISSUABLE' }, { status: 409 });
    }
    if (msg === 'SEAT_LIMIT') {
      return NextResponse.json({ error: '정원이 부족하여 재발급할 수 없습니다.', code: 'SEAT_LIMIT' }, { status: 400 });
    }
    return NextResponse.json({ error: '초대 코드 재발급에 실패했습니다.', code: 'SERVER_ERROR' }, { status: 500 });
  }
}
