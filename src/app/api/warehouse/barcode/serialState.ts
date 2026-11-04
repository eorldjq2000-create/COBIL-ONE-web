/**
 * serialState.ts
 * 바코드 입/출고 트랜잭션 내 시리얼 번호 상태 검증 및 반영
 */

export class SerialStateError extends Error {
  code: 'SERIAL_ALREADY_IN' | 'SERIAL_NOT_IN_STOCK';
  status: 409;

  constructor(code: 'SERIAL_ALREADY_IN' | 'SERIAL_NOT_IN_STOCK', message?: string) {
    super(message || (code === 'SERIAL_ALREADY_IN' ? '이미 입고된 시리얼입니다.' : '출고 가능한 시리얼이 아닙니다.'));
    this.name = 'SerialStateError';
    this.code = code;
    this.status = 409;
  }
}

export function getSerialDocRef(
  adminDb: any,
  company_code: string,
  listId: string,
  itemId: string,
  serial: string
) {
  return adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('Lists')
    .doc(listId)
    .collection('Items')
    .doc(itemId)
    .collection('Serials')
    .doc(serial);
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
    const sDocRef = getSerialDocRef(adminDb, company_code, listId, itemId, serial);
    const snap = await transaction.get(sDocRef);
    const exists = Boolean(snap && (typeof snap.exists === 'boolean' ? snap.exists : snap.exists));
    const data = exists ? (typeof snap.data === 'function' ? snap.data() : snap.data) : null;
    const status = data?.status;

    if (actionType === 'add') {
      if (exists && status === 'IN') {
        throw new SerialStateError('SERIAL_ALREADY_IN', `시리얼 ${serial}은(는) 이미 입고된 상태입니다.`);
      }
    } else if (actionType === 'subtract') {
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
  serials?: string[]
): void {
  if (!serials || serials.length === 0) return;

  if (actionType === 'add') {
    serials.forEach((serial: string) => {
      const sDocRef = getSerialDocRef(adminDb, company_code, listId, itemId, serial);
      transaction.set(sDocRef, {
        serial_number: serial,
        status: 'IN',
        created_at: serverTimestamp,
        created_by: verifiedUid,
      });
    });
  } else if (actionType === 'subtract') {
    serials.forEach((serial: string) => {
      const sDocRef = getSerialDocRef(adminDb, company_code, listId, itemId, serial);
      transaction.update(sDocRef, {
        status: 'OUT',
        updated_at: serverTimestamp,
        updated_by: verifiedUid,
      });
    });
  }
}
