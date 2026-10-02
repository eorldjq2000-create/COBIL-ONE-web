import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { canManageHrServer } from '@/utils/permissions/serverPermissions';

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized', code: 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }

    const userData = auth.userData;
    if (!canManageHrServer(userData)) {
      return NextResponse.json({ error: 'HR 관리 권한이 없습니다.', code: 'FORBIDDEN' }, { status: 403 });
    }

    const company_code = userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: '소속 회사 정보가 없습니다.', code: 'INVALID_COMPANY' }, { status: 400 });
    }

    const invitesSnap = await getAdminDb()
      .collection('Companies')
      .doc(company_code)
      .collection('StaffInvites')
      .orderBy('created_at', 'desc')
      .get();

    const now = new Date();
    const items = invitesSnap.docs.map((doc) => {
      const data = doc.data();
      let status = data.status || 'PENDING';

      if (status === 'PENDING' && data.expires_at) {
        const expDate = data.expires_at.toDate();
        if (expDate <= now) {
          status = 'EXPIRED';
        }
      }

      return {
        inviteId: doc.id,
        name: data.name || '',
        rank: data.rank || '사원',
        department: data.department || null,
        join_date: data.join_date || null,
        employee_id: data.employee_id || null,
        branch: data.branch || null,
        status,
        expires_at: data.expires_at ? data.expires_at.toDate().toISOString() : null,
        created_at: data.created_at ? data.created_at.toDate().toISOString() : null,
        accepted_at: data.accepted_at ? data.accepted_at.toDate().toISOString() : null,
      };
    });

    return NextResponse.json(
      { items },
      {
        headers: {
          'Cache-Control': 'no-store, private',
        },
      }
    );
  } catch {
    return NextResponse.json({ error: '초대 목록을 불러오지 못했습니다.', code: 'SERVER_ERROR' }, { status: 500 });
  }
}
