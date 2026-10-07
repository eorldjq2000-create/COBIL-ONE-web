import assert from 'node:assert';
import path from 'node:path';
import dotenv from 'dotenv';
import { initializeApp, cert, getApps, getApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

export function parseSafetyStock(val) {
  if (val === undefined || val === null || val === '') return 10;
  const num = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(num) && num >= 0 ? num : 10;
}

export function calculateItemStatus(quantity, safetyStock) {
  const q = typeof quantity === 'number' ? quantity : Number(quantity) || 0;
  if (q <= 0) return '품절';
  if (q < safetyStock) return '부족';
  return '정상';
}

export function parseInitialCost(item) {
  for (const raw of [item.purchase_price, item.cost_price, item.price]) {
    if (raw === undefined || raw === null || raw === '') continue;
    const num = typeof raw === 'number' ? raw : Number(raw);
    if (Number.isFinite(num) && num >= 0) return num;
  }
  return undefined;
}

export function planItemPatch(item) {
  const safety = parseSafetyStock(item.safety_stock ?? item.safety);
  const qty = item.quantity !== undefined ? item.quantity : (item.stock !== undefined ? item.stock : 0);
  const expectedStatus = calculateItemStatus(qty, safety);
  const patch = {};

  if (item.status !== expectedStatus) patch.status = expectedStatus;

  const hasValidAvg = typeof item.moving_average_cost === 'number' && Number.isFinite(item.moving_average_cost);
  if (!hasValidAvg) {
    const initialCost = parseInitialCost(item);
    if (initialCost !== undefined) patch.moving_average_cost = initialCost;
  }

  return Object.keys(patch).length > 0 ? patch : null;
}

export function runSelfTest() {
  assert.strictEqual(calculateItemStatus(0, 10), '품절');
  assert.strictEqual(planItemPatch({ quantity: 0, status: '정상' })?.status, '품절');
  assert.strictEqual(calculateItemStatus(5, 10), '부족');
  assert.strictEqual(planItemPatch({ quantity: 5, safety_stock: 10, status: '정상' })?.status, '부족');
  assert.strictEqual(planItemPatch({ quantity: 15, status: '부족' })?.status, '정상');
  assert.strictEqual(parseSafetyStock('3'), 3);
  assert.strictEqual(planItemPatch({ quantity: 2, safety_stock: '3', status: '정상' })?.status, '부족');
  assert.strictEqual(planItemPatch({ quantity: 3, safety_stock: '3', status: '부족' })?.status, '정상');
  assert.strictEqual(planItemPatch({ quantity: 15, safety_stock: 10, status: '정상', moving_average_cost: 1500 }), null);
  assert.deepStrictEqual(planItemPatch({ quantity: 15, status: '정상', purchase_price: 1200 }), { moving_average_cost: 1200 });
  assert.deepStrictEqual(planItemPatch({ quantity: 15, status: '정상', cost_price: 0 }), { moving_average_cost: 0 });
  const noCostPatch = planItemPatch({ quantity: 0, status: '정상' });
  assert.strictEqual('moving_average_cost' in (noCostPatch ?? {}), false);
  assert.strictEqual(noCostPatch?.status, '품절');
  assert.strictEqual(planItemPatch({ quantity: 15, status: '정상' }), null);
  assert.deepStrictEqual(planItemPatch({ quantity: 15, status: '정상', moving_average_cost: 'NaN', purchase_price: 1200 }), { moving_average_cost: 1200 });
  assert.deepStrictEqual(planItemPatch({ quantity: 15, status: '정상', moving_average_cost: NaN, purchase_price: 1200 }), { moving_average_cost: 1200 });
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
    console.error('자격증명 없음: FIREBASE_PRIVATE_KEY, FIREBASE_CLIENT_EMAIL 또는 FIREBASE_PROJECT_ID 환경변수가 없습니다.');
    process.exit(1);
  }

  try {
    const app = getApps().length > 0 ? getApp() : initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
    return getFirestore(app);
  } catch (err) {
    console.error('자격증명 없음: Firebase Admin 초기화 실패', err?.message || err);
    process.exit(1);
  }
}

async function runBackfill(company, isApply) {
  const db = initAdmin();
  const whSnap = await db.collection(`Companies/${company}/Inventory_Lists`).get();
  const warehouses = whSnap.docs.filter((d) => d.data().is_deleted !== true).map((d) => ({ id: d.id, name: d.data().name || d.id }));

  let totalRead = 0;
  let totalStatusChanged = 0;
  let totalAvgInit = 0;
  const updates = [];
  const examples = [];

  for (const wh of warehouses) {
    const itemsSnap = await db.collection(`Companies/${company}/Lists/${wh.id}/Items`).get();
    let whRead = 0;
    let whStatusChanged = 0;
    let whAvgInit = 0;

    for (const doc of itemsSnap.docs) {
      const data = doc.data();
      if (data.is_deleted === true) continue;
      whRead++;
      const patch = planItemPatch(data);
      if (patch) {
        if ('status' in patch) whStatusChanged++;
        if ('moving_average_cost' in patch) whAvgInit++;
        if (examples.length < 5) {
          const name = data.name || data.item_name || doc.id;
          const beforeStr = `status=${data.status ?? '없음'}, avg=${data.moving_average_cost ?? '없음'}`;
          const afterStr = `status=${patch.status ?? data.status}, avg=${patch.moving_average_cost ?? data.moving_average_cost}`;
          examples.push(`${name} (${beforeStr} -> ${afterStr})`);
        }
        updates.push({ ref: doc.ref, patch });
      }
    }
    totalRead += whRead;
    totalStatusChanged += whStatusChanged;
    totalAvgInit += whAvgInit;
    console.log(`[창고: ${wh.name}] 읽은수: ${whRead}, 상태변경: ${whStatusChanged}, 단가초기화: ${whAvgInit}`);
  }

  if (!isApply) {
    console.log('--- Dry-Run 예시 (최대 5건) ---');
    examples.forEach((ex) => console.log(`  - ${ex}`));
    console.log(`RESULT company=${company} mode=dry-run read=${totalRead} statusChanged=${totalStatusChanged} avgInit=${totalAvgInit} remaining=-`);
    return;
  }

  console.log(`적용 대상 총 ${updates.length}건 업데이트 시작...`);
  for (let i = 0; i < updates.length; i += 400) {
    const batch = db.batch();
    for (const item of updates.slice(i, i + 400)) {
      batch.update(item.ref, { ...item.patch, backfilled_at: FieldValue.serverTimestamp(), backfill_tag: 'IV5-20261008' });
    }
    await batch.commit();
  }

  let remaining = 0;
  for (const wh of warehouses) {
    const itemsSnap = await db.collection(`Companies/${company}/Lists/${wh.id}/Items`).get();
    for (const doc of itemsSnap.docs) {
      const data = doc.data();
      if (data.is_deleted === true) continue;
      if (planItemPatch(data) !== null) remaining++;
    }
  }

  console.log(`업데이트 완료 후 미반영 잔여 건수: ${remaining}`);
  console.log(`RESULT company=${company} mode=apply read=${totalRead} statusChanged=${totalStatusChanged} avgInit=${totalAvgInit} remaining=${remaining}`);
  if (remaining !== 0) process.exit(1);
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
    console.error('사용법: node scripts/backfill-stock-status.mjs --company <cc> [--apply] [--self-test]');
    process.exit(2);
  }

  await runBackfill(company, args.includes('--apply'));
}

if (process.argv[1] && process.argv[1].endsWith('backfill-stock-status.mjs')) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
