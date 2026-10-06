import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { loadDay, verifyDay, findAnomalies, DayData } from '@/lib/audit/accessLogSeal';
import { hasPermission } from '@/utils/permissions/clientPermissions';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (!auth.userData) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    
    const role = auth.userData.role;
    const canManage = role === 'master' || role === 'admin' || hasPermission(auth.userData as any, 'canManageSettings');
    if (!canManage) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const from = searchParams.get('from');
    const to = searchParams.get('to');
    
    if (!from || !to || from > to) {
      return NextResponse.json({ error: 'Invalid range' }, { status: 400 });
    }
    const d1 = new Date(from);
    const d2 = new Date(to);
    if ((d2.getTime() - d1.getTime()) / (1000 * 3600 * 24) > 31) {
      return NextResponse.json({ error: 'Range too large' }, { status: 400 });
    }

    const db = getAdminDb();
    const cc = auth.userData.company_code;

    const days: DayData[] = [];
    const fromD = new Date(from);
    const toD = new Date(to);
    
    for (let d = new Date(fromD); d <= toD; d.setUTCDate(d.getUTCDate() + 1)) {
      const dayStr = d.toISOString().split('T')[0];
      const docs = await loadDay(db, cc, dayStr);
      const status = await verifyDay(db, cc, dayStr, docs);
      days.push({ date: dayStr, docs, status });
    }

    const anomalies = findAnomalies(days);

    return NextResponse.json({
      days: days.map(d => ({
        date: d.date,
        status: d.status,
        docs: d.docs
      })),
      anomalies
    });

  } catch (error: unknown) {
    return apiError(error);
  }
}
