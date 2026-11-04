import type { Firestore } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import {
  calculateStandardCost,
  RawBomDoc,
  RawInventoryItem,
  RawRoutingStep,
} from '@/lib/costing/standardCostEngine';
import type { StandardCostItem } from '@/lib/costing/types';
import { getCostSettings } from './costSettingsService';

export async function loadCostingMasterData(db: Firestore, company_code: string) {
  const companyRef = db.collection('Companies').doc(company_code);

  const [bomSnap, routingSnap, settings] = await Promise.all([
    companyRef.collection('BOM').get(),
    companyRef.collection('Production_Routings').get(),
    getCostSettings(db, company_code),
  ]);

  const boms: RawBomDoc[] = bomSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<RawBomDoc, 'id'>),
  }));

  const routings: RawRoutingStep[] = routingSnap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<RawRoutingStep, 'id'>),
  }));

  // 품목 마스터 로드 (Items 또는 Lists 하위 Items)
  const items: RawInventoryItem[] = [];
  try {
    const itemSnap = await companyRef.collection('Items').get();
    itemSnap.docs.forEach((d) => {
      const data = d.data();
      items.push({
        id: d.id,
        item_name: data.item_name || data.name,
        sku_code: data.sku_code || data.sku,
        standard_cost: data.standard_cost,
        standard_price: data.standard_price,
        moving_average_cost: data.moving_average_cost,
        cost_price: data.cost_price,
        price: data.price,
      });
    });
  } catch {
    // collection Items 없을 시 아래 서브컬렉션 계속
  }

  try {
    const groupSnap = await db.collectionGroup('Items').where('company_code', '==', company_code).get();
    groupSnap.docs.forEach((d) => {
      const data = d.data();
      if (!items.some((i) => i.id === d.id)) {
        items.push({
          id: d.id,
          item_name: data.item_name || data.name,
          sku_code: data.sku_code || data.sku,
          standard_cost: data.standard_cost,
          standard_price: data.standard_price,
          moving_average_cost: data.moving_average_cost,
          cost_price: data.cost_price,
          price: data.price,
        });
      }
    });
  } catch {
    // collectionGroup 없을 시 무시
  }

  return { boms, routings, items, settings };
}

export async function recalculateAllStandardCosts(
  db: Firestore,
  company_code: string,
  actor?: { uid: string }
): Promise<StandardCostItem[]> {
  const { boms, routings, items, settings } = await loadCostingMasterData(db, company_code);
  const results: StandardCostItem[] = [];
  const batch = db.batch();
  const stdCol = db.collection('Companies').doc(company_code).collection('StandardCosts');

  for (const bom of boms) {
    const calculated = calculateStandardCost(
      {
        id: bom.id,
        product_name: bom.product_name,
        product_code: bom.product_code,
      },
      boms,
      items,
      routings,
      settings
    );

    const docId = bom.id || bom.product_name;
    const docRef = stdCol.doc(docId);
    batch.set(docRef, {
      ...calculated,
      id: docId,
      updated_at: FieldValue.serverTimestamp(),
      updated_by: actor?.uid || 'system',
    });

    results.push({ ...calculated, id: docId });
  }

  if (results.length > 0) {
    await batch.commit();
  }

  return results;
}

export async function listStandardCosts(db: Firestore, company_code: string): Promise<StandardCostItem[]> {
  const snap = await db.collection('Companies').doc(company_code).collection('StandardCosts').get();
  return snap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<StandardCostItem, 'id'>),
  }));
}

export async function getStandardCost(
  db: Firestore,
  company_code: string,
  itemId: string
): Promise<StandardCostItem | null> {
  const snap = await db.collection('Companies').doc(company_code).collection('StandardCosts').doc(itemId).get();
  if (!snap.exists) return null;
  return {
    id: snap.id,
    ...(snap.data() as Omit<StandardCostItem, 'id'>),
  };
}
