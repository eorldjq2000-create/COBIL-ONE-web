import { assertWaybillStatusAllowed } from '@/lib/logistics/waybill/waybillWrite';
import { issueId, vendorOrderNo } from '@/lib/logistics/idempotencyKey';
import { readParcelIdemLog, judgeParcelIdemLog, buildParcelIdemLog } from '@/lib/logistics/parcelIdempotencyLog';
import { readParcelKillSwitchInTx } from '@/lib/logistics/parcel/parcelKillSwitch';
import { planTransition, type CounterValues } from './parcelIssueTransitions';
import { planUsage } from '@/lib/usage/planUsage';
import { clampUsagePricing } from '@/lib/usage/usagePricingLimits';
import { usagePricingRef } from '@/services/usage/usagePricing';
import { usageMonthlyRef } from '@/services/usage/usageMonthly';
import { usageMonthId } from '@/lib/usage/usageFeatures';
import { readTokenState } from '@/services/tokens/tokenLedger';
import type { IssueInput } from '@/lib/logistics/parcel/issueInput';

export interface ReserveIssueActor {
  uid: string;
  company_code: string;
  userData: { role?: string; [key: string]: unknown };
}

export interface ReserveIssueOptions {
  opKey: string;
  requestHash: string;
  nowMs: number;
}

export interface ReserveIssueResult {
  alreadyExisting?: boolean;
  isDone?: boolean;
  response?: any;
  issueIds: string[];
  contract?: any;
  created_at?: number;
}

export async function reserveIssue(
  db: any,
  actor: ReserveIssueActor,
  input: IssueInput,
  options: ReserveIssueOptions
): Promise<ReserveIssueResult> {
  const { opKey, requestHash, nowMs } = options;
  const cc = actor.company_code;
  const n = input.boxes;
  const shipRef = db.collection('Companies').doc(cc).collection('Shipments').doc(input.shipment_id);
  const contractRef = db.collection('Companies').doc(cc).collection('CarrierContracts').doc(input.carrier_code);
  const month = usageMonthId(new Date(nowMs));

  return db.runTransaction(async (tx: any) => {
    // 1. Reads
    const idemLog = await readParcelIdemLog(tx, db, cc, 'parcel_issue', opKey);
    const shipSnap = await tx.get(shipRef);
    const contractSnap = await tx.get(contractRef);
    const killSwitchEnabled = await readParcelKillSwitchInTx(tx, db);
    const pricingSnap = await tx.get(usagePricingRef(db));

    const targetIssueIds: string[] = [];
    const issueRefs: any[] = [];
    for (let seq = 1; seq <= n; seq++) {
      const id = issueId(opKey, seq);
      targetIssueIds.push(id);
      issueRefs.push(db.collection('Companies').doc(cc).collection('WaybillIssues').doc(id));
    }
    const issueSnaps = await Promise.all(issueRefs.map((r: any) => tx.get(r)));
    const monthSnap = await tx.get(usageMonthlyRef(db, cc, month));

    // 2. Idempotency Check
    const judge = judgeParcelIdemLog(idemLog.existing, { operation: 'parcel_issue', requestHash });
    if (!judge.ok) throw Object.assign(new Error(judge.code), { status: judge.status, code: judge.code });

    const shipData = shipSnap.exists ? shipSnap.data() : null;
    if (judge.action === 'REPLAY') {
      const created_at = idemLog.existing?.created_at || 0;
      if (idemLog.existing?.state === 'DONE') {
        return { alreadyExisting: true, isDone: true, response: judge.response, issueIds: idemLog.existing.issue_ids || [], created_at };
      }
      const existingWaybills = Array.isArray(shipData?.waybills) ? shipData.waybills : [];
      const results = issueSnaps.map((s: any, idx: number) => {
        const d = s.exists ? s.data() : null;
        return {
          issue_id: targetIssueIds[idx],
          state: d?.state || 'PENDING',
          call_started_at: d?.call_started_at,
          ...(d?.tracking_number ? { tracking_number: d.tracking_number } : {}),
          ...(d?.error_code ? { error_code: d.error_code } : {}),
        };
      });
      return {
        alreadyExisting: true,
        isDone: false,
        response: { results, shipment: { waybills: existingWaybills } },
        issueIds: idemLog.existing?.issue_ids || targetIssueIds,
        contract: contractSnap.exists ? contractSnap.data() : null,
        created_at,
      };
    }

    // 3. Shipment Validations
    if (!shipSnap.exists || !shipData) {
      throw Object.assign(new Error('출하 문서를 찾을 수 없습니다.'), { status: 404, code: 'SHIPMENT_NOT_FOUND' });
    }
    assertWaybillStatusAllowed(shipData);
    const existingWaybills = Array.isArray(shipData.waybills) ? shipData.waybills : [];
    if (existingWaybills.length + n > 20) {
      throw Object.assign(new Error('최대 운송장 수(20개)를 초과했습니다.'), { status: 409, code: 'MAX_WAYBILLS_EXCEEDED' });
    }
    if (shipData.parcel_issue_pending && shipData.parcel_issue_pending > 0) {
      throw Object.assign(new Error('진행 중인 미확정 송장 발행이 있습니다.'), { status: 409, code: 'ISSUE_UNRESOLVED' });
    }

    // 4. Contract Validations
    if (!contractSnap.exists) {
      throw Object.assign(new Error('택배 계약 문서를 찾을 수 없습니다.'), { status: 409, code: 'CONTRACT_NOT_APPROVED' });
    }
    const contractDoc = contractSnap.data() || {};
    if (!contractDoc.active || contractDoc.approval !== 'APPROVED') {
      throw Object.assign(new Error('승인된 택배 계약이 아닙니다.'), { status: 409, code: 'CONTRACT_NOT_APPROVED' });
    }
    if (!killSwitchEnabled) {
      throw Object.assign(new Error('택배 송장 발행이 일시 중단되었습니다.'), { status: 503, code: 'PARCEL_ISSUE_PAUSED' });
    }
    const currentInFlight = contractDoc.in_flight || 0;
    if (currentInFlight + n > 50) {
      throw Object.assign(new Error('계약 진행 중 건수(50건)를 초과했습니다.'), { status: 409, code: 'CONTRACT_BUSY' });
    }

    // 5. Coin Pre-evaluation
    const pricing = clampUsagePricing(pricingSnap.exists ? pricingSnap.data() : null);
    const monthlyData = monthSnap.exists ? (monthSnap.data()?.waybill_issue || {}) : {};
    const plan = planUsage({
      feature: 'waybill_issue',
      pricing,
      monthlyData,
      ctx: { cc, feature: 'waybill_issue', unitKey: opKey, uid: actor.uid, units: n },
    });
    if (plan.mode === 'COIN') {
      const tokenState = await readTokenState(tx, db, cc);
      if (tokenState.balance < plan.coins) {
        throw Object.assign(new Error('코인이 부족합니다.'), { status: 402, code: 'INSUFFICIENT_COINS' });
      }
    }

    // 6. Accumulate Counters via planTransition (K5)
    let counters: CounterValues = { in_flight: currentInFlight, parcel_issue_pending: shipData.parcel_issue_pending || 0 };
    for (let i = 0; i < n; i++) {
      const trans = planTransition({ from: null, to: 'PENDING', counterValues: counters, ctx: { actor: 'RESERVE' } });
      if (!trans.ok) throw Object.assign(new Error(trans.code), { status: 409, code: trans.code });
      counters = trans.next;
    }

    // 7. Writes
    for (let seq = 1; seq <= n; seq++) {
      const id = targetIssueIds[seq - 1];
      tx.set(issueRefs[seq - 1], {
        issue_id: id,
        op_key: opKey,
        vendor_order_no: vendorOrderNo(opKey, seq),
        shipment_id: input.shipment_id,
        shipment_no: shipData.shipment_no || shipData.order_no || '',
        branch_uid: shipData.branch_uid || shipData.branch_id || '',
        carrier_code: input.carrier_code,
        issuer: contractDoc.issuer,
        issue_env: contractDoc.issue_env || 'test',
        state: 'PENDING',
        recipient: { ...input.recipient, address_detail: input.recipient.address_detail ?? null },
        recipient_purge_at: nowMs + 3 * 365 * 24 * 60 * 60 * 1000,
        recover_next_at: nowMs + 600000,
        parcel: {
          item_name: input.parcel.item_name,
          size: input.parcel.size,
          ...(input.parcel.weight_kg !== undefined ? { weight_kg: input.parcel.weight_kg } : {}),
          ...(input.parcel.fare_type !== undefined ? { fare_type: input.parcel.fare_type } : {}),
          ...(input.parcel.memo !== undefined ? { memo: input.parcel.memo } : {}),
        },
        request_hash: requestHash,
        attempts: 0,
        created_at: nowMs,
        created_by: actor.uid,
      });
    }

    tx.set(contractRef, { in_flight: counters.in_flight, updated_at: nowMs }, { merge: true });
    tx.set(shipRef, { parcel_issue_pending: counters.parcel_issue_pending, updated_at: nowMs }, { merge: true });
    tx.set(
      idemLog.ref,
      buildParcelIdemLog({
        operation: 'parcel_issue',
        requestHash,
        state: 'PENDING',
        issueIds: targetIssueIds,
        response: null,
        nowMs,
      })
    );

    return { issueIds: targetIssueIds, contract: contractDoc };
  });
}
