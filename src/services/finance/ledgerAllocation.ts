import crypto from 'crypto';
import type { Firestore, DocumentReference } from 'firebase-admin/firestore';
import { assertSameAccount } from '@/lib/finance/supplierLedger';

export type LedgerSide = 'AR' | 'AP';

export interface AllocationPair {
  debit_ref: string;
  credit_ref: string;
  amount: number;
}

export interface CreateAllocationsInput {
  side: LedgerSide;
  pairs: AllocationPair[];
}

export class LedgerAllocationError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'LedgerAllocationError';
    this.status = status;
    this.code = code;
  }
}

function canonicalHash(side: LedgerSide, pairs: AllocationPair[]): string {
  const sorted = [...pairs]
    .map(p => ({
      debit_ref: String(p.debit_ref || '').trim(),
      credit_ref: String(p.credit_ref || '').trim(),
      amount: Math.round(Number(p.amount) || 0),
    }))
    .sort((a, b) => (a.debit_ref + ':' + a.credit_ref).localeCompare(b.debit_ref + ':' + b.credit_ref));
  return crypto.createHash('sha256').update(JSON.stringify({ side, pairs: sorted })).digest('hex');
}

export async function createLedgerAllocations(
  db: Firestore,
  company_code: string,
  uid: string,
  idempotencyKey: string,
  input: CreateAllocationsInput
) {
  if (!idempotencyKey || !/^[A-Za-z0-9_-]{8,64}$/.test(idempotencyKey)) {
    throw new LedgerAllocationError('유효한 Idempotency-Key(8~64자)가 필요합니다.', 400, 'IDEMPOTENCY_KEY_REQUIRED');
  }
  if (input.side !== 'AR' && input.side !== 'AP') {
    throw new LedgerAllocationError('side는 AR 또는 AP 여야 합니다.', 400, 'INVALID_SIDE');
  }
  if (!Array.isArray(input.pairs) || input.pairs.length === 0 || input.pairs.length > 50) {
    throw new LedgerAllocationError('pairs는 1개 이상 50개 이하의 배열이어야 합니다.', 400, 'INVALID_PAIRS');
  }

  const reqHash = canonicalHash(input.side, input.pairs);
  const colName = input.side === 'AR' ? 'clientReceivables' : 'supplierPayables';
  const allocCol = db.collection('Companies').doc(company_code).collection('LedgerAllocations');
  const ledgerCol = db.collection('Companies').doc(company_code).collection(colName);

  return db.runTransaction(async tx => {
    // 1. Check idempotency on first doc
    const firstAllocRef = allocCol.doc(`AL_${idempotencyKey}_0`);
    const firstAllocSnap = await tx.get(firstAllocRef);
    if (firstAllocSnap.exists) {
      const data = firstAllocSnap.data() as Record<string, unknown>;
      if (data.idempotency_hash === reqHash) {
        return { success: true, idempotent: true, count: Number(data.pairs_count) || input.pairs.length };
      }
      throw new LedgerAllocationError('동일한 Idempotency-Key로 다른 요청이 이미 처리되었습니다.', 409, 'IDEMPOTENCY_KEY_REUSED');
    }

    // 2. Read all unique ledger docs referenced
    const uniqueIds = Array.from(new Set(input.pairs.flatMap(p => [p.debit_ref, p.credit_ref])));
    const docMap = new Map<string, { ref: DocumentReference; data: Record<string, unknown> }>();

    for (const id of uniqueIds) {
      const docRef = ledgerCol.doc(id);
      const snap = await tx.get(docRef);
      if (!snap.exists) {
        throw new LedgerAllocationError(`원장 문서를 찾을 수 없습니다: ${id}`, 404, 'DOC_NOT_FOUND');
      }
      docMap.set(id, { ref: docRef, data: snap.data() as Record<string, unknown> });
    }

    // 3. Validate pairs & track remaining amounts
    const allocatedDelta = new Map<string, number>();
    for (const id of uniqueIds) {
      allocatedDelta.set(id, Math.max(0, Math.round(Number(docMap.get(id)!.data.allocated_amount || 0))));
    }

    for (const pair of input.pairs) {
      const amount = pair.amount;
      if (!Number.isSafeInteger(amount) || amount <= 0) {
        throw new LedgerAllocationError('반제 금액은 양의 정수여야 합니다.', 400, 'INVALID_AMOUNT');
      }

      const debit = docMap.get(pair.debit_ref)!.data;
      const credit = docMap.get(pair.credit_ref)!.data;
      const dCid = String(input.side === 'AR' ? debit.client_id || '' : debit.supplier_id || debit.client_id || '').trim();
      const cCid = String(input.side === 'AR' ? credit.client_id || '' : credit.supplier_id || credit.client_id || '').trim();

      if (!dCid || !cCid) throw new LedgerAllocationError('거래처 정보가 누락된 원장 항목은 반제할 수 없습니다.', 400, 'CLIENT_ID_REQUIRED');
      if (dCid !== cCid) throw new LedgerAllocationError('차변과 대변의 거래처가 일치하지 않습니다.', 400, 'CLIENT_MISMATCH');

      const dAmt = Number(debit.amount || 0), cAmt = Number(credit.amount || 0);
      if (dAmt <= 0 || cAmt >= 0) throw new LedgerAllocationError('차변은 양수, 대변은 음수여야 합니다.', 400, 'SIGN_MISMATCH');

      if (input.side === 'AP') {
        assertSameAccount({ account_code: debit.account_code as string }, { account_code: credit.account_code as string });
      } else {
        const dCode = String(debit.account_code || '108'), cCode = String(credit.account_code || '108');
        if (dCode !== cCode) throw new LedgerAllocationError(`계정 코드 불일치: ${dCode} != ${cCode}`, 400, 'ACCOUNT_MISMATCH');
      }

      const curDAlloc = allocatedDelta.get(pair.debit_ref)!, curCAlloc = allocatedDelta.get(pair.credit_ref)!;
      if (amount > Math.abs(dAmt) - curDAlloc || amount > Math.abs(cAmt) - curCAlloc) {
        throw new LedgerAllocationError('반제 금액이 잔여 미반제 금액을 초과합니다.', 400, 'ALLOCATION_EXCEEDS_REMAINING');
      }

      allocatedDelta.set(pair.debit_ref, curDAlloc + amount);
      allocatedDelta.set(pair.credit_ref, curCAlloc + amount);
    }

    // 4. Writes after reads
    const nowIso = new Date().toISOString();
    for (let i = 0; i < input.pairs.length; i++) {
      const p = input.pairs[i];
      const dData = docMap.get(p.debit_ref)!.data;
      const cid = String(input.side === 'AR' ? dData.client_id || '' : dData.supplier_id || dData.client_id || '').trim();

      tx.set(allocCol.doc(`AL_${idempotencyKey}_${i}`), {
        id: `AL_${idempotencyKey}_${i}`,
        side: input.side, client_id: cid,
        debit_ref: p.debit_ref, credit_ref: p.credit_ref, amount: p.amount,
        status: 'ACTIVE', batch_key: idempotencyKey, idempotency_hash: reqHash,
        pairs_count: input.pairs.length, created_by: uid, created_at: nowIso,
      });
    }

    for (const [id, newAlloc] of allocatedDelta.entries()) {
      tx.update(docMap.get(id)!.ref, { allocated_amount: newAlloc });
    }

    return { success: true, idempotent: false, count: input.pairs.length };
  });
}

export async function voidLedgerAllocation(
  db: Firestore,
  company_code: string,
  uid: string,
  allocationId: string,
  reason: string
) {
  if (!allocationId || typeof allocationId !== 'string') {
    throw new LedgerAllocationError('반제 ID가 필요합니다.', 400, 'INVALID_INPUT');
  }
  if (!reason || !reason.trim()) {
    throw new LedgerAllocationError('해제 사유는 필수입니다.', 400, 'INVALID_INPUT');
  }

  const allocRef = db.collection('Companies').doc(company_code).collection('LedgerAllocations').doc(allocationId);

  return db.runTransaction(async tx => {
    const allocSnap = await tx.get(allocRef);
    if (!allocSnap.exists) throw new LedgerAllocationError('반제 문서를 찾을 수 없습니다.', 404, 'ALLOCATION_NOT_FOUND');

    const alloc = allocSnap.data() as Record<string, unknown>;
    if (alloc.status !== 'ACTIVE') throw new LedgerAllocationError('이미 해제된 반제입니다.', 409, 'ALLOCATION_VOIDED');

    const side = (alloc.side as LedgerSide) || 'AR';
    const colName = side === 'AR' ? 'clientReceivables' : 'supplierPayables';
    const ledgerCol = db.collection('Companies').doc(company_code).collection(colName);
    const debitRef = ledgerCol.doc(String(alloc.debit_ref));
    const creditRef = ledgerCol.doc(String(alloc.credit_ref));

    const debitSnap = await tx.get(debitRef);
    const creditSnap = await tx.get(creditRef);
    if (!debitSnap.exists || !creditSnap.exists) throw new LedgerAllocationError('참조된 원장 문서를 찾을 수 없습니다.', 404, 'DOC_NOT_FOUND');

    const amt = Number(alloc.amount || 0);
    const dAlloc = Math.max(0, Number(debitSnap.data()?.allocated_amount || 0) - amt);
    const cAlloc = Math.max(0, Number(creditSnap.data()?.allocated_amount || 0) - amt);

    tx.update(allocRef, {
      status: 'VOID', void_reason: reason.trim(), void_at: new Date().toISOString(), void_by: uid,
    });
    tx.update(debitRef, { allocated_amount: dAlloc });
    tx.update(creditRef, { allocated_amount: cAlloc });

    return { success: true, id: allocationId, status: 'VOID' };
  });
}
