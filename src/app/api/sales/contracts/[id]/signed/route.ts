import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { toKstDateString } from '@/lib/kst';
import { isValidDateString } from '@/lib/sales/clientPrice';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { authorizeContract, contractError } from '../../_auth';

const signedBodySchema = z.object({
  signed_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
}).strict();

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const auth = await authorizeContract(req, 'W');
    if (auth instanceof NextResponse) return auth;

    const { id } = await Promise.resolve(context.params);
    if (!id || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
      return NextResponse.json({ error: '계약을 찾을 수 없습니다.', code: 'CONTRACT_NOT_FOUND' }, { status: 404 });
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = signedBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: '서명일 형식이 올바르지 않습니다.', code: 'INVALID_SIGNED_DATE' }, { status: 400 });
    }

    const { signed_on } = parsed.data;
    const todayKst = toKstDateString();
    if (signed_on !== null) {
      if (!isValidDateString(signed_on) || signed_on > todayKst) {
        return NextResponse.json({ error: '서명일은 오늘 이전이어야 합니다.', code: 'INVALID_SIGNED_DATE' }, { status: 400 });
      }
    }

    const db = getAdminDb();
    const cc = auth.company_code;
    const contractRef = db.collection('Companies').doc(cc).collection('SalesContracts').doc(id);
    const contractSnap = await contractRef.get();
    if (!contractSnap.exists) {
      return NextResponse.json({ error: '계약을 찾을 수 없습니다.', code: 'CONTRACT_NOT_FOUND' }, { status: 404 });
    }

    const switchOn = await readBranchSwitch(db, cc);
    const contractData = contractSnap.data() as Record<string, any>;
    if (!canSeeDoc(auth.userData, switchOn, contractData, auth.uid)) {
      return NextResponse.json({ error: '지점 권한이 없습니다.', code: 'CONTRACT_FORBIDDEN' }, { status: 403 });
    }

    await contractRef.update({
      signed_on,
      signed_recorded_by: auth.uid,
      signed_recorded_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({ success: true, signed_on }, { status: 200 });
  } catch (error) {
    return contractError(error);
  }
}
