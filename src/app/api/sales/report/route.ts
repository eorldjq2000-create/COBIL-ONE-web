import { NextRequest, NextResponse } from 'next/server';
import { Timestamp } from 'firebase-admin/firestore';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { apiError } from '@/lib/apiErrorResponse';
import { checkViewPermission } from '@/utils/permissions/serverPermissions';
import { readBranchSwitch, scopeAdminQuery, filterByScope, applyBranchesParam } from '@/lib/branch/serverScope';
import { branchScope } from '@/lib/branch/branchScope';
import { KST_OFFSET_MS, toKstDateString } from '@/lib/kst';
import { normalizeSalesOrder } from '@/lib/sales/salesAggregation';
import {
  buildSalesReport,
  validateRange,
  type SalesReportOrderInput,
} from '@/lib/sales/salesReport';

function extractDate(val: unknown): Date | null {
  if (!val) return null;
  const anyVal = val as {
    toDate?: () => Date;
    toMillis?: () => number;
    seconds?: number;
  };
  if (typeof anyVal.toDate === 'function') return anyVal.toDate();
  if (typeof anyVal.toMillis === 'function') return new Date(anyVal.toMillis());
  if (val instanceof Date) return val;
  if (typeof anyVal.seconds === 'number') return new Date(anyVal.seconds * 1000);
  if (typeof val === 'string' || typeof val === 'number') {
    const d = new Date(val);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return null;
}

export async function GET(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json(
        { error: authResult.error || 'Unauthorized' },
        { status: authResult.status || 401 }
      );
    }

    const { userData } = authResult;
    const company_code = userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'No company associated' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const hasPermission = await checkViewPermission(
      userData.uid,
      company_code,
      'canViewSales',
      adminDb,
      userData
    );
    if (!hasPermission) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const from = searchParams.get('from') || '';
    const to = searchParams.get('to') || '';

    const validation = validateRange(from, to);
    if (!validation.valid) {
      return NextResponse.json(
        { error: validation.error || 'Invalid date range', code: validation.code },
        { status: 400 }
      );
    }

    const [fy, fm, fd] = from.split('-').map(Number);
    const startUtcMs = Date.UTC(fy, fm - 1, fd, 0, 0, 0, 0) - KST_OFFSET_MS;
    const startDate = new Date(startUtcMs);

    const [ty, tm, td] = to.split('-').map(Number);
    const endUtcMs = Date.UTC(ty, tm - 1, td, 23, 59, 59, 999) - KST_OFFSET_MS;
    const endDate = new Date(endUtcMs);

    const startTimestamp = Timestamp.fromDate(startDate);
    const endTimestamp = Timestamp.fromDate(endDate);

    const switchOn = await readBranchSwitch(adminDb, company_code);
    const scope = applyBranchesParam(branchScope(userData, switchOn), searchParams.get('branches'));

    const salesCol = adminDb
      .collection('Companies')
      .doc(company_code)
      .collection('SalesOrders');

    let query: FirebaseFirestore.Query = salesCol
      .where('created_at', '>=', startTimestamp)
      .where('created_at', '<=', endTimestamp)
      .orderBy('created_at', 'desc')
      .limit(5001);

    if (scope !== 'ALL') {
      query = scopeAdminQuery(query, scope);
    }

    const snapshot = await query.get();
    let rawData = snapshot.docs.map((d) => d.data());

    if (scope !== 'ALL') {
      rawData = filterByScope(rawData, scope);
    }

    const isTruncated = rawData.length > 5000;
    const targetData = isTruncated ? rawData.slice(0, 5000) : rawData;

    const orders: SalesReportOrderInput[] = targetData.map((data) => {
      const normalized = normalizeSalesOrder(data);
      const dateObj = extractDate(data.created_at);
      const kstDate = dateObj ? toKstDateString(dateObj) : undefined;
      return {
        ...normalized,
        kstDate,
      };
    });

    const report = buildSalesReport(orders, { from, to });

    return NextResponse.json({
      from,
      to,
      truncated: isTruncated,
      ...report,
    });
  } catch (error: unknown) {
    return apiError(error, 'sales_report_error');
  }
}
