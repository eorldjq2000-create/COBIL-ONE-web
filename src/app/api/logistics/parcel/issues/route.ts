import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { canIssueParcel } from '@/lib/logistics/parcel/canIssueParcel';
import {
  listIssues,
  ParcelIssueListError,
} from '@/services/logistics/parcelIssueList';

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.userData) {
      return NextResponse.json(
        { error: auth.error || 'UNAUTHORIZED', code: 'UNAUTHORIZED' },
        { status: auth.status || 401 }
      );
    }

    const { uid, userData } = auth;
    const company_code = userData.company_code;
    const db = getAdminDb();

    const allowed = await canIssueParcel({ uid, company_code, userData }, db);
    if (!allowed) {
      return NextResponse.json(
        { error: 'PARCEL_FORBIDDEN', code: 'PARCEL_FORBIDDEN' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const shipmentId = searchParams.get('shipment_id');
    if (!shipmentId || !shipmentId.trim()) {
      return NextResponse.json(
        { error: 'REQUIRED_PARAM', code: 'REQUIRED_PARAM' },
        { status: 400 }
      );
    }

    const rawKey = searchParams.get('key');
    const key = rawKey !== null && rawKey !== undefined ? rawKey : undefined;

    const issues = await listIssues(db, { uid, company_code, userData }, {
      shipmentId: shipmentId.trim(),
      key,
    });

    return NextResponse.json({ ok: true, issues });
  } catch (err: any) {
    if (err instanceof ParcelIssueListError) {
      return NextResponse.json({ error: err.code, code: err.code }, { status: err.status });
    }
    const status = typeof err?.status === 'number' ? err.status : 500;
    const code = typeof err?.code === 'string' ? err.code : 'INTERNAL_SERVER_ERROR';
    return NextResponse.json({ error: code, code }, { status });
  }
}
