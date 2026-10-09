import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { toKstDateString } from '@/lib/kst';
import { authorizeContract, contractError } from '../../_auth';
import { terminateContract } from '@/services/sales/salesContractTerminate';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> | { id: string } }
) {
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

    const { id } = await Promise.resolve(context.params);
    if (!id || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
      return NextResponse.json({ error: '계약을 찾을 수 없습니다.', code: 'CONTRACT_NOT_FOUND' }, { status: 404 });
    }

    const body = await req.json().catch(() => null);
    const db = getAdminDb();
    const todayKst = toKstDateString();

    const result = await terminateContract(db, auth, id, body, idempKey, todayKst);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return contractError(error);
  }
}
