import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse } from 'next/server';
import { getAdminApp } from '@/lib/firebase-admin';
import { getAuth } from 'firebase-admin/auth';
import { verifyTokenWithMfa } from '@/lib/api-auth';

export async function POST(req: Request) {
  try {
    const authResult = await verifyTokenWithMfa(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }

    const adminApp = getAdminApp();
    const adminAuth = getAuth(adminApp);
    
    const decodedToken = authResult.decoded;
    const callerRole = decodedToken?.role || authResult.userData?.role;
    if (callerRole !== 'master' && callerRole !== 'admin') {
      return NextResponse.json({ error: 'Forbidden. Master/Admin only.' }, { status: 403 });
    }

    const { targetUid, branch, rankWeight } = await req.json()
    if (!targetUid || typeof rankWeight !== 'number') {
      return NextResponse.json({ error: 'Missing targetUid or rankWeight' }, { status: 400 })
    }

    // Get the target user's existing custom claims first
    const targetUserRecord = await adminAuth.getUser(targetUid)
    const currentClaims = targetUserRecord.customClaims || {}
    
    await adminAuth.setCustomUserClaims(targetUid, {
      ...currentClaims,
      branch: branch || 'HQ',
      rankWeight: rankWeight
    })

    return NextResponse.json({ success: true, message: `Claims updated for ${targetUid}` })
  } catch (err: any) {
    return apiError(err);
  }
}
