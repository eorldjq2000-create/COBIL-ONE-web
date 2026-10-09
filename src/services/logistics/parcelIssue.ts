import { createHash } from 'crypto';
import { parseIdempotencyKey, opKey, vendorOrderNo } from '@/lib/logistics/idempotencyKey';
import { checkParcelRequestLimit, checkParcelLimit } from '@/lib/logistics/parcelRateLimit';
import { canIssueParcel } from '@/lib/logistics/parcel/canIssueParcel';
import { validateOrderBranchPermission } from '@/lib/logistics/executeShipment.parts';
import { buildProviderContext } from '@/lib/logistics/issue/providerContext.server';
import { selectIssuer } from '@/lib/logistics/issue/issuer';
import { isParcelIssueEnabled } from '@/lib/logistics/parcel/parcelKillSwitch';
import { readParcelIdemLog } from '@/lib/logistics/parcelIdempotencyLog';
import { reserveIssue } from './parcelIssueReserve';
import { chargeBoxes } from './parcelIssueCharge';
import { finalizeBox } from './parcelIssueFinalize';
import type { IssueInput } from '@/lib/logistics/parcel/issueInput';
import type { IssueResult } from '@/lib/logistics/issue/classifyHttp';

export interface IssueParcelDeps {
  nowMs?: number;
  env?: Record<string, unknown>;
  selectIssuerFn?: typeof selectIssuer;
}

export async function issueParcel(
  db: any,
  actor: any,
  input: IssueInput,
  idemHeader: unknown,
  deps?: IssueParcelDeps
): Promise<{ status: number; body: any }> {
  // 1. Idempotency Key parsing
  const parsedKey = parseIdempotencyKey(idemHeader);
  if (!parsedKey.ok) {
    throw Object.assign(new Error('유효하지 않은 Idempotency-Key입니다.'), { status: 400, code: 'INVALID_IDEMPOTENCY_KEY' });
  }
  const key = parsedKey.key;
  const cc = actor.company_code;
  const nowMs = deps?.nowMs ?? Date.now();
  const opK = opKey(cc, 'parcel_issue', key);
  const requestHash = createHash('sha256').update(JSON.stringify(input)).digest('hex');

  // 2. Request limit
  const reqLimit = await checkParcelRequestLimit('parcel_issue', { cc, uid: actor.uid }, nowMs);
  if (!reqLimit.ok) {
    throw Object.assign(new Error('요청 한도를 초과했습니다.'), { status: 429, code: 'RATE_LIMITED', retryAfterSec: reqLimit.retryAfterSec });
  }

  // 3. Permission
  const allowed = await canIssueParcel(actor, db);
  if (!allowed) throw Object.assign(new Error('택배 송장 발행 권한이 없습니다.'), { status: 403, code: 'PARCEL_FORBIDDEN' });

  // 4. Fast pre-checks (read-only)
  const shipSnap = await db.collection('Companies').doc(cc).collection('Shipments').doc(input.shipment_id).get();
  if (!shipSnap.exists) throw Object.assign(new Error('출하 문서를 찾을 수 없습니다.'), { status: 404, code: 'SHIPMENT_NOT_FOUND' });
  const shipData = shipSnap.data() || {};
  validateOrderBranchPermission(shipData, actor.userData?.branch || '', actor.userData?.role || '', actor.userData?.rank || '사원');

  const contractSnap = await db.collection('Companies').doc(cc).collection('CarrierContracts').doc(input.carrier_code).get();
  const contractDoc = contractSnap.exists ? contractSnap.data() : null;
  if (!contractSnap.exists || !contractDoc?.active || contractDoc?.approval !== 'APPROVED') {
    throw Object.assign(new Error('승인된 택배 계약이 아닙니다.'), { status: 409, code: 'CONTRACT_NOT_APPROVED' });
  }

  const pCtxPre = await buildProviderContext(db, cc, contractDoc, { env: deps?.env, nowMs });
  if (pCtxPre.mode === 'off' || !pCtxPre.ctx) {
    throw Object.assign(new Error('공급자 연동이 꺼져 있습니다.'), { status: 409, code: 'PARCEL_PROVIDER_OFF' });
  }

  const killSwitchOn = await isParcelIssueEnabled(db);
  if (!killSwitchOn) throw Object.assign(new Error('택배 송장 발행이 일시 중단되었습니다.'), { status: 503, code: 'PARCEL_ISSUE_PAUSED' });

  // 5. Reserve
  const reserveRes = await reserveIssue(db, actor, input, { opKey: opK, requestHash, nowMs });
  if (reserveRes.alreadyExisting) {
    if (reserveRes.isDone) {
      if (reserveRes.response?.status === 402 || reserveRes.response?.code === 'INSUFFICIENT_COINS') {
        throw Object.assign(new Error(reserveRes.response?.error || '코인이 부족합니다.'), {
          status: 402, code: 'INSUFFICIENT_COINS',
        });
      }
      return { status: 200, body: reserveRes.response };
    }
    const results = reserveRes.response?.results || [];
    const created_at = reserveRes.created_at || 0;
    const hasPending = results.some((r: any) => r.state === 'PENDING');
    if (hasPending && nowMs - created_at < 120000) {
      return { status: 202, body: { state: 'IN_PROGRESS' } };
    }
    if (!hasPending) {
      return { status: 200, body: reserveRes.response };
    }
  }

  // 6. Charge
  await chargeBoxes(db, actor, { cc, issueIds: reserveRes.issueIds, nowMs });

  // 7. Provider context build
  let pCtxRes: any;
  try {
    pCtxRes = await buildProviderContext(db, cc, reserveRes.contract, { env: deps?.env, nowMs });
  } catch {
    pCtxRes = { mode: 'off', ctx: null };
  }

  const keys = pCtxRes.ctx ? {
    epost_service_key: reserveRes.contract.issuer === 'epost' ? pCtxRes.ctx.serviceKey : undefined,
    goodsflow_api_key: reserveRes.contract.issuer === 'goodsflow' ? pCtxRes.ctx.serviceKey : undefined,
  } : {};
  const issuer = pCtxRes.ctx ? (deps?.selectIssuerFn || selectIssuer)(pCtxRes.mode, reserveRes.contract.issuer, keys) : null;

  if (pCtxRes.mode === 'off' || !pCtxRes.ctx || !issuer) {
    for (const issueId of reserveRes.issueIds) {
      await finalizeBox(db, actor, {
        cc, issueId, preCall: true,
        result: { ok: false, retryable: false, code: 'PROVIDER_OFF', message: '공급자 연동이 꺼져 있습니다.' }, nowMs,
      });
    }
    const finalLog = await readParcelIdemLog({ get: async (r: any) => db.doc(r.path).get() }, db, cc, 'parcel_issue', opK);
    return { status: 200, body: finalLog.existing?.response };
  }

  const startWallTime = Date.now();
  let outOfBudget = false;
  let rateLimited = false;

  for (let seq = 1; seq <= input.boxes; seq++) {
    const issueId = reserveRes.issueIds[seq - 1];
    const prevResult = reserveRes.response?.results?.[seq - 1];
    if (prevResult && prevResult.state !== 'PENDING') continue;

    if (outOfBudget || Date.now() - startWallTime >= 45000) {
      outOfBudget = true;
      await finalizeBox(db, actor, {
        cc, issueId, preCall: true,
        result: { ok: false, retryable: false, code: 'BUDGET', message: '요청 시간 예산이 초과되었습니다.' }, nowMs,
      });
      continue;
    }
    if (rateLimited) {
      await finalizeBox(db, actor, {
        cc, issueId, preCall: true,
        result: { ok: false, retryable: false, code: 'RATE_LIMITED', message: '발행 한도를 초과했습니다.' }, nowMs,
      });
      continue;
    }

    // Rate limit check BEFORE CAS
    let limitCheck: { ok: boolean };
    try {
      limitCheck = await checkParcelLimit({ cc }, Date.now());
    } catch {
      limitCheck = { ok: false };
    }
    if (!limitCheck.ok) {
      rateLimited = true;
      await finalizeBox(db, actor, {
        cc, issueId, preCall: true,
        result: { ok: false, retryable: false, code: 'RATE_LIMITED', message: '발행 한도를 초과했습니다.' }, nowMs,
      });
      continue;
    }

    // K1: CAS record call_started_at
    const casStatus = await db.runTransaction(async (t: any): Promise<'PROCEED' | 'SKIP' | 'INTERRUPTED'> => {
      const issueRef = db.collection('Companies').doc(cc).collection('WaybillIssues').doc(issueId);
      const s = await t.get(issueRef);
      if (!s.exists || s.data().state !== 'PENDING') return 'SKIP';
      if (s.data().call_started_at) return 'INTERRUPTED';
      t.set(issueRef, { call_started_at: Date.now() }, { merge: true });
      return 'PROCEED';
    });

    if (casStatus === 'SKIP') continue;
    if (casStatus === 'INTERRUPTED') {
      await finalizeBox(db, actor, { cc, issueId, result: { ok: 'unknown', code: 'CALL_INTERRUPTED', message: '호출이 중단되었습니다.' }, nowMs });
      continue;
    }

    // K6: Provider call with exception safety
    let issueRes: IssueResult;
    try {
      issueRes = await issuer.issue({
        issueId,
        vendorOrderNo: vendorOrderNo(opK, seq),
        ctx: pCtxRes.ctx,
        recipient: input.recipient,
        parcel: input.parcel,
      });
    } catch {
      issueRes = { ok: 'unknown', code: 'CALL_FAILED', message: '업체 호출 실패 예외' };
    }

    await finalizeBox(db, actor, { cc, issueId, result: issueRes, nowMs: Date.now() });
  }

  const finalLog = await readParcelIdemLog({ get: async (r: any) => db.doc(r.path).get() }, db, cc, 'parcel_issue', opK);
  return { status: 200, body: finalLog.existing?.response };
}
