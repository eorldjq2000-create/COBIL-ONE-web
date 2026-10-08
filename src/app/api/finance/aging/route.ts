import { apiError } from '@/lib/apiErrorResponse';
import { NextResponse, NextRequest } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { computeArAging } from '@/lib/finance/arAging';
import { toKstDateString } from '@/lib/kst';
import { branchScope } from '@/lib/branch/branchScope';
import { readBranchSwitch, filterByScope } from '@/lib/branch/serverScope';

export const dynamic = 'force-dynamic';

// GET: AR Aging Data (매출채권 연령 분석) 및 대손충당금 결산 연산
export async function GET(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    const uid = authResult.uid || authResult.userData?.uid;
    if (authResult.error || !uid || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { company_code: cc, role } = authResult.userData;
    const db = getAdminDb();
    if (role !== 'master' && role !== 'admin') {
      const allowed = await checkViewPermission(uid, cc, 'canViewFinance', db, authResult.userData);
      if (!allowed) return NextResponse.json({ error: '재무 조회 권한이 없습니다.' }, { status: 403 });
    }
    const companyRef = db.collection('Companies').doc(cc);

    const switchOn = await readBranchSwitch(db, cc);
    const scope = branchScope(authResult.userData, switchOn);

    // 1. SalesOrders 및 Collections 조회
    const [ordersSnap, collectionsSnap] = await Promise.all([
      companyRef.collection('SalesOrders').get(),
      companyRef.collection('Collections').get(),
    ]);

    const rawOrders = ordersSnap.docs.map((d) => ({ id: d.id, branch_uid: d.data()?.branch_uid, ...d.data() }));
    const rawCollections = collectionsSnap.docs.map((d) => ({ id: d.id, branch_uid: d.data()?.branch_uid, ...d.data() }));

    const orders = filterByScope(rawOrders, scope);
    const collections = filterByScope(rawCollections, scope);

    const agingResult = computeArAging(orders, collections, toKstDateString());

    // 2. 이미 설정된 충당금 = JournalEntries 중 source == 'BAD_DEBT_ALLOWANCE' 이고 status != 'REJECTED' 인 109 대변 합
    const journalSnap = await companyRef
      .collection('JournalEntries')
      .where('source', '==', 'BAD_DEBT_ALLOWANCE')
      .get();

    const rawJournals = journalSnap.docs.map((d) => ({ id: d.id, branch_uid: d.data()?.branch_uid, ...d.data() }));
    const journalDocs = filterByScope(rawJournals, scope);

    let currentAllowance = 0;
    journalDocs.forEach((data: any) => {
      if (data.status !== 'REJECTED') {
        if (Array.isArray(data.lines)) {
          data.lines.forEach((l: any) => {
            if (l.account_code === '109') {
              currentAllowance += Number(l.credit || 0);
            }
          });
        } else {
          currentAllowance += Number(data.credit || data.total_amount || 0);
        }
      }
    });

    const targetAllowance = agingResult.targetAllowance;
    const allowanceAdjustment = targetAllowance - currentAllowance;

    return NextResponse.json({
      aging: {
        buckets: agingResult.buckets,
        totalAr: agingResult.totalAr,
        '기한내': agingResult.buckets.find((b) => b.key === 'CURRENT')?.amount || 0,
        '0-30일': agingResult.buckets.find((b) => b.key === '1_30')?.amount || 0,
        '31-60일': agingResult.buckets.find((b) => b.key === '31_60')?.amount || 0,
        '61-90일': agingResult.buckets.find((b) => b.key === '61_90')?.amount || 0,
        '91일 이상': agingResult.buckets.find((b) => b.key === 'OVER_90')?.amount || 0,
        '만기 미상': agingResult.buckets.find((b) => b.key === 'UNKNOWN')?.amount || 0,
      },
      badDebtCalculation: {
        targetAllowance,
        currentAllowance,
        allowanceAdjustment, // 추가 설정액 (양수면 추가 설정, 음수면 환입 대상)
        orders: agingResult.orders,
        journalEntryPreview: allowanceAdjustment > 0
          ? `(차변) 대손상각비 ${allowanceAdjustment} / (대변) 대손충당금 ${allowanceAdjustment}`
          : `(기설정 충당금 충족 또는 환입 대상)`
      },
    });

  } catch (error: any) {
    return apiError(error);
  }
}
