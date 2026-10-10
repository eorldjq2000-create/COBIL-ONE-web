import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { getAdminDb } from '@/lib/firebase-admin';
import { isAuditManager } from '@/utils/permissions/auditManager';
import { canIssueParcel } from '@/lib/logistics/parcel/canIssueParcel';
import {
  readUsageMonthlyView,
  UsageViewError,
  type UsageView,
} from '@/services/usage/usageMonthlyView';

export async function GET(req: NextRequest) {
  const auth = await verifyUser(req);
  if (auth.error || !auth.userData || !auth.userData.company_code) {
    return NextResponse.json(
      { error: 'UNAUTHORIZED', code: 'UNAUTHORIZED' },
      { status: 401 }
    );
  }

  const db = getAdminDb();
  const { uid, userData } = auth;
  const company_code = userData.company_code;

  let view: UsageView;
  if (isAuditManager(userData)) {
    view = 'full';
  } else {
    const isTrackingAllowed = await canIssueParcel(
      { uid, company_code, userData },
      db
    );
    if (isTrackingAllowed) {
      view = 'tracking';
    } else {
      return NextResponse.json(
        { error: 'USAGE_FORBIDDEN', code: 'USAGE_FORBIDDEN' },
        { status: 403 }
      );
    }
  }

  const monthParam = req.nextUrl.searchParams.get('month');
  const month = monthParam && monthParam.trim().length > 0 ? monthParam.trim() : null;

  try {
    const usageData = await readUsageMonthlyView(db, {
      cc: company_code,
      month,
      view,
      nowMs: Date.now(),
    });

    return NextResponse.json(
      {
        ok: true,
        ...usageData,
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store, private',
        },
      }
    );
  } catch (err: unknown) {
    if (err instanceof UsageViewError || (err as { code?: string })?.code === 'INVALID_MONTH') {
      return NextResponse.json(
        { error: 'INVALID_MONTH', code: 'INVALID_MONTH' },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { error: 'INTERNAL_SERVER_ERROR', code: 'INTERNAL_SERVER_ERROR' },
      { status: 500 }
    );
  }
}
