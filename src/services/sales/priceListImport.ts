import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import {
  CLIENT_PRICE_POLICY, priceDocId, itemPriceKey, applyPeriod, ClientPriceError, type PricePeriod,
} from '@/lib/sales/clientPrice';
import { listCompanyItems } from '@/lib/inventory/companyItems';
import { makeHistoryDocId } from '@/services/sales/priceList';
import { toKstDateString } from '@/lib/kst';

export const IMPORT_MAX_ROWS = 2000;
const TX_PARALLEL = 20;

export interface ImportRow {
  row: number; client_id?: string; client_name?: string; item_code: string; item_name: string;
  unit_price: number; valid_from: string; valid_to: string | null; note?: string;
}
export interface RowResult {
  row: number; status: 'new' | 'update' | 'unchanged' | 'error'; code?: string; message?: string;
  price_id?: string; base_rev?: number;
}
interface Group {
  priceId: string; clientId: string; clientName: string; itemKey: string;
  itemId: string | null; skuCode: string | null; itemName: string; rows: ImportRow[];
}
interface ChangeLog { action: 'CREATE' | 'AUTO_CLOSE'; after: PricePeriod }
interface ExistingDoc { periods: PricePeriod[]; rev: number }

const fail = (row: number, code: string, message: string): RowResult => ({ row, status: 'error', code, message });

/** 같은 (거래처,품목) 묶음의 행을 파일 순서대로 적용한 결과 — 쓰기 없음(미리보기·확정 공유). */
export function planGroup(existing: ExistingDoc | null, rows: ImportRow[], uid: string, todayKst: string) {
  const baseRev = existing?.rev ?? 0;
  let currentRev = baseRev;
  let periods = existing?.periods ?? [];
  const logs: ChangeLog[] = [];
  const results: RowResult[] = [];
  const nowIso = new Date().toISOString();
  rows.forEach((r, idx) => {
    const same = periods.some(p => p.unit_price === r.unit_price && p.valid_from === r.valid_from && p.valid_to === r.valid_to);
    if (same) { results.push({ row: r.row, status: 'unchanged' }); return; }
    try {
      currentRev += 1;
      const res = applyPeriod(periods, {
        unit_price: r.unit_price, valid_from: r.valid_from, valid_to: r.valid_to, note: r.note, by: uid, at: nowIso,
      }, todayKst, currentRev);
      periods = res.periods;
      if (res.autoClosedPeriod) logs.push({ action: 'AUTO_CLOSE', after: res.autoClosedPeriod });
      logs.push({ action: 'CREATE', after: res.updatedPeriod });
      results.push({ row: r.row, status: existing && existing.periods.length ? 'update' : 'new' });
    } catch (e) {
      if (!(e instanceof ClientPriceError)) throw e;
      const code = idx > 0 && e.code === 'PRICE_PERIOD_OVERLAP' ? 'ROW_DUPLICATE_PERIOD' : e.code;
      results.push(fail(r.row, code, e.message));
    }
  });
  return { periods, logs, results, rev: currentRev };
}

async function resolveGroups(company_code: string, rows: ImportRow[], allowFree: boolean) {
  const db = getFirestore();
  const clientSnap = await db.collection('Companies').doc(company_code).collection('Clients').get();
  const clients = new Map<string, string>();
  const byName = new Map<string, string[]>();
  for (const d of clientSnap.docs) {
    const c = d.data() as { client_name?: string; is_deleted?: boolean; status?: string };
    if (c.is_deleted || c.status === 'INACTIVE') continue;
    clients.set(d.id, c.client_name || d.id);
    const k = (c.client_name || '').trim().toLowerCase();
    byName.set(k, [...(byName.get(k) || []), d.id]);
  }
  const items = new Map<string, { id: string; sku_code: string; name: string }>();
  for (const it of await listCompanyItems(db, company_code)) {
    const m = { id: it.id, sku_code: typeof it.data.sku_code === 'string' ? it.data.sku_code : '', name: String(it.data.item_name || '') };
    if (m.sku_code && !items.has(m.sku_code)) items.set(m.sku_code, m);
    if (!items.has(it.id)) items.set(it.id, m);
  }
  const groups = new Map<string, Group>();
  const errors: RowResult[] = [];
  for (const r of rows) {
    let clientId = r.client_id?.trim() || '';
    if (!clientId) {
      const ids = byName.get((r.client_name || '').trim().toLowerCase()) || [];
      if (ids.length > 1) { errors.push(fail(r.row, 'CLIENT_AMBIGUOUS', '같은 이름의 거래처가 둘 이상입니다.')); continue; }
      clientId = ids[0] || '';
    }
    if (!clientId || !clients.has(clientId)) { errors.push(fail(r.row, 'CLIENT_NOT_FOUND', '거래처를 찾을 수 없습니다.')); continue; }
    const master = items.get(r.item_code) || null;
    if (!master && !(allowFree && CLIENT_PRICE_POLICY.ALLOW_FREE_ITEM_KEY)) {
      errors.push(fail(r.row, 'FREE_ITEM_NOT_ALLOWED', '마스터에 없는 품목코드입니다.')); continue;
    }
    let itemKey: string | null = null;
    try { itemKey = itemPriceKey(master, r.item_code); } catch (e) {
      errors.push(fail(r.row, 'INVALID_INPUT', (e as Error).message)); continue;
    }
    if (!itemKey) { errors.push(fail(r.row, 'INVALID_INPUT', '품목코드가 필요합니다.')); continue; }
    const priceId = priceDocId(clientId, itemKey);
    const g = groups.get(priceId) || {
      priceId, clientId, clientName: clients.get(clientId) || '', itemKey, itemId: master?.id || null,
      skuCode: master?.sku_code || null, itemName: r.item_name || master?.name || r.item_code, rows: [],
    };
    g.rows.push(r);
    groups.set(priceId, g);
  }
  return { groups: Array.from(groups.values()), errors };
}

export async function previewImport(company_code: string, rows: ImportRow[], allowFree: boolean) {
  const db = getFirestore();
  const { groups, errors } = await resolveGroups(company_code, rows, allowFree);
  const col = db.collection('Companies').doc(company_code).collection('ClientPrices');
  const results: RowResult[] = [...errors];
  const today = toKstDateString();
  for (let i = 0; i < groups.length; i += 300) {
    const chunk = groups.slice(i, i + 300);
    const snaps = await db.getAll(...chunk.map(g => col.doc(g.priceId)));
    chunk.forEach((g, n) => {
      const d = snaps[n].exists ? (snaps[n].data() as ExistingDoc) : null;
      const plan = planGroup(d, g.rows, 'preview', today);
      plan.results.forEach(x => results.push({ ...x, price_id: g.priceId, base_rev: d?.rev ?? 0 }));
    });
  }
  results.sort((a, b) => a.row - b.row);
  const summary = { new: 0, update: 0, unchanged: 0, error: 0 };
  results.forEach(x => { summary[x.status] += 1; });
  const freeCount = groups.filter(g => g.itemKey.startsWith('F:')).length;
  return { results, summary, freeCount };
}

export async function commitImport(
  company_code: string, uid: string, rows: ImportRow[], allowFree: boolean, baseRevs: Record<string, number> = {},
) {
  const db = getFirestore();
  const { groups, errors } = await resolveGroups(company_code, rows, allowFree);
  const base = db.collection('Companies').doc(company_code);
  const failed = errors.map(e => ({ row: e.row, code: e.code || 'INVALID_INPUT', message: e.message || '' }));
  let applied = 0;
  let unchanged = 0;
  const today = toKstDateString();
  const runGroup = async (g: Group) => {
    // 트랜잭션 재시도 시 중복 집계되지 않도록 결과는 트랜잭션 밖에서 합산한다.
    const out = await db.runTransaction(async (tx) => {
      const ref = base.collection('ClientPrices').doc(g.priceId);
      const snap = await tx.get(ref);
      const d = snap.exists ? (snap.data() as ExistingDoc) : null;
      const bad: { row: number; code: string; message: string }[] = [];
      if (baseRevs[g.priceId] !== undefined && baseRevs[g.priceId] !== (d?.rev ?? 0)) {
        g.rows.forEach(r => bad.push({ row: r.row, code: 'PRICE_REV_CONFLICT', message: '미리보기 이후 단가가 변경되었습니다.' }));
        return { bad, same: 0, logs: 0 };
      }
      const plan = planGroup(d, g.rows, uid, today);
      plan.results.filter(x => x.status === 'error').forEach(x => bad.push({ row: x.row, code: x.code || 'INVALID_INPUT', message: x.message || '' }));
      const same = plan.results.filter(x => x.status === 'unchanged').length;
      if (!plan.logs.length) return { bad, same, logs: 0 };
      tx.set(ref, {
        client_id: g.clientId, client_name: g.clientName, item_key: g.itemKey, item_id: g.itemId, sku_code: g.skuCode,
        item_name: g.itemName, periods: plan.periods, rev: plan.rev, company_code,
        updated_at: FieldValue.serverTimestamp(), updated_by: uid, ...(snap.exists ? {} : { created_at: FieldValue.serverTimestamp() }),
      }, { merge: true });
      const nowIso = new Date().toISOString();
      for (const l of plan.logs) {
        tx.set(base.collection('ClientPriceChanges').doc(makeHistoryDocId(g.priceId)), {
          price_id: g.priceId, client_id: g.clientId, item_key: g.itemKey, action: l.action, after: l.after,
          source: 'EXCEL', by: uid, at: nowIso,
        });
      }
      return { bad, same, logs: plan.logs.length }; // applied = ClientPriceChanges 로그 수 (Review #8)
    });
    failed.push(...out.bad);
    unchanged += out.same;
    applied += out.logs;
  };
  for (let i = 0; i < groups.length; i += TX_PARALLEL) {
    const batch = groups.slice(i, i + TX_PARALLEL);
    const outcomes = await Promise.allSettled(batch.map(runGroup));
    outcomes.forEach((res, idx) => {
      if (res.status === 'rejected') {
        const g = batch[idx];
        const msg = (res.reason as Error)?.message || '트랜잭션 실행 실패';
        g.rows.forEach(r => failed.push({ row: r.row, code: 'GROUP_TX_FAILED', message: msg }));
      }
    });
  }
  failed.sort((a, b) => a.row - b.row);
  return { applied, unchanged, failed };
}
