import { getFirestore, FieldValue, FieldPath } from 'firebase-admin/firestore';
import { createHash } from 'crypto';
import { priceDocId, itemPriceKey, applyPeriod, PricePeriod, ClientPriceDoc } from '@/lib/sales/clientPrice';
import { toKstDateString } from '@/lib/kst';

const HISTORY_PAGE = 200;

export class PriceListServiceError extends Error {
  constructor(public readonly code: string, message: string, public readonly status = 400) {
    super(message);
    this.name = 'PriceListServiceError';
  }
}

export interface SaveClientPriceParams {
  company_code: string;
  client_id: string;
  item_id?: string | null;
  price_key?: string;
  item_name?: string;
  unit_price: number;
  valid_from?: string;
  valid_to?: string | null;
  note?: string;
  expected_rev: number;
  period_version?: number;
  idempotency_key?: string;
  uid: string;
  masterItem?: { id?: string; sku_code?: string; name?: string } | null;
}

export function makeHistoryDocId(priceId: string): string {
  const reverseTs = String(9999999999999 - Date.now()).padStart(14, '0');
  const rand = Math.random().toString(36).slice(2, 7);
  return `${priceId}_${reverseTs}_${rand}`;
}

export class PriceListService {
  static async list(company_code: string, client_id: string, limit = 200, cursor?: string) {
    const db = getFirestore();
    let q = db.collection('Companies').doc(company_code).collection('ClientPrices')
      .where('client_id', '==', client_id)
      .limit(Math.min(limit, 200));

    if (cursor) {
      const cursorSnap = await db.collection('Companies').doc(company_code).collection('ClientPrices').doc(cursor).get();
      if (cursorSnap.exists) q = q.startAfter(cursorSnap);
    }

    const snap = await q.get();
    const items = snap.docs.map(d => ({ ...(d.data() as ClientPriceDoc), id: d.id }));
    const nextCursor = snap.docs.length >= limit ? snap.docs[snap.docs.length - 1].id : undefined;
    return { items, nextCursor };
  }

  static async save(params: SaveClientPriceParams) {
    const db = getFirestore();
    const { company_code, client_id, expected_rev, idempotency_key, uid } = params;
    const todayKst = toKstDateString();

    const itemKey = itemPriceKey(params.masterItem || (params.item_id ? { id: params.item_id } : null), params.price_key);
    if (!itemKey) throw new PriceListServiceError('INVALID_INPUT', '품목 정보(마스터 품목 또는 자체 품목코드)가 필요합니다.', 400);

    const priceId = priceDocId(client_id, itemKey);
    const validFrom = params.valid_from || todayKst;

    const reqHash = idempotency_key ? createHash('sha256').update(JSON.stringify({ ...params, idempotency_key: undefined })).digest('hex') : null;
    const idRef = idempotency_key ? db.collection('Companies').doc(company_code).collection('System_Idempotency_Logs').doc(idempotency_key) : null;

    return await db.runTransaction(async (tx) => {
      if (idRef && reqHash) {
        const idSnap = await tx.get(idRef);
        if (idSnap.exists) {
          const d = idSnap.data();
          if (d?.request_hash === reqHash) return d.response;
          throw new PriceListServiceError('IDEMPOTENCY_KEY_REUSED', '동일한 멱등 키가 다른 요청에 이미 사용되었습니다.', 409);
        }
      }

      const clientRef = db.collection('Companies').doc(company_code).collection('Clients').doc(client_id);
      const clientSnap = await tx.get(clientRef);
      if (!clientSnap.exists) throw new PriceListServiceError('CLIENT_NOT_FOUND', '해당 거래처를 찾을 수 없습니다.', 404);
      const clientData = clientSnap.data() as { client_name?: string; is_deleted?: boolean; status?: string } | undefined;
      if (clientData?.is_deleted || clientData?.status === 'INACTIVE') {
        throw new PriceListServiceError('CLIENT_NOT_FOUND', '비활성화되었거나 삭제된 거래처입니다.', 404);
      }

      const priceRef = db.collection('Companies').doc(company_code).collection('ClientPrices').doc(priceId);
      const priceSnap = await tx.get(priceRef);
      const currentRev = priceSnap.exists ? Number(priceSnap.data()?.rev ?? 0) : 0;
      if (expected_rev !== currentRev) {
        throw new PriceListServiceError('PRICE_REV_CONFLICT', '다른 사용자가 단가를 이미 수정했습니다. 새로고침 후 다시 시도해주세요.', 409);
      }

      const currentPeriods = (priceSnap.data()?.periods as PricePeriod[]) || [];
      const nowIso = new Date().toISOString();
      const targetRev = currentRev + 1;

      const res = applyPeriod(currentPeriods, {
        unit_price: params.unit_price, valid_from: validFrom, valid_to: params.valid_to, note: params.note, by: uid, at: nowIso
      }, todayKst, targetRev, params.period_version);

      const docData: Record<string, unknown> = {
        client_id, client_name: clientData?.client_name || '거래처', item_key: itemKey,
        item_id: params.masterItem?.id || params.item_id || null,
        sku_code: params.masterItem?.sku_code || null,
        item_name: params.item_name || params.masterItem?.name || itemKey,
        periods: res.periods, rev: targetRev, company_code,
        updated_at: FieldValue.serverTimestamp(), updated_by: uid,
      };
      if (!priceSnap.exists) docData.created_at = FieldValue.serverTimestamp();
      tx.set(priceRef, docData, { merge: true });

      const changesCol = db.collection('Companies').doc(company_code).collection('ClientPriceChanges');
      if (res.autoClosedPeriod) {
        tx.set(changesCol.doc(makeHistoryDocId(priceId)), {
          price_id: priceId, client_id, item_key: itemKey, action: 'AUTO_CLOSE',
          after: res.autoClosedPeriod, source: 'MANUAL', by: uid, at: nowIso
        });
      }
      tx.set(changesCol.doc(makeHistoryDocId(priceId)), {
        price_id: priceId, client_id, item_key: itemKey,
        action: params.period_version !== undefined ? 'UPDATE' : 'CREATE',
        after: res.updatedPeriod, source: 'MANUAL', note: params.note, by: uid, at: nowIso
      });

      const response = { priceId, rev: targetRev };
      if (idRef && reqHash) tx.set(idRef, { request_hash: reqHash, response, action: 'SAVE_CLIENT_PRICE', at: nowIso });
      return response;
    });
  }

  static async deletePeriod(
    company_code: string, priceId: string, period_version: number, expected_rev: number, uid: string, idempotency_key?: string,
    contractId?: string
  ) {
    const db = getFirestore();
    const todayKst = toKstDateString();
    const priceRef = db.collection('Companies').doc(company_code).collection('ClientPrices').doc(priceId);
    const reqHash = idempotency_key ? createHash('sha256').update(JSON.stringify({ priceId, period_version, expected_rev })).digest('hex') : null;
    const idRef = idempotency_key ? db.collection('Companies').doc(company_code).collection('System_Idempotency_Logs').doc(idempotency_key) : null;

    return await db.runTransaction(async (tx) => {
      if (idRef && reqHash) {
        const idSnap = await tx.get(idRef);
        if (idSnap.exists) {
          const d = idSnap.data();
          if (d?.request_hash === reqHash) return d.response;
          throw new PriceListServiceError('IDEMPOTENCY_KEY_REUSED', '동일한 멱등 키가 다른 요청에 이미 사용되었습니다.', 409);
        }
      }
      const snap = await tx.get(priceRef);
      if (!snap.exists) throw new PriceListServiceError('PRICE_NOT_FOUND', '해당 단가표를 찾을 수 없습니다.', 404);
      const d = snap.data();
      const currentRev = Number(d?.rev ?? 0);
      if (expected_rev !== currentRev) {
        throw new PriceListServiceError('PRICE_REV_CONFLICT', '단가표가 이미 수정되었습니다.', 409);
      }
      const periods = (d?.periods as PricePeriod[]) || [];
      const target = periods.find(p => p.version === period_version);
      if (!target) throw new PriceListServiceError('PRICE_NOT_FOUND', '삭제할 기간을 찾을 수 없습니다.', 404);
      if (target.contract_id && contractId !== target.contract_id) {
        throw new PriceListServiceError('CONTRACT_LOCKED', '계약으로 정해진 단가 기간은 계약 화면에서만 바꿀 수 있습니다.', 409);
      }
      if (target.valid_from <= todayKst) {
        throw new PriceListServiceError('PERIOD_ALREADY_STARTED', '이미 시작된 기간은 삭제할 수 없습니다. 종료일을 수정하세요.', 409);
      }
      const updatedPeriods = periods.filter(p => p.version !== period_version);
      const targetRev = currentRev + 1;
      const nowIso = new Date().toISOString();

      tx.update(priceRef, { periods: updatedPeriods, rev: targetRev, updated_at: FieldValue.serverTimestamp(), updated_by: uid });
      const changesCol = db.collection('Companies').doc(company_code).collection('ClientPriceChanges');
      tx.set(changesCol.doc(makeHistoryDocId(priceId)), {
        price_id: priceId, client_id: d?.client_id, item_key: d?.item_key, action: 'DELETE',
        before: target, source: 'MANUAL', by: uid, at: nowIso
      });
      const response = { priceId, rev: targetRev };
      if (idRef && reqHash) tx.set(idRef, { request_hash: reqHash, response, action: 'DELETE_CLIENT_PRICE_PERIOD', at: nowIso });
      return response;
    });
  }

  static async getHistory(company_code: string, priceId: string, cursor?: string) {
    const db = getFirestore();
    // price_id 등호 + 문서 id 순(역순 시각 접두) → 새 복합 인덱스 불필요 (Review #16)
    let q = db.collection('Companies').doc(company_code).collection('ClientPriceChanges')
      .where('price_id', '==', priceId).orderBy(FieldPath.documentId()).limit(HISTORY_PAGE);
    if (cursor) q = q.startAfter(cursor);
    const snap = await q.get();
    const items = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    const nextCursor = snap.docs.length >= HISTORY_PAGE ? snap.docs[snap.docs.length - 1].id : undefined;
    return { items, nextCursor };
  }
}
