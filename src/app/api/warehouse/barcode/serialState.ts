/**
 * serialState.ts
 * 바코드 입/출고 트랜잭션 내 시리얼 번호 상태 검증 및 반영
 * SPEC §1, §2: 회사 단위 SerialLedger 와 기존 하위 Serials 동시 갱신
 */

import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getSerialLedgerDocRef, getLegacySerialDocRef } from '@/lib/inventory/serials/serialKey';

export class SerialStateError extends Error {
  code: 'SERIAL_ALREADY_IN' | 'SERIAL_NOT_IN_STOCK' | 'SERIAL_WRONG_WAREHOUSE';
  status: 409;

  constructor(code: 'SERIAL_ALREADY_IN' | 'SERIAL_NOT_IN_STOCK' | 'SERIAL_WRONG_WAREHOUSE', message?: string) {
    super(
      message ||
      (code === 'SERIAL_ALREADY_IN'
        ? '이미 입고된 시리얼입니다.'
        : code === 'SERIAL_WRONG_WAREHOUSE'
        ? '다른 창고에 등록된 시리얼입니다.'
        : '출고 가능한 시리얼이 아닙니다.')
    );
    this.name = 'SerialStateError';
    this.code = code;
    this.status = 409;
  }
}

export class SerialRequiredError extends Error {
  code = 'SERIALS_REQUIRED';
  status = 400;

  constructor(message = '시리얼 관리 품목은 출고 시리얼 목록이 필수입니다.') {
    super(message);
    this.name = 'SerialRequiredError';
  }
}

export function getSerialDocRef(
  adminDb: any,
  company_code: string,
  listId: string,
  itemId: string,
  serial: string
) {
  return getLegacySerialDocRef(adminDb, company_code, listId, itemId, serial);
}

export async function assertSerialStatesInTx(
  transaction: any,
  adminDb: any,
  company_code: string,
  listId: string,
  itemId: string,
  actionType: 'add' | 'subtract',
  serials?: string[]
): Promise<void> {
  if (!serials || serials.length === 0) return;

  for (const serial of serials) {
    const ledgerRef = getSerialLedgerDocRef(adminDb, company_code, itemId, serial);
    const legacyRef = getLegacySerialDocRef(adminDb, company_code, listId, itemId, serial);

    const [ledgerSnap, legacySnap] = await Promise.all([
      transaction.get(ledgerRef),
      transaction.get(legacyRef),
    ]);

    const ledgerExists = Boolean(ledgerSnap && ledgerSnap.exists);
    const legacyExists = Boolean(legacySnap && legacySnap.exists);

    const ledgerData = ledgerExists ? (typeof ledgerSnap.data === 'function' ? ledgerSnap.data() : ledgerSnap.data) : null;
    const legacyData = legacyExists ? (typeof legacySnap.data === 'function' ? legacySnap.data() : legacySnap.data) : null;

    const status = ledgerData?.status || legacyData?.status;
    const exists = ledgerExists || legacyExists;
    const ledgerWh = ledgerData?.warehouse_id || ledgerData?.list_id;

    if (actionType === 'add') {
      if (exists && status === 'IN') {
        throw new SerialStateError('SERIAL_ALREADY_IN', `시리얼 ${serial}은(는) 이미 입고된 상태입니다.`);
      }
    } else if (actionType === 'subtract') {
      if (ledgerExists && ledgerWh && ledgerWh !== listId) {
        throw new SerialStateError('SERIAL_WRONG_WAREHOUSE', `시리얼 ${serial}은(는) 다른 창고(${ledgerWh})의 재고입니다.`);
      }
      if (!exists || status !== 'IN') {
        throw new SerialStateError('SERIAL_NOT_IN_STOCK', `시리얼 ${serial}은(는) 출고 가능한 재고가 아닙니다.`);
      }
    }
  }
}

export function applySerialWritesInTx(
  transaction: any,
  adminDb: any,
  company_code: string,
  listId: string,
  itemId: string,
  actionType: 'add' | 'subtract',
  verifiedUid: string,
  serverTimestamp: any,
  serials?: string[],
  memo?: string
): void {
  if (!serials || serials.length === 0) return;

  serials.forEach((serial: string) => {
    const legacyRef = getLegacySerialDocRef(adminDb, company_code, listId, itemId, serial);
    const ledgerRef = getSerialLedgerDocRef(adminDb, company_code, itemId, serial);

    const isAdd = actionType === 'add';
    const status = isAdd ? 'IN' : 'OUT';
    const action = isAdd ? 'RECEIVED' : 'OUT';

    if (isAdd) {
      transaction.set(legacyRef, {
        serial_number: serial,
        status: 'IN',
        created_at: serverTimestamp,
        created_by: verifiedUid,
      });
    } else {
      transaction.update(legacyRef, {
        status: 'OUT',
        updated_at: serverTimestamp,
        updated_by: verifiedUid,
      });
    }

    const event = {
      at: Timestamp.now(),
      action,
      ref: listId,
      by: verifiedUid,
      ...(memo ? { memo } : {}),
    };

    transaction.set(
      ledgerRef,
      {
        item_id: itemId,
        serial,
        status,
        warehouse_id: listId,
        list_id: listId,
        updated_at: serverTimestamp,
        history: FieldValue.arrayUnion(event),
      },
      { merge: true }
    );
  });
}
