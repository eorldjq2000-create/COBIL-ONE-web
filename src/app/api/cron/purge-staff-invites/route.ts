import { NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { isAuthorizedCron } from '@/lib/cronAuth';
import { getAdminDb } from '@/lib/firebase-admin';
import { shouldPurgeInvite } from '@/lib/hr/staffInvites/inviteRetention';

const MAX_PER_COMPANY = 500;

export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const db = getAdminDb();
    const companiesSnap = await db.collection('Companies').get();
    const now = new Date();
    let purged = 0;

    for (const company of companiesSnap.docs) {
      const invitesSnap = await db
        .collection('Companies')
        .doc(company.id)
        .collection('StaffInvites')
        .where('status', '==', 'PENDING')
        .get();

      const targets = invitesSnap.docs
        .filter((d) => shouldPurgeInvite(d.data(), now))
        .slice(0, MAX_PER_COMPANY);
      if (targets.length === 0) continue;

      const batch = db.batch();
      targets.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      purged += targets.length;
    }

    // 삭제한 문서 내용은 로그에 남기지 않고 건수만 응답한다.
    return NextResponse.json({ companies: companiesSnap.size, purged });
  } catch (error) {
    return apiError(error);
  }
}
