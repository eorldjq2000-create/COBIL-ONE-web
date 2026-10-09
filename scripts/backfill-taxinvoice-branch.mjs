import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { initializeApp, cert, getApps, getApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

// 원본 위치: src/lib/branch/branchScope.ts:10
export function normalizeBranchValue(v) {
  if (typeof v !== 'string') return null;
  const trimmed = v.trim();
  if (trimmed === '') return null;
  const lower = trimmed.toLowerCase();
  if (lower === 'common' || trimmed === '공용' || trimmed === '공통') return '공통';
  return trimmed;
}

// 원본 위치: src/lib/branch/isHqBranch.ts:8
const HQ_NAMES = new Set(['hq', '본사', 'headquarters', 'headquarter']);
export function isHqBranch(val) {
  if (!val || typeof val !== 'string') return false;
  const trimmed = val.trim().toLowerCase();
  return HQ_NAMES.has(trimmed);
}

// 원본 위치: src/lib/branch/docBranch.ts:53
export function actorBranchUid(user) {
  if (user === undefined || user === null) return 'HQ';
  const raw = typeof user === 'object' && user !== null ? user.branch_uid : user;
  const norm = normalizeBranchValue(raw);
  if (!norm || norm === 'HQ' || norm === '공통' || isHqBranch(norm)) return 'HQ';
  return norm;
}

// D31 복원 판정 순수 함수
export function resolveInvoiceBranch({ invoice: _invoice, journal, profile }) {
  // ① journal_id 의 JournalEntries branch_uid
  const jBranch = journal ? normalizeBranchValue(journal.branch_uid) : null;
  if (jBranch && jBranch !== '') {
    return { branch_uid: jBranch, restored_by: 'journal' };
  }

  // ② created_by 사용자 프로필로 actorBranchUid
  const pBranch = actorBranchUid(profile);
  if (pBranch && pBranch !== 'HQ') {
    return { branch_uid: pBranch, restored_by: 'profile' };
  }

  // ③ 둘 다 안 되면 'HQ'
  return { branch_uid: 'HQ', restored_by: 'hq' };
}

export function runSelfTest() {
  // Case 1: ① journal 有
  const c1 = resolveInvoiceBranch({ invoice: {}, journal: { branch_uid: 'B1' }, profile: { branch_uid: 'B2' } });
  assert.deepStrictEqual(c1, { branch_uid: 'B1', restored_by: 'journal' });

  // Case 2: ② profile 有
  const c2 = resolveInvoiceBranch({ invoice: {}, journal: null, profile: { branch_uid: 'B2' } });
  assert.deepStrictEqual(c2, { branch_uid: 'B2', restored_by: 'profile' });

  // Case 3: ③ 둘 다 안 됨
  const c3 = resolveInvoiceBranch({ invoice: {}, journal: null, profile: null });
  assert.deepStrictEqual(c3, { branch_uid: 'HQ', restored_by: 'hq' });

  // Case 4: 전표는 있는데 branch_uid 없음 -> profile 폴백
  const c4 = resolveInvoiceBranch({ invoice: {}, journal: { branch_uid: null }, profile: { branch_uid: 'B2' } });
  assert.deepStrictEqual(c4, { branch_uid: 'B2', restored_by: 'profile' });

  // Case 5: 전표 branch_uid 없고 프로필 삭제됨 -> HQ 폴백
  const c5 = resolveInvoiceBranch({ invoice: {}, journal: { branch_uid: null }, profile: null });
  assert.deepStrictEqual(c5, { branch_uid: 'HQ', restored_by: 'hq' });

  console.log('PASS: all self-test assertions succeeded');
}

function initAdmin() {
  dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
  const rawKey = process.env.FIREBASE_PRIVATE_KEY;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

  let privateKey;
  if (rawKey) {
    if (!rawKey.includes('BEGIN PRIVATE KEY') && rawKey.length > 20) {
      try {
        const decoded = Buffer.from(rawKey, 'base64').toString('utf8');
        if (decoded.includes('BEGIN PRIVATE KEY')) privateKey = decoded;
      } catch { /* ignore */ }
    }
    if (!privateKey) privateKey = rawKey.replace(/\\n/g, '\n').replace(/^"(.*)"$/, '$1');
  }

  if (!privateKey || privateKey.includes('YOUR-PRIVATE-KEY') || !clientEmail || !projectId) {
    console.error('자격증명 없음: FIREBASE_PRIVATE_KEY, FIREBASE_CLIENT_EMAIL 또는 FIREBASE_PROJECT_ID 필요');
    process.exit(1);
  }

  try {
    const app = getApps().length > 0 ? getApp() : initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
    return getFirestore(app);
  } catch (err) {
    console.error('Firebase Admin 초기화 실패', err?.message || err);
    process.exit(1);
  }
}

async function runBackfill(company, isApply, outPath) {
  const db = initAdmin();
  const invoicesSnap = await db.collection(`Companies/${company}/TaxInvoices`).get();

  let countJournal = 0, countProfile = 0, countHq = 0;
  const hqDocIds = [];
  const updates = [];

  for (const doc of invoicesSnap.docs) {
    const data = doc.data();
    if (data.branch_uid !== undefined && data.branch_uid !== null && data.branch_uid !== '') {
      continue;
    }

    let journal = null;
    if (data.journal_id) {
      const jSnap = await db.collection(`Companies/${company}/JournalEntries`).doc(data.journal_id).get();
      if (jSnap.exists) journal = jSnap.data();
    }

    let profile = null;
    if (data.created_by) {
      const uSnap = await db.collection('Users').doc(data.created_by).get();
      if (uSnap.exists) profile = uSnap.data();
    }

    const { branch_uid, restored_by } = resolveInvoiceBranch({ invoice: data, journal, profile });
    if (restored_by === 'journal') countJournal++;
    else if (restored_by === 'profile') countProfile++;
    else {
      countHq++;
      hqDocIds.push(doc.id);
    }

    updates.push({
      ref: doc.ref,
      patch: { branch_uid, branch_uid_restored_by: restored_by },
    });
  }

  fs.writeFileSync(outPath, hqDocIds.join('\n'), 'utf8');
  console.log(`[백필 대상] 총 ${updates.length}건 | ① journal: ${countJournal} | ② profile: ${countProfile} | ③ hq: ${countHq}`);
  console.log(`[HQ 목록 파일 저장] ${outPath} (${hqDocIds.length}건)`);

  if (!isApply) {
    console.log(`RESULT company=${company} mode=dry-run total=${updates.length} journal=${countJournal} profile=${countProfile} hq=${countHq}`);
    return;
  }

  console.log(`적용 모드: ${updates.length}건 일괄 업데이트 시작 (400건 단위 batch)...`);
  for (let i = 0; i < updates.length; i += 400) {
    const batch = db.batch();
    for (const item of updates.slice(i, i + 400)) {
      batch.update(item.ref, {
        ...item.patch,
        backfilled_at: FieldValue.serverTimestamp(),
        backfill_tag: 'TI-S1',
      });
    }
    await batch.commit();
  }

  console.log(`RESULT company=${company} mode=apply total=${updates.length} journal=${countJournal} profile=${countProfile} hq=${countHq}`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    runSelfTest();
    return;
  }

  const cIdx = args.indexOf('--company');
  const company = cIdx !== -1 && args[cIdx + 1] ? args[cIdx + 1] : null;
  if (!company) {
    console.error('사용법: node scripts/backfill-taxinvoice-branch.mjs --company <cc> [--apply] [--out <파일>] [--self-test]');
    process.exit(2);
  }

  const oIdx = args.indexOf('--out');
  const outPath = oIdx !== -1 && args[oIdx + 1] ? args[oIdx + 1] : 'backfill-taxinvoice-hq.txt';
  await runBackfill(company, args.includes('--apply'), outPath);
}

if (process.argv[1] && process.argv[1].endsWith('backfill-taxinvoice-branch.mjs')) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
