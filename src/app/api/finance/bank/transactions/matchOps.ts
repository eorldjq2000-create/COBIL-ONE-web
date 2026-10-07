import { db } from '@/lib/firebaseAdmin';
import { assertMonthOpen } from '@/lib/finance/monthLock';
import { buildReversalEntry, type ReversalOriginalEntry } from '@/lib/finance/reversal';
import { toKstDateString } from '@/lib/kst';
import { buildLedgerReversal } from '@/services/finance/bankJournalTemplates';
import {
  isConfirmedJournal, journalBankAccount, journalBankNet, txDateYmd, txSignedAmount, diffDays,
  type BankTxLike, type JournalLike,
} from '@/services/finance/bankReconcile';
import { BankApiError, companyRef } from './bankApi';
import { docBranchUid, isIsolatedCollection } from '@/lib/branch/docBranch';

const fail = (s: number, code: string, msg: string) => new BankApiError(s, code, msg);
const CLEARED = {
  journal_id: null, reconcile_status: null, match_kind: null, matched_at: null, matched_by: null, match_reason: null,
  date_diff_days: null, journal_template: null, ledger_id: null, ledger_col: null,
};

/** 기존 확정 전표에 거래를 연결한다. 월 마감과 무관(전표 불변) — 사유·실행자는 거래에 남긴다(REVIEW #12) */
export async function matchBankTransaction(p: { cc: string; txId: string; journalId: string; uid: string; reason: string }) {
  const co = companyRef(p.cc);
  const txRef = co.collection('BankTransactions').doc(p.txId);
  const jRef = co.collection('JournalEntries').doc(p.journalId);
  const lRef = co.collection('BankJournalLinks').doc(p.journalId);
  return db.runTransaction(async (t: FirebaseFirestore.Transaction) => {
    const txSnap = await t.get(txRef), jSnap = await t.get(jRef), lSnap = await t.get(lRef);
    if (!txSnap.exists) throw fail(404, 'NOT_FOUND', '거래를 찾을 수 없습니다.');
    if (!jSnap.exists) throw fail(404, 'NOT_FOUND', '전표를 찾을 수 없습니다.');
    const tx = { id: p.txId, ...txSnap.data() } as BankTxLike;
    const j = { id: p.journalId, ...jSnap.data() } as JournalLike;
    const at = new Date().toISOString();
    if (!tx.accountId) throw fail(400, 'BANK_ACCOUNT_UNKNOWN', '계좌가 지정되지 않은 거래는 대사할 수 없습니다.');
    if (tx.journal_id) {
      if (tx.journal_id !== p.journalId) throw fail(409, 'ALREADY_MATCHED', '이미 다른 전표와 대사된 거래입니다.');
      if (tx.reconcile_status === 'MATCHED') return { idempotent: true };
      if (!isConfirmedJournal(j)) throw fail(409, 'JOURNAL_NOT_POSTED', '전표가 아직 확정되지 않았습니다.');
      t.update(txRef, { reconcile_status: 'MATCHED', matched_at: at, matched_by: p.uid });
      return { idempotent: false };
    }
    if (lSnap.exists && lSnap.data()?.bank_tx_id !== p.txId) throw fail(409, 'JOURNAL_ALREADY_MATCHED', '이미 다른 거래에 연결된 전표입니다.');
    if (!isConfirmedJournal(j)) throw fail(409, 'JOURNAL_NOT_POSTED', '확정된 전표만 대사할 수 있습니다.');
    if (journalBankNet(j.lines) !== txSignedAmount(tx)) throw fail(400, 'MATCH_AMOUNT_MISMATCH', '전표의 보통예금 순액이 거래와 다릅니다.');
    const acct = journalBankAccount(j.lines);
    if (acct && acct !== tx.accountId) throw fail(400, 'MATCH_ACCOUNT_MISMATCH', '다른 계좌의 전표입니다.');
    const ymd = txDateYmd(tx);
    t.update(txRef, {
      journal_id: p.journalId, reconcile_status: 'MATCHED', match_kind: 'LINKED', matched_at: at, matched_by: p.uid,
      match_reason: p.reason, date_diff_days: ymd && j.date ? diffDays(ymd, j.date) : null,
    });
    t.set(lRef, { bank_tx_id: p.txId, matched_at: at, matched_by: p.uid });
    return { idempotent: false };
  });
}

/**
 * 해제. LINKED 는 연결만 푼다. CREATED 는 단독 해제 금지 — 원 전표 역분개(DRAFT 면 반려) + 원장 취소 항목을
 * 같은 트랜잭션에서 끝낸 뒤에만 미매칭으로 돌린다(REVIEW #11). 읽기는 모두 쓰기 앞에서 끝낸다.
 */
export async function unmatchBankTransaction(p: { cc: string; txId: string; uid: string; reason: string; uname: string }) {
  const co = companyRef(p.cc);
  const txRef = co.collection('BankTransactions').doc(p.txId);
  return db.runTransaction(async (t: FirebaseFirestore.Transaction) => {
    const txSnap = await t.get(txRef);
    if (!txSnap.exists) throw fail(404, 'NOT_FOUND', '거래를 찾을 수 없습니다.');
    const tx = txSnap.data() as Record<string, unknown>;
    const jid = typeof tx.journal_id === 'string' ? tx.journal_id : null;
    if (!jid) return { idempotent: true };
    const at = new Date().toISOString();
    const audit = { last_unmatch_reason: p.reason, last_unmatched_by: p.uid, last_unmatched_at: at, last_unmatched_journal_id: jid };
    const lRef = co.collection('BankJournalLinks').doc(jid);
    if (tx.match_kind !== 'CREATED') {
      t.delete(lRef);
      t.update(txRef, { ...CLEARED, ...audit });
      return { idempotent: false, reversed: false };
    }
    const jRef = co.collection('JournalEntries').doc(jid);
    const ledgerId = typeof tx.ledger_id === 'string' ? tx.ledger_id : null;
    const ledgerCol = typeof tx.ledger_col === 'string' ? tx.ledger_col : null;
    const gRef = ledgerId && ledgerCol ? co.collection(ledgerCol).doc(ledgerId) : null;
    const rRef = gRef && ledgerCol ? co.collection(ledgerCol).doc(ledgerId!.replace('_', 'REV_')) : null;
    const jSnap = await t.get(jRef);
    const gSnap = gRef ? await t.get(gRef) : null;
    const rSnap = rRef ? await t.get(rRef) : null;
    const j = jSnap.exists ? ({ id: jid, ...jSnap.data() } as JournalLike & ReversalOriginalEntry) : null;
    const reverseJournal = !!j && isConfirmedJournal(j);
    const cancelLedger = !!gSnap?.exists && !rSnap?.exists;
    if (cancelLedger && Number(gSnap!.data()?.allocated_amount) > 0) {
      throw fail(409, 'LEDGER_ALLOCATED', '반제된 원장 항목이 있어 해제할 수 없습니다. 반제를 먼저 해제하세요.');
    }
    const today = toKstDateString();
    if (reverseJournal) await assertMonthOpen(db, p.cc, today, t);
    if (reverseJournal) {
      const revRef = co.collection('JournalEntries').doc();
      const rev = buildReversalEntry(j as ReversalOriginalEntry, { uid: p.uid, date: today, reason: p.reason });
      const branch_uid = docBranchUid({ source: j as { branch_uid?: unknown } });
      t.set(revRef, { ...rev, id: revRef.id, created_at: at, updated_at: at, creator_name: p.uname, company_code: p.cc, version: 1, branch_uid });
      t.update(jRef, { reversed_by: revRef.id, reversed_at: at, reversed_reason: p.reason, updated_at: at });
    } else if (j && j.status === 'DRAFT') {
      t.update(jRef, { status: 'REJECTED', rejected_reason: p.reason, updated_at: at });
    }
    if (cancelLedger && gSnap && gRef && rRef) {
      const rev = buildLedgerReversal(ledgerId!, gSnap.data() as Record<string, unknown>, { uid: p.uid, date: today, reason: p.reason });
      const ledgerBranchUid = docBranchUid({ source: gSnap.data() });
      t.set(rRef, isIsolatedCollection(ledgerCol) ? { ...rev.data, branch_uid: ledgerBranchUid } : rev.data);
    }
    t.delete(lRef);
    t.update(txRef, { ...CLEARED, ...audit });
    return { idempotent: false, reversed: reverseJournal };
  });
}
