import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { canEdiView } from '@/services/scm/edi/ediPermissions';
import { EdiServiceError } from '@/services/scm/edi/partnerService';
import { listDocuments } from '@/services/scm/edi/ediDocumentService';

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.status !== 200 || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }
    const db = getAdminDb();
    if (!(await canEdiView(auth as any, db))) {
      return NextResponse.json({ error: 'EDI_FORBIDDEN' }, { status: 403 });
    }

    const { searchParams } = req.nextUrl;
    const direction = searchParams.get('direction') || undefined;
    const status = searchParams.get('status') || undefined;
    const partner_id = searchParams.get('partner_id') || undefined;
    const cursor = searchParams.get('cursor') || undefined;

    const result = await listDocuments(db, auth as any, {
      direction,
      status,
      partner_id,
      cursor,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof EdiServiceError) {
      return NextResponse.json({ error: err.code, ...err.details }, { status: err.status });
    }
    return NextResponse.json({ error: 'INTERNAL_ERROR' }, { status: 500 });
  }
}
