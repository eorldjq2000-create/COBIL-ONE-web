import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { toKstDateString } from '@/lib/kst';
import { authorizeContract, contractError } from '../_auth';
import { validateContractRequest, loadContractInputs, buildPlan } from '@/services/sales/salesContractLoad';
import { formatPreviewLines } from '@/services/sales/salesContract';

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeContract(req, 'W');
    if (auth instanceof NextResponse) return auth;

    const body = await req.json().catch(() => null);
    const todayKst = toKstDateString();
    const validated = validateContractRequest(body, 'preview', todayKst);

    const db = getAdminDb();
    const inputs = await loadContractInputs(db, auth.company_code, auth, validated);
    const plan = buildPlan(inputs, validated, todayKst, { resume_previous: true });
    const lines = formatPreviewLines(plan.lines);

    return NextResponse.json({
      lines,
      warnings: plan.warnings,
      can_confirm: plan.can_confirm,
      plan_hash: plan.plan_hash,
    }, { status: 200 });
  } catch (error) {
    return contractError(error);
  }
}
