import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { apiError } from '@/lib/apiErrorResponse';
import { previewReconcile, commitReconcile } from '@/services/inventory/lotReconcile';

export const dynamic = 'force-dynamic';

const CorrectionSchema = z.object({
  lot_id: z.string().min(1),
  new_remaining: z.number().min(0).optional(),
}).strict();

const ReconcilePostSchema = z.object({
  list_id: z.string().min(1),
  item_id: z.string().min(1),
  corrections: z.array(CorrectionSchema).optional(),
  reason: z.string().min(1).max(200),
  idem_key: z.string().min(1),
}).strict();

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }

    const { uid, userData } = auth;
    const cc = userData.company_code;

    const { searchParams } = new URL(req.url);
    const listId = searchParams.get('list_id');
    const itemId = searchParams.get('item_id');

    if (!listId || !listId.trim() || !itemId || !itemId.trim()) {
      return NextResponse.json({ error: 'INVALID_REQUEST' }, { status: 400 });
    }

    const db = getAdminDb();
    const canView = await checkViewPermission(uid, cc, 'canViewWarehouse', db, userData);
    if (!canView) {
      return NextResponse.json({ error: 'PERMISSION_DENIED' }, { status: 403 });
    }

    const preview = await previewReconcile(db, cc, listId.trim(), itemId.trim());
    return NextResponse.json({ success: true, data: preview });
  } catch (err: any) {
    if (err?.status === 404 || err?.code === 'ITEM_NOT_FOUND') {
      return NextResponse.json({ error: 'ITEM_NOT_FOUND' }, { status: 404 });
    }
    if (err?.status === 400 || err?.code === 'TOO_MANY_LOTS') {
      return NextResponse.json({ error: 'TOO_MANY_LOTS' }, { status: 400 });
    }
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: auth.status || 401 });
    }

    const { uid, userData } = auth;
    const role = userData.role || '';
    if (!['master', 'admin'].includes(role)) {
      return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'INVALID_JSON' }, { status: 400 });
    }

    const parsed = ReconcilePostSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'INVALID_REQUEST', detail: parsed.error.issues }, { status: 400 });
    }

    const db = getAdminDb();
    const authActor = {
      uid,
      role,
      company_code: userData.company_code || '',
      userName: (userData as any).name || (userData as any).userName,
      branch_code: userData.branch_code,
    };
    const result = await commitReconcile(db, authActor, parsed.data);
    return NextResponse.json({ success: true, ...result });
  } catch (err: any) {
    if (err?.status === 404 || err?.code === 'ITEM_NOT_FOUND') {
      return NextResponse.json({ error: 'ITEM_NOT_FOUND' }, { status: 404 });
    }
    if (err?.status === 400 || err?.code === 'TOO_MANY_LOTS') {
      return NextResponse.json({ error: 'TOO_MANY_LOTS' }, { status: 400 });
    }
    return apiError(err);
  }
}
