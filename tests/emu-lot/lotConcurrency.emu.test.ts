import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { initializeApp, getApps, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { executeShipment } from '@/lib/logistics/executeShipment';
import { applyStockChangeInTx, createStockTxBuffer } from '@/lib/inventory/applyStockChange';
import { readLotOutCtx } from '@/lib/inventory/lots/wireLotOut';

describe('lotConcurrency emulator integration tests', () => {
  let db: Firestore;
  const cc = 'COMP_LOT_CONCUR';
  const warehouse_id = 'WH_LOT_1';
  const item_id = 'ITEM_LOT_1';

  beforeAll(() => {
    const projectId = 'demo-cobil-lot';
    process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
    process.env.GCLOUD_PROJECT = projectId;

    const existingApp = getApps().find((a: App) => a.name === 'lot-emu');
    const app = existingApp || initializeApp({ projectId }, 'lot-emu');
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

  async function clearAll() {
    const compRef = db.collection('Companies').doc(cc);
    await clearCollection(compRef.collection('InventoryLots'));
    await clearCollection(compRef.collection('Shipments'));
    await clearCollection(compRef.collection('Inventory_Transactions'));
    await clearCollection(compRef.collection('LotMovements'));
    await clearCollection(compRef.collection('LotMonthStats'));
    await clearCollection(compRef.collection('config'));
    await clearCollection(compRef.collection('clientReceivables'));

    const soSnap = await compRef.collection('SalesOrders').get();
    for (const so of soSnap.docs) {
      await clearCollection(so.ref.collection('Items'));
      await so.ref.delete();
    }

    const whSnap = await compRef.collection('Lists').get();
    for (const wh of whSnap.docs) {
      await clearCollection(wh.ref.collection('Items'));
      await wh.ref.delete();
    }
  }

  async function seedBaseData(cfg: { itemQty?: number; lotAssignedQty?: number; l1Qty?: number; policy?: 'WARN' | 'BLOCK' } = {}) {
    const itemQty = cfg.itemQty ?? 10;
    const lotAssignedQty = cfg.lotAssignedQty ?? 5;
    const l1Qty = cfg.l1Qty ?? 5;
    const policy = cfg.policy ?? 'WARN';

    await db.collection('Companies').doc(cc).collection('config').doc('warehouse').set({
      lot_policy: policy,
      lot_warn_pct: 10,
    });

    await db.collection('Companies').doc(cc).collection('Lists').doc(warehouse_id).collection('Items').doc(item_id).set({
      item_name: 'LOT동시성품목',
      quantity: itemQty,
      lot_assigned_qty: lotAssignedQty,
      lot_tracked: true,
      is_food: false,
      sku_code: 'SKU_LOT_1',
    });

    if (l1Qty > 0) {
      await db.collection('Companies').doc(cc).collection('InventoryLots').doc('L1').set({
        warehouse_id,
        inventory_item_id: item_id,
        lot_scheme: 'V2',
        is_open: true,
        lot_number: 'LOT-001',
        lot_remaining_qty: l1Qty,
        hold_qty: 0,
        expiration_date: '2099-12-31',
      });
    }

    await seedSalesOrder('SO-1', 'SO-101', 10);
  }

  async function seedSalesOrder(soId: string, orderNo: string, qty = 10) {
    await db.collection('Companies').doc(cc).collection('SalesOrders').doc(soId).set({
      order_number: orderNo,
      status: 'WAITING_SHIPMENT',
      branch_id: '본사',
      client_name: '테스트고객사',
      client_id: 'CLI-1',
      items: [
        {
          item_id,
          item_name: 'LOT동시성품목',
          quantity: qty,
          shipped_qty: 0,
          remaining_qty: qty,
          price: 1000,
        },
      ],
    });
  }

  function makeShipmentOptions(soId: string, shId: string, shipQty: number, lots?: Array<{ lot_id: string; qty: number }>, extra: Record<string, any> = {}) {
    const soRef = db.collection('Companies').doc(cc).collection('SalesOrders').doc(soId);
    const shRef = db.collection('Companies').doc(cc).collection('Shipments').doc(shId);
    const lines = [
      {
        item_key: item_id,
        qty: shipQty,
        ...(lots ? { lots } : {}),
      },
    ];
    return {
      company_code: cc,
      salesOrderId: soId,
      warehouseId: warehouse_id,
      salesOrderRef: soRef,
      shipmentRef: shRef,
      shipmentNo: `SH-${shId}`,
      uid: 'user-admin',
      userRole: 'admin',
      userBranch: '본사',
      requestHash: `hash-${shId}`,
      lines,
      lot: {
        lines,
        ...(extra.lot_ack_unassigned !== undefined ? { lot_ack_unassigned: extra.lot_ack_unassigned } : {}),
      },
      ...extra,
    };
  }

  async function assertLotInvariants() {
    const itemSnap = await db.collection('Companies').doc(cc).collection('Lists').doc(warehouse_id).collection('Items').doc(item_id).get();
    const itemData = itemSnap.data();
    const assigned = itemData?.lot_assigned_qty ?? 0;

    const lotsSnap = await db.collection('Companies').doc(cc).collection('InventoryLots').get();
    let openV2Sum = 0;
    for (const doc of lotsSnap.docs) {
      const d = doc.data();
      const rem = d.lot_remaining_qty ?? 0;
      expect(rem).toBeGreaterThanOrEqual(0);
      if (d.lot_scheme === 'V2' && d.is_open === true && d.inventory_item_id === item_id) {
        openV2Sum += rem;
      }
    }
    expect(assigned).toBe(openV2Sum);
  }

  beforeEach(async () => {
    await clearAll();
  });

  it('1. 같은 LOT(L1 잔량 5)에서 두 출하가 동시에 각 3개 -> 하나 성공, 하나 409 LOT_SHORT', async () => {
    await seedBaseData({ itemQty: 10, lotAssignedQty: 5, l1Qty: 5 });
    await seedSalesOrder('SO-2', 'SO-102', 10);

    const opt1 = makeShipmentOptions('SO-1', 'SH-1', 3, [{ lot_id: 'L1', qty: 3 }]);
    const opt2 = makeShipmentOptions('SO-2', 'SH-2', 3, [{ lot_id: 'L1', qty: 3 }]);

    const results = await Promise.allSettled([executeShipment(db, opt1), executeShipment(db, opt2)]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const err: any = (rejected[0] as PromiseRejectedResult).reason;
    const errString = `${err?.code ?? ''} ${err?.message ?? ''}`;
    expect(errString).toContain('LOT_SHORT');

    const l1Snap = await db.collection('Companies').doc(cc).collection('InventoryLots').doc('L1').get();
    expect(l1Snap.data()?.lot_remaining_qty).toBe(2);

    const itemSnap = await db.collection('Companies').doc(cc).collection('Lists').doc(warehouse_id).collection('Items').doc(item_id).get();
    expect(itemSnap.data()?.lot_assigned_qty).toBe(2);
    expect(itemSnap.data()?.quantity).toBe(7);

    const txSnap = await db.collection('Companies').doc(cc).collection('Inventory_Transactions').where('type', '==', 'OUT').get();
    expect(txSnap.docs).toHaveLength(1);
    expect(txSnap.docs[0].data()?.quantity).toBe(3);

    await assertLotInvariants();
  });

  it('2. 같은 LOT 에서 동시에 2+2(잔량 5) -> 둘 다 성공, 잔량 1, OUT 2건', async () => {
    await seedBaseData({ itemQty: 10, lotAssignedQty: 5, l1Qty: 5 });
    await seedSalesOrder('SO-2', 'SO-102', 10);

    const opt1 = makeShipmentOptions('SO-1', 'SH-1', 2, [{ lot_id: 'L1', qty: 2 }]);
    const opt2 = makeShipmentOptions('SO-2', 'SH-2', 2, [{ lot_id: 'L1', qty: 2 }]);

    const [res1, res2] = await Promise.all([executeShipment(db, opt1), executeShipment(db, opt2)]);
    expect(res1.shipmentId).toBeDefined();
    expect(res2.shipmentId).toBeDefined();

    const l1Snap = await db.collection('Companies').doc(cc).collection('InventoryLots').doc('L1').get();
    expect(l1Snap.data()?.lot_remaining_qty).toBe(1);

    const itemSnap = await db.collection('Companies').doc(cc).collection('Lists').doc(warehouse_id).collection('Items').doc(item_id).get();
    expect(itemSnap.data()?.lot_assigned_qty).toBe(1);
    expect(itemSnap.data()?.quantity).toBe(6);

    const txSnap = await db.collection('Companies').doc(cc).collection('Inventory_Transactions').where('type', '==', 'OUT').get();
    expect(txSnap.docs).toHaveLength(2);

    await assertLotInvariants();
  });

  it('3. 출하(L1 3개)와 지점 이동(TRANSFER_OUT 3개) 동시 -> 잔량 음수 0, 합계 감소 <= 5', async () => {
    await seedBaseData({ itemQty: 10, lotAssignedQty: 5, l1Qty: 5 });

    const optShip = makeShipmentOptions('SO-1', 'SH-1', 3, [{ lot_id: 'L1', qty: 3 }]);
    const runShipment = () => executeShipment(db, optShip);

    const runTransferOut = async () => {
      return await db.runTransaction(async (transaction: any) => {
        const buffer = createStockTxBuffer();
        const sourceItemRef = db.collection('Companies').doc(cc).collection('Lists').doc(warehouse_id).collection('Items').doc(item_id);
        const sourceDoc = await transaction.get(sourceItemRef);
        if (!sourceDoc.exists) throw new Error('Item not found');
        const sourceData = sourceDoc.data();
        const lotCtx = await readLotOutCtx(transaction, db, cc, warehouse_id, item_id, sourceData);
        const currentQty = Number(sourceData?.quantity || 0);
        const outTxRef = db.collection('Companies').doc(cc).collection('Inventory_Transactions').doc();

        applyStockChangeInTx(transaction, buffer, {
          itemRef: sourceItemRef,
          item: sourceData,
          prevQty: currentQty,
          nextQty: currentQty - 3,
          fallbackName: sourceData?.item_name || '',
          itemExtra: { updated_at: new Date() },
          itRef: outTxRef,
          itDoc: {
            company_code: cc, item_id, item_name: sourceData?.item_name || '',
            list_id: warehouse_id, type: 'OUT', sub_type: '지점이동', quantity: 3,
            previous_quantity: currentQty, new_quantity: currentQty - 3, memo: 'BRANCH_TRANSFER_OUT',
          },
          lotPurpose: 'TRANSFER_OUT',
          lotPlan: { consumes: [{ lot_id: 'L1', qty: 3 }] },
          lotCtx,
          actor: { uid: 'user-transfer', role: 'admin' },
        });
      });
    };

    const results = await Promise.allSettled([runShipment(), runTransferOut()]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const err: any = (rejected[0] as PromiseRejectedResult).reason;
    const errString = `${err?.code ?? ''} ${err?.message ?? ''}`;
    expect(errString).toContain('LOT_SHORT');

    const l1Snap = await db.collection('Companies').doc(cc).collection('InventoryLots').doc('L1').get();
    const remaining = l1Snap.data()?.lot_remaining_qty ?? 0;
    expect(remaining).toBeGreaterThanOrEqual(0);
    expect(remaining).toBe(2);

    const itemSnap = await db.collection('Companies').doc(cc).collection('Lists').doc(warehouse_id).collection('Items').doc(item_id).get();
    const currentQty = itemSnap.data()?.quantity ?? 0;
    const totalReduction = 10 - currentQty;
    expect(totalReduction).toBeLessThanOrEqual(5);
    expect(totalReduction).toBe(3);

    await assertLotInvariants();
  });

  it('4. 같은 Idempotency-Key 직접 출하 2개 동시 -> 출하 1건, 차감 1회', async () => {
    await seedBaseData({ itemQty: 10, lotAssignedQty: 5, l1Qty: 5 });

    const key = 'idem-concur-test-key-1234';
    const targetShRef = db.collection('Companies').doc(cc).collection('Shipments').doc(`SHP_${key}`);
    const reqHash = 'same-request-hash-constant';
    const lines = [{ item_key: item_id, qty: 3, lots: [{ lot_id: 'L1', qty: 3 }] }];

    const optA = {
      company_code: cc,
      salesOrderId: 'SO-1',
      warehouseId: warehouse_id,
      salesOrderRef: db.collection('Companies').doc(cc).collection('SalesOrders').doc('SO-1'),
      shipmentRef: targetShRef,
      shipmentNo: 'SH-IDEM-01',
      uid: 'user-admin',
      userRole: 'admin',
      userBranch: '본사',
      key,
      requestHash: reqHash,
      lines,
      lot: { lines },
    };
    const optB = { ...optA };

    const [resA, resB] = await Promise.all([executeShipment(db, optA), executeShipment(db, optB)]);
    expect(resA.shipmentId).toBe(targetShRef.id);
    expect(resB.shipmentId).toBe(targetShRef.id);

    const idempotentFlags = [Boolean(resA.idempotent), Boolean(resB.idempotent)];
    expect(idempotentFlags.filter(Boolean)).toHaveLength(1);

    const shipSnap = await db.collection('Companies').doc(cc).collection('Shipments').get();
    expect(shipSnap.docs).toHaveLength(1);
    expect(shipSnap.docs[0].id).toBe(targetShRef.id);

    const l1Snap = await db.collection('Companies').doc(cc).collection('InventoryLots').doc('L1').get();
    expect(l1Snap.data()?.lot_remaining_qty).toBe(2);

    const itemSnap = await db.collection('Companies').doc(cc).collection('Lists').doc(warehouse_id).collection('Items').doc(item_id).get();
    expect(itemSnap.data()?.quantity).toBe(7);
    expect(itemSnap.data()?.lot_assigned_qty).toBe(2);

    const txSnap = await db.collection('Companies').doc(cc).collection('Inventory_Transactions').where('type', '==', 'OUT').get();
    expect(txSnap.docs).toHaveLength(1);

    await assertLotInvariants();
  });

  it('5. 미지정 ACK 출하 2개 동시(잔량 0 LOT) -> OUT_UNASSIGNED open 합 및 LotMonthStats 정합', async () => {
    await seedBaseData({ itemQty: 10, lotAssignedQty: 0, l1Qty: 0, policy: 'WARN' });
    await seedSalesOrder('SO-2', 'SO-102', 10);

    await db.collection('Companies').doc(cc).collection('InventoryLots').doc('L0').set({
      warehouse_id,
      inventory_item_id: item_id,
      lot_scheme: 'V2',
      is_open: false,
      lot_number: 'LOT-ZERO',
      lot_remaining_qty: 0,
      hold_qty: 0,
      expiration_date: '2099-12-31',
    });

    const linesA = [{ item_key: item_id, qty: 2 }];
    const linesB = [{ item_key: item_id, qty: 2 }];

    const optA = {
      company_code: cc,
      salesOrderId: 'SO-1',
      warehouseId: warehouse_id,
      salesOrderRef: db.collection('Companies').doc(cc).collection('SalesOrders').doc('SO-1'),
      shipmentRef: db.collection('Companies').doc(cc).collection('Shipments').doc('SH-U1'),
      shipmentNo: 'SH-U1',
      uid: 'user-admin',
      userRole: 'admin',
      userBranch: '본사',
      requestHash: 'hash-u1',
      lines: linesA,
      lot: {
        lines: linesA,
        lot_ack_unassigned: true,
      },
    };

    const optB = {
      company_code: cc,
      salesOrderId: 'SO-2',
      warehouseId: warehouse_id,
      salesOrderRef: db.collection('Companies').doc(cc).collection('SalesOrders').doc('SO-2'),
      shipmentRef: db.collection('Companies').doc(cc).collection('Shipments').doc('SH-U2'),
      shipmentNo: 'SH-U2',
      uid: 'user-admin',
      userRole: 'admin',
      userBranch: '본사',
      requestHash: 'hash-u2',
      lines: linesB,
      lot: {
        lines: linesB,
        lot_ack_unassigned: true,
      },
    };

    const [resA, resB] = await Promise.all([executeShipment(db, optA), executeShipment(db, optB)]);
    expect(resA.shipmentId).toBe('SH-U1');
    expect(resB.shipmentId).toBe('SH-U2');

    const mvSnap = await db.collection('Companies').doc(cc).collection('LotMovements').where('type', '==', 'OUT_UNASSIGNED').get();
    expect(mvSnap.docs.length).toBeGreaterThanOrEqual(1);
    let sumOpenQty = 0;
    for (const doc of mvSnap.docs) {
      const data = doc.data();
      expect(data.unresolved).toBe(true);
      sumOpenQty += Number(data.open_qty || 0);
    }
    expect(sumOpenQty).toBe(4);

    const statsSnap = await db.collection('Companies').doc(cc).collection('LotMonthStats').get();
    expect(statsSnap.empty).toBe(false);
    let totalUnassignedQty = 0;
    let totalUnassignedShipments = 0;
    for (const doc of statsSnap.docs) {
      const data = doc.data();
      totalUnassignedQty += Number(data.unassigned_qty || 0);
      totalUnassignedShipments += Number(data.unassigned_shipments || 0);
    }
    expect(totalUnassignedQty).toBe(4);
    expect(totalUnassignedShipments).toBe(2);

    const itemSnap = await db.collection('Companies').doc(cc).collection('Lists').doc(warehouse_id).collection('Items').doc(item_id).get();
    expect(itemSnap.data()?.quantity).toBe(6);
    expect(itemSnap.data()?.lot_assigned_qty).toBe(0);

    await assertLotInvariants();
  });
});
