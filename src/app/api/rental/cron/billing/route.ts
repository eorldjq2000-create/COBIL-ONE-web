import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { toKstDateString } from '@/lib/kst';
import { listRentalContracts } from '@/services/rental/rentalQueryService';
import { executeMonthlyBilling } from '@/services/rental/rentalBillingService';

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData?.company_code || !auth.uid) {
      return NextResponse.json({ error: auth.error || '인증이 필요합니다.' }, { status: auth.status || 401 });
    }

    const cc = auth.userData.company_code;
    const db = getAdminDb();
    const today = toKstDateString();
    const billingMonth = today.slice(0, 7);

    const [rentals, leases] = await Promise.all([
      listRentalContracts(db, cc, { kind: 'RENTAL', status: 'ACTIVE' }),
      listRentalContracts(db, cc, { kind: 'LEASE', status: 'ACTIVE' }),
    ]);

    const allActive = [
      ...rentals.map((r) => ({ ...r, kind: 'RENTAL' as const })),
      ...leases.map((l) => ({ ...l, kind: 'LEASE' as const })),
    ];

    const dueContracts = allActive.filter(
      (c) => c.next_billing_date && c.next_billing_date <= today
    );

    const results: { contractId: string; ok: boolean; reason?: string }[] = [];

    for (const contract of dueContracts) {
      try {
        await executeMonthlyBilling(db, cc, auth.uid, auth.userData, {
          contractId: contract.id,
          kind: contract.kind,
          billingMonth,
          billingDate: today,
        });
        results.push({ contractId: contract.id, ok: true });
      } catch {
        results.push({ contractId: contract.id, ok: false, reason: 'EXECUTION_SKIPPED' });
      }
    }

    return NextResponse.json({
      success: true,
      processed: results.length,
      successCount: results.filter((r) => r.ok).length,
      results,
    });
  } catch (error: unknown) {
    return apiError(error);
  }
}
