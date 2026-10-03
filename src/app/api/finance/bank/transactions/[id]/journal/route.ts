import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/firebaseAdmin';
import { getPostingMode } from '@/lib/finance/postingMode';
import { authorize, failure, safeId } from '../../bankApi';
import { createJournalFromBank } from '../../journalOps';

// 금액·회사 필드는 스키마에 없어 버려진다 — 서버는 거래 문서의 값만 쓴다
const Body = z.object({
  template: z.enum(['COLLECTION', 'SUPPLIER_PAYMENT', 'EXPENSE']),
  client_id: z.string().max(300).optional(), supplier_id: z.string().max(300).optional(),
  counter_account: z.string().max(10).optional(), account_code: z.enum(['251', '253']).optional(),
  memo: z.string().trim().max(200).optional(), date: z.string().max(10).optional(),
});

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorize(req, 'write');
    if (!auth.ok) return auth.res;
    const input = Body.parse(await req.json().catch(() => null));
    const r = await createJournalFromBank({
      cc: auth.cc, txId: safeId((await params).id), uid: auth.uid, branchId: String(auth.userData.branch || ''),
      postingMode: await getPostingMode(db, auth.cc), input,
    });
    return NextResponse.json({ success: true, ...r }, { status: 201 });
  } catch (e) {
    return failure(e);
  }
}
