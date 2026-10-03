import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { authorize, failure, safeId } from '../../bankApi';
import { unmatchBankTransaction } from '../../matchOps';

const Body = z.object({ reason: z.string().trim().min(1, '해제 사유를 입력하세요.').max(200) });

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorize(req, 'write');
    if (!auth.ok) return auth.res;
    const body = Body.parse(await req.json().catch(() => null));
    const uname = String(auth.userData.displayName || auth.userData.email || '시스템');
    const r = await unmatchBankTransaction({
      cc: auth.cc, txId: safeId((await params).id), uid: auth.uid, reason: body.reason, uname,
    });
    return NextResponse.json({ success: true, ...r });
  } catch (e) {
    return failure(e);
  }
}
