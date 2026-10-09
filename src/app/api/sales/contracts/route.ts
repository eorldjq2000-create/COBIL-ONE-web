import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { toKstDateString } from '@/lib/kst';
import { authorizeContract, contractError } from './_auth';
import { validateContractRequest } from '@/services/sales/salesContractLoad';
import { confirmContract } from '@/services/sales/salesContract';

export async function POST(req: NextRequest) {
  try {
    const idempKey = req.headers.get('idempotency-key') || req.headers.get('Idempotency-Key');
    if (!idempKey || !/^[a-zA-Z0-9_-]{8,128}$/.test(idempKey)) {
      return NextResponse.json({
        error: 'Idempotency-Key 헤더가 필요합니다 (8~128자 영숫자·_-).',
        code: 'IDEMPOTENCY_KEY_REQUIRED',
      }, { status: 400 });
    }

    const auth = await authorizeContract(req, 'W');
    if (auth instanceof NextResponse) return auth;

    const body = await req.json().catch(() => null);
    const todayKst = toKstDateString();
    const validated = validateContractRequest(body, 'confirm', todayKst);

    const db = getAdminDb();
    const result = await confirmContract(db, auth, validated, idempKey, todayKst);

    return NextResponse.json({
      contract_id: result.contract_id,
      contract_no: result.contract_no,
      warnings: result.warnings,
    }, { status: result.status });
  } catch (error) {
    return contractError(error);
  }
}
