import { createHash } from 'crypto';
import { opKey, parseIdempotencyKey } from '@/lib/logistics/idempotencyKey';
import {
  buildParcelIdemLog,
  judgeParcelIdemLog,
  readParcelIdemLog,
} from '@/lib/logistics/parcelIdempotencyLog';
import {
  ALLOWED_CARRIER_CODES,
  parseContractCreateInput,
  parseContractUpdateInput,
  type AllowedCarrierCode,
} from '@/lib/logistics/parcel/contractInput';
import { checkContractApproval } from './carrierContractCheck';

type Db = { collection: (name: string) => any; runTransaction: (fn: any) => Promise<any> };
type Actor = { uid: string; company_code: string };

export function maskBizNo(brn: string): string {
  if (!brn || brn.length !== 10) return brn || '';
  return brn.slice(0, 3) + '****' + brn.slice(7);
}

export function maskContractCode(code: string): string {
  if (!code || code.length <= 4) return code || '';
  return code.slice(0, 2) + '*'.repeat(code.length - 4) + code.slice(-2);
}

export function maskCustomerNo(cust?: string | null): string | undefined {
  if (!cust) return undefined;
  if (cust.length <= 2) return cust;
  return cust.slice(0, 2) + '*'.repeat(cust.length - 2);
}

export function projectContract(doc: Record<string, any>) {
  return {
    carrier_code: doc.carrier_code,
    issuer: doc.issuer,
    biz_reg_no: maskBizNo(doc.biz_reg_no),
    contract_code: maskContractCode(doc.contract_code),
    customer_no: doc.customer_no ? maskCustomerNo(doc.customer_no) : undefined,
    sender: doc.sender,
    default_fare_type: doc.default_fare_type || 'CREDIT',
    approval: doc.approval,
    approval_message: doc.approval_message || '',
    approval_checked_at: doc.approval_checked_at || null,
    active: Boolean(doc.active),
    has_secret: Boolean(doc.secret_enc),
    updated_at: doc.updated_at,
  };
}

export async function saveContract(db: Db, actor: Actor, body: unknown, idemHeader: unknown, nowMs: number = Date.now()) {
  const parsedIdem = parseIdempotencyKey(idemHeader);
  if (!parsedIdem.ok) return { status: 400, body: { error: parsedIdem.code } };

  const inputRes = parseContractCreateInput(body);
  if (!inputRes.ok) return { status: 400, body: { error: inputRes.code, message: inputRes.message } };
  const input = inputRes.data;

  const opKeyStr = opKey(actor.company_code, 'contract_save', parsedIdem.key);
  const requestHash = createHash('sha256').update(JSON.stringify(body)).digest('hex');

  const txRes = await db.runTransaction(async (tx: any) => {
    const { ref: idemRef, existing } = await readParcelIdemLog(tx, db, actor.company_code, 'contract_save', opKeyStr);
    const judge = judgeParcelIdemLog(existing, { operation: 'contract_save', requestHash });
    if (!judge.ok) return { status: judge.status, body: { error: judge.code } };
    if (judge.action === 'REPLAY') return { status: 200, body: judge.response, replay: true };

    const contractRef = db.collection('Companies').doc(actor.company_code).collection('CarrierContracts').doc(input.carrier_code);
    const snap = await tx.get(contractRef);
    const prev = snap.exists ? snap.data() : null;
    if (prev && prev.active === true) return { status: 409, body: { error: 'CONTRACT_EXISTS' } };

    const inFlight = prev ? prev.in_flight || 0 : 0;
    const nowIso = new Date(nowMs).toISOString();
    const docData = {
      carrier_code: input.carrier_code,
      issuer: input.issuer,
      biz_reg_no: input.biz_reg_no,
      contract_code: input.contract_code,
      customer_no: input.customer_no ?? null,
      sender: input.sender,
      default_fare_type: input.default_fare_type,
      approval: 'PENDING',
      approval_message: '업체 승인 대기',
      approval_checked_at: null,
      active: true,
      in_flight: inFlight,
      created_at: prev?.created_at || nowIso,
      created_by: prev?.created_by || actor.uid,
      updated_at: nowIso,
      updated_by: actor.uid,
    };

    tx.set(contractRef, docData, { merge: true });
    const projected = projectContract(docData);
    const idemDoc = buildParcelIdemLog({
      operation: 'contract_save',
      requestHash,
      response: projected,
      state: 'DONE',
      nowMs,
    });
    tx.set(idemRef, idemDoc);
    return { status: 201, body: projected };
  });

  if (txRes.status === 201) {
    try {
      await checkContractApproval(db, actor, input.carrier_code, { nowMs });
    } catch {
      // 201 유지
    }
  }
  return txRes;
}

export async function updateContract(
  db: Db,
  actor: Actor,
  code: AllowedCarrierCode,
  body: unknown,
  nowMs: number = Date.now()
) {
  if (!ALLOWED_CARRIER_CODES.includes(code)) return { status: 404, body: { error: 'CARRIER_NOT_FOUND' } };
  const parsed = parseContractUpdateInput(code, body);
  if (!parsed.ok) return { status: 400, body: { error: parsed.code, message: parsed.message } };
  const updateData = parsed.data;

  const txRes = await db.runTransaction(async (tx: any) => {
    const contractRef = db.collection('Companies').doc(actor.company_code).collection('CarrierContracts').doc(code);
    const snap = await tx.get(contractRef);
    if (!snap.exists) return { status: 404, body: { error: 'CONTRACT_NOT_FOUND' } };
    const cur = snap.data();
    if (cur.updated_at !== updateData.updated_at) return { status: 409, body: { error: 'CONTRACT_CHANGED' } };

    const coreChanged =
      (updateData.biz_reg_no !== undefined && updateData.biz_reg_no !== cur.biz_reg_no) ||
      (updateData.contract_code !== undefined && updateData.contract_code !== cur.contract_code) ||
      (updateData.customer_no !== undefined && updateData.customer_no !== cur.customer_no) ||
      (updateData.issuer !== undefined && updateData.issuer !== cur.issuer);

    const nowIso = new Date(nowMs).toISOString();
    const patchEntries = Object.entries(updateData).filter(([k, v]) => k !== 'updated_at' && v !== undefined);
    const next = { ...cur, ...Object.fromEntries(patchEntries), updated_at: nowIso, updated_by: actor.uid };

    let needsRecheck = false;
    if (coreChanged) {
      next.approval = 'PENDING';
      next.approval_message = '업체 승인 대기';
      next.approval_checked_at = null;
      needsRecheck = true;
    } else if (updateData.active === true && cur.active === false) {
      needsRecheck = true;
    }

    tx.set(contractRef, next);
    return { status: 200, body: projectContract(next), needsRecheck };
  });

  if (txRes.status === 200 && txRes.needsRecheck) {
    try {
      await checkContractApproval(db, actor, code, { nowMs });
    } catch {
      // 200 유지
    }
  }
  return { status: txRes.status, body: txRes.body };
}

export async function deactivateContract(db: Db, actor: Actor, code: AllowedCarrierCode, nowMs: number = Date.now()) {
  if (!ALLOWED_CARRIER_CODES.includes(code)) return { status: 404, body: { error: 'CARRIER_NOT_FOUND' } };
  return db.runTransaction(async (tx: any) => {
    const contractRef = db.collection('Companies').doc(actor.company_code).collection('CarrierContracts').doc(code);
    const snap = await tx.get(contractRef);
    if (!snap.exists) return { status: 404, body: { error: 'CONTRACT_NOT_FOUND' } };
    const cur = snap.data();
    if ((cur.in_flight || 0) > 0) return { status: 409, body: { error: 'ISSUES_IN_PROGRESS' } };

    const nowIso = new Date(nowMs).toISOString();
    tx.update(contractRef, { active: false, updated_at: nowIso, updated_by: actor.uid });
    return { status: 200, body: { ok: true, active: false, updated_at: nowIso } };
  });
}

export async function listContracts(db: { collection: (name: string) => any }, actor: Actor) {
  const snap = await db.collection('Companies').doc(actor.company_code).collection('CarrierContracts').get();
  return (snap.docs || []).map((doc: any) => projectContract(doc.data()));
}
