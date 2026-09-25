import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse } from 'next/server';
import { getAdminApp, getAdminDb } from '@/lib/firebase-admin';
import { getAuth } from 'firebase-admin/auth';
import { verifyTokenWithMfa } from '@/lib/api-auth';
import { RankWeight } from '@/constants/rankWeight';

export async function POST(req: Request) {
  try {
    const authResult = await verifyTokenWithMfa(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    const callerRole = authResult.userData?.role;
    if (callerRole !== 'master' && callerRole !== 'admin') {
      return NextResponse.json({ error: 'Forbidden. Master/Admin only.' }, { status: 403 });
    }

    const callerCompanyCode = authResult.userData?.company_code;
    if (!callerCompanyCode) {
      return NextResponse.json({ error: 'Forbidden. Caller company_code missing.' }, { status: 403 });
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }

    const { targetUid, branch, rankWeight } = body;
    if (!targetUid || typeof targetUid !== 'string') {
      return NextResponse.json({ error: 'Missing targetUid or rankWeight' }, { status: 400 });
    }

    const validRankWeights: number[] = Object.values(RankWeight);
    if (typeof rankWeight !== 'number' || !validRankWeights.includes(rankWeight)) {
      return NextResponse.json({ error: 'Invalid rankWeight' }, { status: 400 });
    }

    if (branch !== undefined && branch !== null) {
      if (typeof branch !== 'string' || branch.length < 1 || branch.length > 50) {
        return NextResponse.json({ error: 'Invalid branch' }, { status: 400 });
      }
    }

    let callerRankWeight = 0;
    if (typeof authResult.userData?.rankWeight === 'number') {
      callerRankWeight = authResult.userData.rankWeight;
    } else if (authResult.userData?.rank && typeof (RankWeight as Record<string, number>)[authResult.userData.rank] === 'number') {
      callerRankWeight = (RankWeight as Record<string, number>)[authResult.userData.rank];
    } else if (callerRole === 'master') {
      callerRankWeight = 100;
    } else if (callerRole === 'admin') {
      callerRankWeight = 80;
    }

    if (rankWeight > callerRankWeight) {
      return NextResponse.json({ error: 'Forbidden. Cannot grant rankWeight higher than caller.' }, { status: 403 });
    }

    const adminDb = getAdminDb();
    const targetUserDoc = await adminDb.collection('Users').doc(targetUid).get();
    if (!targetUserDoc.exists) {
      return NextResponse.json({ error: 'Target user not found' }, { status: 404 });
    }

    const targetData = targetUserDoc.data();
    if (targetData?.company_code !== callerCompanyCode) {
      return NextResponse.json({ error: 'Forbidden. Different company.' }, { status: 403 });
    }

    const adminApp = getAdminApp();
    const adminAuth = getAuth(adminApp);

    // Get the target user's existing custom claims first
    const targetUserRecord = await adminAuth.getUser(targetUid);
    const currentClaims = targetUserRecord.customClaims || {};

    await adminAuth.setCustomUserClaims(targetUid, {
      ...currentClaims,
      branch: branch || 'HQ',
      rankWeight: rankWeight,
    });

    return NextResponse.json({ success: true, message: `Claims updated for ${targetUid}` });
  } catch (err: any) {
    return apiError(err);
  }
}

