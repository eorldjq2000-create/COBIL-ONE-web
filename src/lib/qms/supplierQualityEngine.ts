import { getAdminDb } from '@/lib/firebase-admin';

export interface SupplierQualityReport {
  supplierId: string;
  supplierName: string;
  totalInspections: number;
  passedInspections: number;
  failedInspections: number;
  passRatePercent: number;
  qualityGrade: 'A' | 'B' | 'C' | 'D';
  orderBlockRecommended: boolean;
  notes: string;
}

export interface AllSuppliersQualityReport {
  suppliers: SupplierQualityReport[];
  unassignedCount: number;
  sampledInspections: number;
}

export interface GradeCalculation {
  passRatePercent: number;
  qualityGrade: 'A' | 'B' | 'C' | 'D';
  orderBlockRecommended: boolean;
  notes: string;
}

export function gradeFromCounts(total: number, passed: number): GradeCalculation {
  const failed = total - passed;
  const passRatePercent = total > 0 ? Math.round((passed / total) * 100 * 10) / 10 : 100;
  let qualityGrade: 'A' | 'B' | 'C' | 'D' = 'A';
  let orderBlockRecommended = false;
  let notes = '우수 공급사입니다.';

  if (total >= 3) {
    if (passRatePercent < 90) {
      qualityGrade = 'D';
      orderBlockRecommended = true;
      notes = '불합격률 10% 초과로 인해 신규 발주 제한이 권고되는 D등급 공급사입니다.';
    } else if (passRatePercent < 95) {
      qualityGrade = 'C';
      notes = '품질 주의 대상(C등급) 공급사입니다. 수입 검사 시료수 확대가 필요합니다.';
    } else if (passRatePercent < 98) {
      qualityGrade = 'B';
      notes = '양호한 수준(B등급)의 공급사입니다.';
    }
  } else {
    qualityGrade = failed > 0 ? 'C' : 'A';
    notes = failed > 0 ? '데이터 부족 + 불합격 이력 있음, 주의 관찰 필요' : '데이터 부족, 관찰 필요';
  }

  return { passRatePercent, qualityGrade, orderBlockRecommended, notes };
}

/**
 * 공급사 수입검사 이력 기반 품질 평가(SQM) 엔진
 */
export async function evaluateSupplierQuality(params: {
  company_code: string;
  supplierId: string;
}): Promise<SupplierQualityReport> {
  const { company_code, supplierId } = params;
  if (!supplierId) {
    const err = new Error('supplierId is required');
    (err as any).status = 400;
    throw err;
  }

  const adminDb = getAdminDb();
  let supplierName = supplierId;
  try {
    const clientSnap = await adminDb.collection('Companies').doc(company_code).collection('Clients').doc(supplierId).get();
    if (clientSnap.exists) {
      const clientData = clientSnap.data();
      supplierName = clientData?.client_name || clientData?.name || supplierId;
    }
  } catch {
    supplierName = supplierId;
  }

  const inspSnap = await adminDb.collection('Companies').doc(company_code).collection('qms_inspection_results').where('inspection_type', '==', 'INCOMING').limit(200).get();
  let totalInspections = 0;
  let passedInspections = 0;
  let failedInspections = 0;

  for (const doc of inspSnap.docs) {
    const data = doc.data();
    if (data.status === 'PENDING_INSPECTION' || data.status === 'CANCELLED') continue;
    if (data.lot?.supplier_id === supplierId || data.item?.supplier_id === supplierId) {
      totalInspections++;
      if (data.judgment === 'PASS' || data.effective_judgment === 'CONDITIONAL_PASS') {
        passedInspections++;
      } else {
        failedInspections++;
      }
    }
  }

  const grade = gradeFromCounts(totalInspections, passedInspections);
  return { supplierId, supplierName, totalInspections, passedInspections, failedInspections, ...grade };
}

/**
 * 전 공급사 수입검사 품질 평가(SQM) 일괄 분석
 */
export async function evaluateAllSuppliers(params: {
  company_code: string;
}): Promise<AllSuppliersQualityReport> {
  const { company_code } = params;
  const adminDb = getAdminDb();

  const inspSnap = await adminDb.collection('Companies').doc(company_code).collection('qms_inspection_results').where('inspection_type', '==', 'INCOMING').limit(200).get();
  const sampledInspections = inspSnap.docs.length;
  let unassignedCount = 0;
  const supplierCounts = new Map<string, { total: number; passed: number; failed: number }>();

  for (const doc of inspSnap.docs) {
    const data = doc.data();
    if (data.status === 'PENDING_INSPECTION' || data.status === 'CANCELLED') continue;

    const supplierId = data.lot?.supplier_id ?? data.item?.supplier_id;
    if (!supplierId) {
      unassignedCount++;
      continue;
    }

    let record = supplierCounts.get(supplierId);
    if (!record) {
      record = { total: 0, passed: 0, failed: 0 };
      supplierCounts.set(supplierId, record);
    }
    record.total++;
    if (data.judgment === 'PASS' || data.effective_judgment === 'CONDITIONAL_PASS') {
      record.passed++;
    } else {
      record.failed++;
    }
  }

  const supplierIds = Array.from(supplierCounts.keys());
  const nameMap = new Map<string, string>();
  if (supplierIds.length > 0 && supplierIds.length <= 100) {
    try {
      const clientsColl = adminDb.collection('Companies').doc(company_code).collection('Clients');
      const refs = supplierIds.map((id) => clientsColl.doc(id));
      const clientSnaps = await adminDb.getAll(...refs);
      for (const snap of clientSnaps) {
        if (snap.exists) {
          const clientData = snap.data();
          nameMap.set(snap.id, clientData?.client_name || clientData?.name || snap.id);
        } else {
          nameMap.set(snap.id, snap.id);
        }
      }
    } catch {
      // fallback
    }
  }

  const suppliers: SupplierQualityReport[] = supplierIds.map((supplierId) => {
    const counts = supplierCounts.get(supplierId)!;
    const grade = gradeFromCounts(counts.total, counts.passed);
    return {
      supplierId,
      supplierName: nameMap.get(supplierId) || supplierId,
      totalInspections: counts.total,
      passedInspections: counts.passed,
      failedInspections: counts.failed,
      ...grade,
    };
  });

  suppliers.sort((a, b) => a.passRatePercent - b.passRatePercent);

  return { suppliers, unassignedCount, sampledInspections };
}
