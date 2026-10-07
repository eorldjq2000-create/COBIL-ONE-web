import { db } from '@/lib/firebaseAdmin';
import { assertMonthOpen, assertStrictKstDate } from '@/lib/finance/monthLock';
import { resolveEntryStatus, type PostingMode } from '@/lib/finance/postingMode';
import {
  TEMPLATE_DIRECTION, buildBankCollectionJournal, buildBankCollectionLedger, buildBankPaymentPayable,
  buildExpenseFromBankJournal, buildSupplierPaymentJournal, isExpenseAccount, type BankTemplate,
} from '@/services/finance/bankJournalTemplates';
import { txDateYmd, txSignedAmount, type BankTxLike } from '@/services/finance/bankReconcile';
import { BankApiError, companyRef } from './bankApi';
import { docBranchUid, isIsolatedCollection, actorBranchUid, resolveActorBranchUid } from '@/lib/branch/docBranch';

export interface BankJournalInput {
  template: BankTemplate; client_id?: string; supplier_id?: string; counter_account?: string;
  account_code?: '251' | '253'; memo?: string; date?: string;
}

const fail = (s: number, code: string, msg: string) => new BankApiError(s, code, msg);

/** 금액·날짜는 거래 문서의 서버값. 본문 금액은 읽지 않는다. 읽기는 모두 쓰기 앞에서 끝낸다 */
export async function createJournalFromBank(p: {
  cc: string; txId: string; uid: string; branchId: string; postingMode: PostingMode; input: BankJournalInput;
  actor?: unknown;
}) {
  const { input } = p;
  const co = companyRef(p.cc);
  const txRef = co.collection('BankTransactions').doc(p.txId);
  const jRef = co.collection('JournalEntries').doc();
  const partyId = input.template === 'COLLECTION' ? input.client_id : input.template === 'SUPPLIER_PAYMENT' ? input.supplier_id : null;
  const actorBranch = p.actor
    ? actorBranchUid(p.actor)
    : (p.branchId ? actorBranchUid(p.branchId) : await resolveActorBranchUid(db, p.cc, p.uid));
  return db.runTransaction(async (t: FirebaseFirestore.Transaction) => {
    const txSnap = await t.get(txRef);
    if (!txSnap.exists) throw fail(404, 'NOT_FOUND', '거래를 찾을 수 없습니다.');
    const tx = { id: p.txId, ...txSnap.data() } as BankTxLike;
    if (tx.journal_id) throw fail(409, 'ALREADY_MATCHED', '이미 전표와 연결된 거래입니다.');
    if (!tx.accountId) throw fail(400, 'BANK_ACCOUNT_UNKNOWN', '계좌가 지정되지 않은 거래입니다.');
    const signed = txSignedAmount(tx);
    if (signed === null) throw fail(400, 'INVALID_INPUT', '거래 금액이 올바르지 않습니다.');
    if (tx.type !== TEMPLATE_DIRECTION[input.template]) throw fail(400, 'TEMPLATE_DIRECTION_MISMATCH', '거래 방향과 맞지 않는 템플릿입니다.');
    let date = txDateYmd(tx);
    if (!date) {
      if (!input.date) throw fail(400, 'BANK_DATE_UNKNOWN', '거래일을 알 수 없습니다. 날짜를 입력하세요.');
      assertStrictKstDate(input.date);
      date = input.date;
    }
    let partyName = '';
    if (input.template !== 'EXPENSE') {
      if (!partyId) throw fail(400, 'CLIENT_ID_REQUIRED', '거래처를 지정하세요.');
      const party = await t.get(co.collection('Clients').doc(partyId));
      if (!party.exists) throw fail(404, 'NOT_FOUND', '거래처를 찾을 수 없습니다.');
      partyName = String(party.data()?.client_name || '');
    } else if (!input.counter_account || !isExpenseAccount(input.counter_account)) {
      throw fail(400, 'INVALID_COUNTER_ACCOUNT', '비용 계정(8xx)을 선택하세요.');
    }
    await assertMonthOpen(db, p.cc, date, t);

    const amount = Math.abs(signed), at = new Date().toISOString();
    const status = resolveEntryStatus(p.postingMode, 'MANUAL');
    const base = { txId: p.txId, amount, date, status, uid: p.uid, bankAccountId: tx.accountId!, memo: input.memo };
    let entry, ledger: { id: string; data: Record<string, unknown> } | null = null, ledgerCol: string | null = null;
    if (input.template === 'COLLECTION') {
      const w = { ...base, clientId: partyId!, clientName: partyName, journalId: jRef.id, branchId: p.branchId };
      entry = buildBankCollectionJournal(w);
      ledger = buildBankCollectionLedger(w);
      ledgerCol = 'clientReceivables';
    } else if (input.template === 'SUPPLIER_PAYMENT') {
      const accountCode = input.account_code ?? '251';
      entry = buildSupplierPaymentJournal({ ...base, supplierId: partyId!, supplierName: partyName, accountCode });
      ledger = buildBankPaymentPayable({
        ...base, supplierId: partyId!, supplierName: partyName, accountCode, journalId: jRef.id, branchId: p.branchId,
      });
      ledgerCol = 'supplierPayables';
    } else {
      entry = buildExpenseFromBankJournal({ ...base, counterAccount: input.counter_account! });
    }
    if (!entry) throw fail(400, 'INVALID_INPUT', '전표를 만들 수 없습니다.');
    const branch_uid = docBranchUid({ actor: actorBranch, source: txSnap.data() });
    t.set(jRef, { ...entry, id: jRef.id, company_code: p.cc, updated_at: at, version: 1, branch_uid });
    if (ledger && ledgerCol) {
      t.set(co.collection(ledgerCol).doc(ledger.id), isIsolatedCollection(ledgerCol) ? { ...ledger.data, branch_uid } : ledger.data);
    }
    t.set(co.collection('BankJournalLinks').doc(jRef.id), { bank_tx_id: p.txId, matched_at: at, matched_by: p.uid });
    // DRAFT 는 확정 전이라 대사 완료로 치지 않는다(REVIEW #4). 확정 뒤 같은 전표로 match 를 다시 호출하면 완료된다
    t.update(txRef, {
      journal_id: jRef.id, reconcile_status: status === 'DRAFT' ? 'PENDING_POSTING' : 'MATCHED', match_kind: 'CREATED',
      matched_at: at, matched_by: p.uid, match_reason: input.memo ?? '', date_diff_days: 0,
      journal_template: input.template, ledger_id: ledger?.id ?? null, ledger_col: ledgerCol,
    });
    return { journalId: jRef.id, status, reconcileStatus: status === 'DRAFT' ? 'PENDING_POSTING' : 'MATCHED' };
  });
}
