import { NextRequest, NextResponse } from 'next/server';
import { BANK_TX_PAGE_SIZE } from '@/services/finance/bankReconcile';
import { authorize, companyRef, failure } from './bankApi';

const STATUSES = ['UNMATCHED', 'MATCHED', 'ALL'];

/** 계좌별 거래 목록(문서 id 커서 100건). 상태 필터는 메모리에서 — 새 복합 인덱스를 쓰지 않는다 */
export async function GET(req: NextRequest) {
  try {
    const auth = await authorize(req, 'view');
    if (!auth.ok) return auth.res;
    const sp = req.nextUrl.searchParams;
    const accountId = sp.get('account_id') || '';
    const status = sp.get('status') || 'ALL';
    const cursor = sp.get('cursor') || '';
    if (!accountId || accountId.includes('/') || !STATUSES.includes(status) || cursor.includes('/')) {
      return NextResponse.json({ error: 'account_id 와 status 를 확인하세요.', code: 'INVALID_INPUT' }, { status: 400 });
    }
    let q: FirebaseFirestore.Query = companyRef(auth.cc).collection('BankTransactions')
      .where('accountId', '==', accountId).orderBy('__name__');
    if (cursor) q = q.startAfter(cursor);
    const snap = await q.limit(BANK_TX_PAGE_SIZE).get();
    const rows = snap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id, date_ymd: x.date_ymd ?? null, date: x.date ?? null, summary: x.summary ?? '', amount: Number(x.amount) || 0,
        type: x.type ?? '', reconcile_status: x.reconcile_status ?? null, journal_id: x.journal_id ?? null,
        match_kind: x.match_kind ?? null, matched_at: x.matched_at ?? null,
      };
    }).filter((r) => status === 'ALL' || (status === 'MATCHED') === (r.reconcile_status === 'MATCHED'));
    const last = snap.docs[snap.docs.length - 1];
    return NextResponse.json({
      success: true, transactions: rows, nextCursor: snap.size >= BANK_TX_PAGE_SIZE && last ? last.id : null,
    });
  } catch (e) {
    return failure(e);
  }
}
