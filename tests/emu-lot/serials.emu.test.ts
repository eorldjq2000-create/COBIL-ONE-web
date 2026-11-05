import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { initializeApp, getApps, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { runSerialBackfill } from '@/services/inventory/serials/backfillSerials';
import {
  validateShipmentSerialsInTx,
  applyShipmentSerialsInTx,
} from '@/services/inventory/serials/shipmentSerials';
import { applyReturnSerialsInTx } from '@/services/inventory/serials/returnSerials';

describe('serials emulator integration tests', () => {
  let db: Firestore;
  const cc = 'COMP_SERIAL_EMU';
  const warehouseId = 'WH_EMU_1';
  const itemId = 'ITEM_SERIAL_EMU';

  beforeAll(() => {
    const projectId = process.env.GCLOUD_PROJECT || 'demo-cobil-lot';
    process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
    process.env.GCLOUD_PROJECT = projectId;

    const existingApp = getApps().find((a: App) => a.name === 'serial-emu');
    const app = existingApp || initializeApp({ projectId }, 'serial-emu');
    db = getFirestore(app);
  });

  async function clearCollection(colRef: any) {
    const snap = await colRef.get();
    if (snap.empty) return;
    const batch = db.batch();
    for (const doc of snap.docs) {
      batch.delete(doc.ref);
    }
    await batch.commit();
  }

  beforeEach(async () => {
    const compRef = db.collection('Companies').doc(cc);
    await clearCollection(compRef.collection('SerialLedger'));
    await clearCollection(compRef.collection('Shipments'));
    await clearCollection(compRef.collection('Lists').doc(warehouseId).collection('Items'));
  });

  it('입고(백필) -> 출하 -> 반품 제품 함수 전체 사이클 실행 및 이력 추적 검증', async () => {
    const compRef = db.collection('Companies').doc(cc);
    const itemRef = compRef.collection('Lists').doc(warehouseId).collection('Items').doc(itemId);

    // 1. 품목 등록 및 레거시 Serials 문서 생성
    await itemRef.set({
      item_name: '에뮬레이터 검증 장비',
      serial_tracking: true,
      warranty_months: 12,
    });
    const serialDocRef = itemRef.collection('Serials').doc('SN-EMU-001');
    await serialDocRef.set({
      serial_number: 'SN-EMU-001',
      status: 'IN',
      created_at: Timestamp.now(),
    });

    // 2. 입고/백필 제품 함수 실행 (runSerialBackfill)
    const backfillResult = await runSerialBackfill(db, cc, 'user_inbound');
    expect(backfillResult.created).toBeGreaterThanOrEqual(1);

    const ledgerRef = compRef.collection('SerialLedger').doc(`${itemId}__SN-EMU-001`);
    const ledgerSnap1 = await ledgerRef.get();
    expect(ledgerSnap1.exists).toBe(true);
    expect(ledgerSnap1.data()?.status).toBe('IN');

    // 3. 출하 제품 함수 실행 (validateShipmentSerialsInTx + applyShipmentSerialsInTx)
    await db.runTransaction(async (tx) => {
      const plans = await validateShipmentSerialsInTx(
        tx,
        db,
        cc,
        warehouseId,
        [{ itemId, qty: 1, serials: ['SN-EMU-001'] }],
        {
          shipmentId: 'SHP_EMU_100',
          shipmentNo: 'SH-EMU-001',
          clientId: 'CLI_TEST',
          clientName: '에뮬고객사',
          uid: 'user_ship',
        }
      );
      expect(plans).toHaveLength(1);
      applyShipmentSerialsInTx(tx, plans);
    });

    const ledgerSnap2 = await ledgerRef.get();
    expect(ledgerSnap2.data()?.status).toBe('SHIPPED');
    expect(ledgerSnap2.data()?.shipment_id).toBe('SHP_EMU_100');
    expect(ledgerSnap2.data()?.client_name).toBe('에뮬고객사');

    // 4. 반품 제품 함수 실행 (applyReturnSerialsInTx)
    await db.runTransaction(async (tx) => {
      await applyReturnSerialsInTx(
        tx,
        db,
        cc,
        [{ item_id: itemId, serials: ['SN-EMU-001'], list_id: warehouseId }],
        true, // restock
        {
          returnId: 'RET_EMU_200',
          shipmentId: 'SHP_EMU_100',
          uid: 'user_ret',
          reasonCode: 'DEFECT_REPAIRED',
        }
      );
    });

    const ledgerSnap3 = await ledgerRef.get();
    expect(ledgerSnap3.data()?.status).toBe('IN');
    const history = ledgerSnap3.data()?.history || [];
    expect(history.length).toBeGreaterThanOrEqual(3);
    const actions = history.map((h: any) => h.action);
    expect(actions).toContain('RECEIVED');
    expect(actions).toContain('SHIPPED');
    expect(actions).toContain('RETURNED');
  });

  it('Firestore는 arrayUnion 내부 serverTimestamp 를 거부하고 Timestamp.now()는 정상 수용한다', async () => {
    const docRef = db.collection('Companies').doc(cc).collection('SerialLedger').doc('TEST__FAIL');
    expect(() => {
      docRef.set({
        history: FieldValue.arrayUnion({ at: FieldValue.serverTimestamp(), action: 'FAIL' }),
      }, { merge: true });
    }).toThrow(/cannot be used inside of an array|serverTimestamp/i);

    const docRefOk = db.collection('Companies').doc(cc).collection('SerialLedger').doc('TEST__OK');
    await docRefOk.set({
      item_id: 'ITEM_OK',
      serial: 'SN-OK',
      status: 'IN',
      updated_at: FieldValue.serverTimestamp(),
      history: FieldValue.arrayUnion({ at: Timestamp.now(), action: 'RECEIVED', by: 'u1' }),
    }, { merge: true });

    const snap = await docRefOk.get();
    expect(snap.exists).toBe(true);
    expect(snap.data()?.status).toBe('IN');
  });
});
