import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { HQ_BRANCH_UID } from './branchScope';
import { isHqBranch } from './isHqBranch';

// 지점 마스터(서버 전용): Companies/{cc}/Branches/{uid} — 이름은 바뀌어도 uid 는 불변.
// 본사는 문서 ID 'HQ'(is_hq), 사용자 branch_uid 로는 null 로 표현한다.

export interface BranchRef {
  uid: string | null; // null = 본사
  name: string;
}

export const HQ_NAME = '본사';

export const branchesCol = (db: Firestore, cc: string) =>
  db.collection('Companies').doc(cc).collection('Branches');

/** 본사 마스터 문서가 없으면 만든다(멱등, 자체 트랜잭션) */
export async function ensureHqBranch(db: Firestore, cc: string): Promise<void> {
  const ref = branchesCol(db, cc).doc(HQ_BRANCH_UID);
  await db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    if (!snap.exists) t.set(ref, { name: HQ_NAME, status: 'ACTIVE', is_hq: true, created_at: new Date() });
  });
}

type Reader = Firestore | Transaction;

async function runQuery(reader: Reader, db: Firestore, cc: string, name: string) {
  const q = branchesCol(db, cc).where('name', '==', name);
  // Firestore 는 collection() 이 있고 Transaction 은 없다(트랜잭션 안이면 t.get 으로 읽어야 순서 규칙이 지켜진다)
  const snap: any = 'collection' in reader ? await q.get() : await (reader as Transaction).get(q);
  return snap.docs as Array<{ id: string; ref: any; data: () => any }>;
}

/** 이름으로 지점 찾기(삭제된 지점 제외). 본사 별칭이면 본사. 없으면 null */
export async function findBranchByName(reader: Reader, db: Firestore, cc: string, rawName: unknown): Promise<BranchRef | null> {
  if (typeof rawName !== 'string' || !rawName.trim()) return null;
  const name = rawName.trim();
  if (isHqBranch(name)) return { uid: null, name: HQ_NAME };
  const docs = await runQuery(reader, db, cc, name);
  const hit = docs.find((d) => d.data()?.status !== 'DELETED' && !d.data()?.is_hq);
  return hit ? { uid: hit.id, name: String(hit.data().name) } : null;
}

/** uid 우선, 없으면 이름으로 해석. 못 찾으면 null(호출부가 400·409 결정) */
export async function resolveBranchRef(
  db: Firestore,
  cc: string,
  input: { branch_uid?: unknown; branch_name?: unknown }
): Promise<BranchRef | null> {
  const uid = typeof input.branch_uid === 'string' ? input.branch_uid.trim() : '';
  if (uid) {
    if (uid === HQ_BRANCH_UID) return { uid: null, name: HQ_NAME };
    const snap = await branchesCol(db, cc).doc(uid).get();
    const d = snap.exists ? snap.data() : null;
    if (!d || d.status === 'DELETED') return null;
    return d.is_hq ? { uid: null, name: HQ_NAME } : { uid, name: String(d.name) };
  }
  return findBranchByName(db, db, cc, input.branch_name);
}

/** ACTIVE 지점 목록(본사 제외) — GET 응답 branch_list 용 */
export async function listActiveBranches(db: Firestore, cc: string): Promise<Array<{ uid: string; name: string }>> {
  const snap = await branchesCol(db, cc).get();
  return snap.docs
    .filter((d: any) => d.data()?.status !== 'DELETED' && !d.data()?.is_hq)
    .map((d: any) => ({ uid: d.id, name: String(d.data().name) }))
    .sort((a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name));
}
