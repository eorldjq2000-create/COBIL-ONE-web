import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { canEdiConfirm } from '@/services/scm/edi/ediPermissions';
import { EdiServiceError } from '@/services/scm/edi/partnerService';
import { uploadInbound850 } from '@/services/scm/edi/inboundService';

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.status !== 200 || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }
    const db = getAdminDb();
    if (!(await canEdiConfirm(auth as any, db))) {
      return NextResponse.json({ error: 'EDI_FORBIDDEN' }, { status: 403 });
    }

    let partnerId = req.nextUrl.searchParams.get('partner_id') || '';
    let buffer: Buffer;
    const contentType = req.headers.get('content-type') || '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      partnerId = (formData.get('partner_id') as string) || partnerId;
      const file = formData.get('file');
      if (file && typeof file === 'object' && 'arrayBuffer' in file) {
        buffer = Buffer.from(await (file as File).arrayBuffer());
      } else {
        buffer = Buffer.alloc(0);
      }
    } else {
      buffer = Buffer.from(await req.arrayBuffer());
    }

    if (!partnerId.trim()) {
      return NextResponse.json({ error: 'PARTNER_ID_REQUIRED' }, { status: 400 });
    }

    const envDays = process.env.EDI_RAW_RETENTION_DAYS;
    const retentionDays = envDays ? parseInt(envDays, 10) : 1825;

    const result = await uploadInbound850(db, auth as any, {
      partnerId: partnerId.trim(),
      buffer,
      nowMs: Date.now(),
      retentionDays: Number.isNaN(retentionDays) ? 1825 : retentionDays,
    });

    return NextResponse.json({ documents: result.documents }, { status: result.status });
  } catch (err) {
    if (err instanceof EdiServiceError) {
      return NextResponse.json({ error: err.code, ...err.details }, { status: err.status });
    }
    return NextResponse.json({ error: 'INTERNAL_ERROR' }, { status: 500 });
  }
}
