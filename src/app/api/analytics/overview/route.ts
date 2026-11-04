import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { adminDb } from '@/lib/firebaseAdmin';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { normalizeSalesOrder } from '@/lib/sales/salesAggregation';
import { readBranchSwitch, scopeAdminQuery, filterByScope } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';
import { toKstDate, toKstDateString, toKstYearMonth } from '@/lib/kst';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const userProfile = auth.userData;
    const company_code = userProfile.company_code;
    if (!company_code) {
      return NextResponse.json({ success: false, error: '유효한 회사 코드가 존재하지 않습니다.' }, { status: 400 });
    }

    const canSales = await checkViewPermission(auth.uid, company_code, 'canViewSales', adminDb, userProfile);
    if (!canSales) {
      return NextResponse.json({ success: false, error: '영업 조회 권한이 없습니다.' }, { status: 403 });
    }

    const canFinance = await checkViewPermission(auth.uid, company_code, 'canViewFinance', adminDb, userProfile);
    const switchOn = await readBranchSwitch(adminDb, company_code);
    const scope = branchScope(userProfile, switchOn);
    const isBranchUser = scope !== 'ALL';
    const expensesHidden = !canFinance || isBranchUser;

    const companyRef = adminDb.collection('Companies').doc(company_code);
    const searchParams = req.nextUrl?.searchParams || new URL(req.url, 'http://localhost').searchParams;
    const rawMonth = searchParams.get('month');
    const month = (rawMonth && /^\d{4}-\d{2}$/.test(rawMonth)) ? rawMonth : toKstYearMonth(new Date());

    const [yearStr, monthStr] = month.split('-');
    const year = parseInt(yearStr, 10);
    const monthNum = parseInt(monthStr, 10);
    const daysInMonth = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();

    const startOfMonthKst = new Date(Date.UTC(year, monthNum - 1, 1) - 9 * 60 * 60 * 1000);
    const nextMonthKst = new Date(Date.UTC(year, monthNum, 1) - 9 * 60 * 60 * 1000);
    const startDateStr = `${month}-01`;
    const endDateStr = `${month}-${String(daysInMonth).padStart(2, '0')}`;

    const nowKstStr = toKstDateString(new Date());
    const currentDay = (month === nowKstStr.slice(0, 7)) ? Math.min(daysInMonth, parseInt(nowKstStr.slice(8, 10), 10)) : daysInMonth;

    const dailyMap: Record<string, { sales: number; expenses: number }> = {};
    for (let d = 1; d <= daysInMonth; d++) {
      dailyMap[`${month}-${String(d).padStart(2, '0')}`] = { sales: 0, expenses: 0 };
    }

    let truncated = false;
    let salesTotal = 0;
    let salesCount = 0;

    const scoped = <T extends FirebaseFirestore.Query>(q: T): T => (scope === 'ALL' ? q : scopeAdminQuery(q, scope));

    let soDocs: any[] = [];
    try {
      const q = scoped(companyRef.collection('SalesOrders')).where('created_at', '>=', startOfMonthKst);
      const snap = await (q as any).limit?.(5001).get?.() ?? await q.get();
      const sz = typeof snap.size === 'number' ? snap.size : (snap.docs?.length || 0);
      if (sz > 5000) truncated = true;
      soDocs = snap.docs || [];
    } catch {
      try {
        const snap = await scoped(companyRef.collection('SalesOrders')).get();
        soDocs = snap.docs || [];
      } catch (e) {
        console.warn('Analytics SalesOrders fetch fallback:', e);
      }
    }

    for (const doc of soDocs) {
      const data = typeof doc.data === 'function' ? doc.data() : doc;
      if (scope !== 'ALL' && filterByScope([data], scope).length === 0) continue;
      const d = toKstDate(data.created_at || data.order_date || data.date);
      if (!d || d < startOfMonthKst || d >= nextMonthKst) continue;
      const normalized = normalizeSalesOrder(data);
      if (!normalized.isEligible) continue;
      salesTotal += normalized.amount;
      salesCount += 1;
      const dateKey = toKstDateString(d);
      if (dailyMap[dateKey]) dailyMap[dateKey].sales += normalized.amount;
    }

    let expensesTotal = 0;
    let expensesCount = 0;

    if (!expensesHidden) {
      let expDocs: any[] = [];
      try {
        const q = companyRef.collection('Expenses').where('date', '>=', startDateStr).where('date', '<=', endDateStr);
        const snap = await (q as any).limit?.(5001).get?.() ?? await q.get();
        const sz = typeof snap.size === 'number' ? snap.size : (snap.docs?.length || 0);
        if (sz > 5000) truncated = true;
        expDocs = snap.docs || [];
      } catch {
        try {
          const snap = await companyRef.collection('Expenses').get();
          expDocs = snap.docs || [];
        } catch (e) {
          console.warn('Analytics Expenses fetch fallback:', e);
        }
      }

      for (const doc of expDocs) {
        const data = typeof doc.data === 'function' ? doc.data() : doc;
        const dStr = typeof data.date === 'string' ? data.date : toKstDateString(toKstDate(data.date || data.created_at) ?? undefined);
        if (!dStr || dStr < startDateStr || dStr > endDateStr) continue;
        const amt = Number(data.amount || 0);
        expensesTotal += amt;
        expensesCount += 1;
        if (dailyMap[dStr]) dailyMap[dStr].expenses += amt;
      }
    }

    const daily = Array.from({ length: daysInMonth }, (_, i) => {
      const dateKey = `${month}-${String(i + 1).padStart(2, '0')}`;
      return {
        date: dateKey,
        sales: dailyMap[dateKey]?.sales || 0,
        expenses: dailyMap[dateKey]?.expenses || 0,
      };
    });

    return NextResponse.json({
      month,
      sales: { total: salesTotal, count: salesCount },
      expenses: { total: expensesTotal, count: expensesCount },
      daily,
      truncated,
      expensesHidden,
      budgetAssumed: true,
      daysInMonth,
      currentDay,
    }, { status: 200 });
  } catch (error: any) {
    return apiError(error);
  }
}
