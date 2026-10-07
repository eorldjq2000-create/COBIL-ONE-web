import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { apiError } from '@/lib/apiErrorResponse';

const ALLOWED_STATUSES = ['PENDING', 'REJECTED', 'CANCELED', 'CONVERTED', 'CONVERTING'] as const;

function toIsoString(v: any): string {
  if (!v) return new Date().toISOString();
  if (typeof v.toDate === 'function') return v.toDate().toISOString();
  if (typeof v === 'string') return v;
  if (typeof v.seconds === 'number') return new Date(v.seconds * 1000).toISOString();
  if (typeof v._seconds === 'number') return new Date(v._seconds * 1000).toISOString();
  return new Date().toISOString();
}

function getMillis(v: any): number {
  if (!v) return 0;
  if (typeof v.toDate === 'function') return v.toDate().getTime();
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (typeof v === 'string') return new Date(v).getTime() || 0;
  if (typeof v === 'number') return v;
  if (typeof v.seconds === 'number') return v.seconds * 1000;
  if (typeof v._seconds === 'number') return v._seconds * 1000;
  return 0;
}

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const company_code = auth.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'Company code not found' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const statusParam = searchParams.get('status');

    if (statusParam !== null && !ALLOWED_STATUSES.includes(statusParam as any)) {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
    }

    const colRef = db.collection('Companies').doc(company_code).collection('OrderRequests');
    let snap: FirebaseFirestore.QuerySnapshot;

    if (statusParam) {
      snap = await colRef.where('status', '==', statusParam).limit(100).get();
    } else {
      snap = await colRef.orderBy('created_at', 'desc').limit(100).get();
    }

    const role = auth.userData.role as string | undefined;
    const isMasterOrAdmin = role === 'master' || role === 'admin';
    const isAdmin = isMasterOrAdmin || (await checkWritePermission(auth.uid, company_code, 'canManageWarehouse', db));

    const docs = snap.docs.slice();
    docs.sort((a, b) => getMillis(b.data().created_at) - getMillis(a.data().created_at));

    const requests = docs
      .filter((doc) => {
        if (isAdmin) return true;
        return doc.data().created_by === auth.uid;
      })
      .map((doc) => {
        const d = doc.data();
        return {
          id: doc.id,
          item_id: d.item_id || '',
          item_name: d.item_name || '',
          sku_code: d.sku_code ?? null,
          quantity: d.quantity,
          unit: d.unit || '개',
          client_name: d.client_name ?? null,
          manager_name: d.manager_name ?? null,
          status: d.status,
          created_at: toIsoString(d.created_at),
          created_by: d.created_by ?? null,
          ...(d.reject_reason !== undefined ? { reject_reason: d.reject_reason } : {}),
          ...(d.po_id !== undefined ? { po_id: d.po_id } : {})
        };
      });

    return NextResponse.json({ requests }, { status: 200 });
  } catch (error) {
    return apiError(error, '주문 요청 목록 조회 중 오류가 발생했습니다.', 500);
  }
}
