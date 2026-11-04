import { NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebase-admin';
import { createErrorResponse } from '@/lib/auth/verifyAdmin';
import { authorizePopbill } from '@/lib/popbillGuard';
import { GLOBAL_APIS, toStatusView } from '@/lib/popbillConfig';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const auth = await authorizePopbill(req, { superAdmin: false });
    if ('res' in auth) {
      return auth.res;
    }

    const ref = adminDb.collection(GLOBAL_APIS.collection).doc(GLOBAL_APIS.doc);
    const snap = await ref.get();
    const data = snap.exists ? (snap.data() as Record<string, unknown>) : undefined;

    return NextResponse.json(toStatusView(data), { status: 200 });
  } catch {
    return createErrorResponse('POPBILL_STATUS_FAILED', 500);
  }
}
