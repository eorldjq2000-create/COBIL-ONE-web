import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import type { ImportShipment, ImportCustomsInfo } from '@/lib/trade/imports/types';
import { assertValidImportTransition } from '@/lib/trade/imports/statusTransition';
import { allocateLandedCost } from '@/lib/trade/imports/landedCost';

export async function recordCustomsDeclaration(
  company_code: string,
  id: string,
  customs: ImportCustomsInfo
): Promise<ImportShipment> {
  const db = getFirestore();
  const docRef = db.collection('Companies').doc(company_code).collection('ImportShipments').doc(id);

  const snap = await docRef.get();
  if (!snap.exists) {
    throw new Error('수입 건을 찾을 수 없습니다.');
  }

  const shipment = snap.data() as ImportShipment;

  if (shipment.status !== 'CLEARED') {
    assertValidImportTransition(shipment.status, 'CLEARED');
  }

  const allocated = allocateLandedCost(
    shipment.lines,
    {
      duty: customs.duty,
      vat: customs.vat,
      fee: customs.fee,
      costs: shipment.costs || [],
    },
    shipment.allocation_method || 'VALUE',
    { fx_rate: shipment.fx_rate_at_po }
  );

  const updates: Record<string, any> = {
    customs,
    lines: allocated.lines,
    status: 'CLEARED',
    updated_at: FieldValue.serverTimestamp(),
  };

  await docRef.update(updates);
  return { ...shipment, ...updates };
}
