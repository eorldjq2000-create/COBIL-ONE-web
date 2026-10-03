import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { authorize, failure, safeId } from '../../bankApi';
import { matchBankTransaction } from '../../matchOps';

const Body = z.object({ journalId: z.string().min(1).max(300), reason: z.string().trim().max(200).optional() });

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorize(req, 'write');
    if (!auth.ok) return auth.res;
    const body = Body.parse(await req.json().catch(() => null));
    const r = await matchBankTransaction({
      cc: auth.cc, txId: safeId((await params).id), journalId: safeId(body.journalId), uid: auth.uid, reason: body.reason ?? '',
    });
    return NextResponse.json({ success: true, ...r });
  } catch (e) {
    return failure(e);
  }
}
