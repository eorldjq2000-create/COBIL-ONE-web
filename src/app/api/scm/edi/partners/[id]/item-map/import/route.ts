import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { listCompanyItems } from '@/lib/inventory/companyItems';
import { canEdiSettings } from '@/services/scm/edi/ediPermissions';
import { previewImport, commitImport } from '@/services/scm/edi/itemMapImport';
import { EdiServiceError } from '@/services/scm/edi/partnerService';

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } | Promise<{ id: string }> }
) {
  try {
    const auth = await verifyUser(req);
    if (auth.status !== 200 || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }
    if (auth.userData.role === 'viewer') {
      return NextResponse.json({ error: 'EDI_FORBIDDEN' }, { status: 403 });
    }
    if (!canEdiSettings(auth.userData)) {
      return NextResponse.json({ error: 'EDI_FORBIDDEN' }, { status: 403 });
    }

    let buffer: Buffer;
    const contentType = req.headers.get('content-type') || '';
    if (contentType.includes('multipart/form-data')) {
      const fd = await req.formData();
      const file = fd.get('file') as File | null;
      if (!file) return NextResponse.json({ error: 'FILE_INVALID' }, { status: 400 });
      buffer = Buffer.from(await file.arrayBuffer());
    } else {
      buffer = Buffer.from(await req.arrayBuffer());
    }

    if (buffer.byteLength === 0) {
      return NextResponse.json({ error: 'FILE_INVALID' }, { status: 400 });
    }
    if (buffer.byteLength > 2 * 1024 * 1024) {
      return NextResponse.json({ error: 'PAYLOAD_TOO_LARGE' }, { status: 413 });
    }

    const { id } = await Promise.resolve(params);
    const { searchParams } = new URL(req.url);
    const isCommit = searchParams.get('commit') === 'true';
    const db = getAdminDb();

    if (isCommit) {
      const idemKey = req.headers.get('idempotency-key') || req.headers.get('Idempotency-Key');
      if (!idemKey) return NextResponse.json({ error: 'IDEMPOTENCY_KEY_REQUIRED' }, { status: 400 });
      const res = await commitImport(db, auth as any, id, buffer, idemKey, Date.now());
      return NextResponse.json(res.body, { status: res.status });
    }

    const cc = auth.userData.company_code;
    const partnerRef = db.collection('Companies').doc(cc).collection('EdiPartners').doc(id);
    const pSnap = await partnerRef.get();
    if (!pSnap.exists) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    const pData = pSnap.data();
    if (!pData || pData.archived_at) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');
    const switchOn = await readBranchSwitch(db, cc);
    if (!canSeeDoc(auth.userData, switchOn, pData, auth.uid)) throw new EdiServiceError(404, 'PARTNER_NOT_FOUND');

    const items = await listCompanyItems(db, cc);
    const mapSnap = await partnerRef.collection('ItemMap').limit(5000).get();
    const existingSkus = new Set<string>();
    if (mapSnap.docs) {
      for (const d of mapSnap.docs) {
        const row = d.data();
        if (row.partner_sku) existingSkus.add(row.partner_sku);
      }
    }

    const preview = await previewImport(buffer, items, existingSkus);
    return NextResponse.json(preview, { status: 200 });
  } catch (err) {
    if (err instanceof EdiServiceError) {
      return NextResponse.json({ error: err.code, ...err.details }, { status: err.status });
    }
    return NextResponse.json({ error: 'INTERNAL_ERROR' }, { status: 500 });
  }
}
