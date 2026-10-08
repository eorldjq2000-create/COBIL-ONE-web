import { NextRequest, NextResponse } from 'next/server';
import {
  CANDIDATE_QUERY_LIMIT, MATCH_DATE_WINDOW_DAYS, classifyJournal, rankCandidates, shiftYmd, txDateYmd, txSignedAmount,
  type BankTxLike, type Candidate, type JournalLike,
} from '@/services/finance/bankReconcile';
import { BankApiError, authorize, companyRef, failure, safeId } from '../../bankApi';
import { branchScope } from '@/lib/branch/branchScope';
import { readBranchSwitch, filterByScope } from '@/lib/branch/serverScope';
import { db } from '@/lib/firebaseAdmin';

/**
 * 후보 조회. 새 복합 인덱스 없이 ① reconcile_amount_key 등호 단일 조건 ② date 단일 필드 범위(레거시 전표)만 쓰고
 * 계좌·상태·링크는 메모리에서 거른다. 상한 도달 시 truncated:true(REVIEW #15)
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorize(req, 'view');
    if (!auth.ok) return auth.res;
    const txId = safeId((await params).id);
    const co = companyRef(auth.cc);
    const txSnap = await co.collection('BankTransactions').doc(txId).get();
    if (!txSnap.exists) throw new BankApiError(404, 'NOT_FOUND', '거래를 찾을 수 없습니다.');
    const tx = { id: txId, ...txSnap.data() } as BankTxLike;
    const signed = txSignedAmount(tx), ymd = txDateYmd(tx);
    const wide = req.nextUrl.searchParams.get('wide') === '1';
    const empty = { candidates: [], manualCandidates: [], suggested: false, ambiguous: false, truncated: false };
    if (!tx.accountId || signed === null) return NextResponse.json({ success: true, ...empty, dateUnknown: !ymd });

    const switchOn = await readBranchSwitch(db, auth.cc);
    const scope = branchScope(auth.userData, switchOn);

    const je = co.collection('JournalEntries');
    const keySnap = await je.where('reconcile_amount_key', '==', String(signed)).limit(CANDIDATE_QUERY_LIMIT).get();
    const dateSnap = ymd
      ? await je.where('date', '>=', shiftYmd(ymd, -MATCH_DATE_WINDOW_DAYS)).where('date', '<=', shiftYmd(ymd, MATCH_DATE_WINDOW_DAYS))
        .limit(CANDIDATE_QUERY_LIMIT).get()
      : null;
    const found: Candidate[] = [];
    const add = (docs: JournalLike[], windowed: boolean) => {
      for (const d of docs) {
        const c = classifyJournal(d, tx, windowed);
        if (c) found.push(c);
      }
    };
    const keyDocs = filterByScope(
      keySnap.docs.map((d) => ({ ...d.data(), id: d.id } as JournalLike)),
      scope
    );
    add(keyDocs, !wide);
    if (dateSnap) {
      const dateDocs = filterByScope(
        dateSnap.docs.map((d) => ({ ...d.data(), id: d.id } as JournalLike)),
        scope
      );
      add(dateDocs, true);
    }
    const links = await Promise.all(found.map((c) => co.collection('BankJournalLinks').doc(c.id).get()));
    const free = found.filter((_, i) => !links[i].exists);
    return NextResponse.json({
      success: true, ...rankCandidates(free), dateUnknown: !ymd,
      truncated: keySnap.size >= CANDIDATE_QUERY_LIMIT || (dateSnap?.size ?? 0) >= CANDIDATE_QUERY_LIMIT,
    });
  } catch (e) {
    return failure(e);
  }
}
