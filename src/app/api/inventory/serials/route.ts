import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';

export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { userData } = authResult;
    const company_code = userData.company_code;
    const role = userData.role || 'user';

    const isMasterOrAdmin = role === 'master' || role === 'admin';
    if (!isMasterOrAdmin) {
      const [canViewWh, canViewSales] = await Promise.all([
        checkWritePermission(authResult.uid, company_code, 'canViewWarehouse', db),
        checkWritePermission(authResult.uid, company_code, 'canViewSales', db),
      ]);
      if (!canViewWh && !canViewSales) {
        return NextResponse.json({ error: '조회 권한이 없습니다.' }, { status: 403 });
      }
    }

    const { searchParams } = new URL(req.url);
    const q = (searchParams.get('q') || '').trim().toLowerCase();
    const status = (searchParams.get('status') || '').trim();
    const itemFilter = (searchParams.get('item') || '').trim();
    const limitNum = Math.min(Math.max(parseInt(searchParams.get('limit') || '50', 10) || 50, 1), 100);

    const switchOn = await readBranchSwitch(db, company_code);
    const scope = branchScope(userData, switchOn);

    let query: any = db
      .collection('Companies')
      .doc(company_code)
      .collection('SerialLedger');

    if (status && status !== 'ALL') {
      query = query.where('status', '==', status);
    }
    if (itemFilter) {
      query = query.where('item_id', '==', itemFilter);
    }

    const snap = await query.limit(limitNum * 2).get();
    let serials = snap.docs.map((d: any) => ({
      id: d.id,
      ...d.data(),
    }));

    if (scope !== 'ALL' && userData.branch) {
      serials = serials.filter(
        (s: any) => !s.warehouse_id || s.warehouse_id === userData.branch || s.branch_uid === userData.branch
      );
    }

    if (q) {
      serials = serials.filter((s: any) => {
        const serialMatch = String(s.serial || s.serial_number || '').toLowerCase().includes(q);
        const itemMatch = String(s.item_id || s.item_name || '').toLowerCase().includes(q);
        const clientMatch = String(s.client_name || '').toLowerCase().includes(q);
        return serialMatch || itemMatch || clientMatch;
      });
    }

    serials = serials.slice(0, limitNum);

    return NextResponse.json({ success: true, serials });
  } catch (caught: unknown) {
    console.error('Error in GET /api/inventory/serials:', caught);
    return NextResponse.json({ error: '시리얼 목록 조회 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
