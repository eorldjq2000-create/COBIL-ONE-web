// 분개 전표 등록 트랜잭션 본문 (route.ts 에서 분리, 읽기→쓰기 순서·필드 그대로)
// 순서: 멱등 키 읽기 → 회계 월 마감 검사(읽기) → 전표 set + 감사로그(건별) → 멱등 키 set
import { FieldValue } from 'firebase-admin/firestore';
import { logAuditAction } from '@/utils/auditLogger';
import { assertMonthOpen } from '@/lib/finance/monthLock';
import { docBranchUid } from '@/lib/branch/docBranch';
import type { AppUserData } from '@/lib/api-auth';

export interface JournalTxInput {
  cc: string;
  uid: string;
  userData: AppUserData;
  idempotencyRef: FirebaseFirestore.DocumentReference;
  body: any;
  entriesToCheck: any[];
  resolvedStatus: string;
}

export interface JournalTxResult {
  success: boolean;
  count: number;
  ids: string[];
  isArray: boolean;
}

export async function runJournalEntryTransaction(
  db: FirebaseFirestore.Firestore,
  input: JournalTxInput,
): Promise<JournalTxResult> {
  const { cc, uid, userData, idempotencyRef, body, entriesToCheck, resolvedStatus } = input;
  return db.runTransaction(async (transaction) => {
    // 1. 중복 요청 확인
    const ikeyDoc = await transaction.get(idempotencyRef);
    if (ikeyDoc.exists) {
      const data = ikeyDoc.data();
      throw new Error(JSON.stringify({
        message: 'Already processed (idempotency hit)',
        ids: data?.ids || [],
        isArray: data?.isArray || false
      }));
    }

    // 회계 월 마감 잠금 검사
    for (const entry of entriesToCheck) {
      if (entry.date) {
        await assertMonthOpen(db, cc, entry.date, transaction);
      }
    }

    const newIds: string[] = [];

    const branch_uid = docBranchUid({ actor: userData });

    // 단건/일괄 모두 같은 순서(set → id push → 감사로그)로 건별 기록
    const writeEntry = (entry: Record<string, any>) => {
      const newEntryRef = db.collection('Companies').doc(cc).collection('JournalEntries').doc();
      const entryData = {
        ...entry,
        status: resolvedStatus,
        created_at: FieldValue.serverTimestamp(),
        created_by: uid,
        creator_name: userData.name || userData.user_name || '관리자',
        branch_uid,
      };
      transaction.set(newEntryRef, entryData);
      newIds.push(newEntryRef.id);

      logAuditAction(transaction, db, {
        company_code: cc,
        branchCode: userData.branch_code || 'HQ',
        uid,
        name: userData.name || 'Unknown',
        rank: userData.position_name || '사원',
        module: 'JournalEntries',
        action: 'CREATE',
        documentId: newEntryRef.id,
        afterData: entryData,
      });
    };

    if (Array.isArray(body)) {
      // Bulk insert
      body.forEach((entry) => writeEntry(entry));
    } else {
      // Single insert
      writeEntry(body);
    }

    // 2. 키 잠금(등록) - ID가 생성된 후 등록
    transaction.set(idempotencyRef, {
      created_at: FieldValue.serverTimestamp(),
      api: 'journal-entries',
      uid,
      ids: newIds,
      isArray: Array.isArray(body)
    });

    return { success: true, count: newIds.length, ids: newIds, isArray: Array.isArray(body) };
  });
}
