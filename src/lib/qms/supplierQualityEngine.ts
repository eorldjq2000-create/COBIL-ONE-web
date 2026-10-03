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

/**
 * 공급사 수입검사 이력 기반 품질 평가(SQM) 엔진
 */
export async function evaluateSupplierQuality(params: {
  company_code: string;
  supplierId: string;
}): Promise<SupplierQualityReport> {
  const { company_code, supplierId } = params;

  const adminDb = getAdminDb();

  // 공급사 실제 이름 조회 (Companies/{company_code}/Clients/{supplierId})
  let supplierName = '공급사';
  if (supplierId) {
    try {
      const clientSnap = await adminDb
        .collection('Companies')
        .doc(company_code)
        .collection('Clients')
        .doc(supplierId)
        .get();

      if (clientSnap.exists) {
        const clientData = clientSnap.data();
        supplierName = clientData?.client_name || clientData?.name || supplierId;
      } else {
        supplierName = supplierId;
      }
    } catch {
      supplierName = supplierId || '공급사';
    }
  }

  const inspSnap = await adminDb
    .collection('Companies')
    .doc(company_code)
    .collection('qms_inspection_results')
    .where('inspection_type', '==', 'INCOMING')
    .limit(200)
    .get();

  let totalInspections = 0;
  let passedInspections = 0;
  let failedInspections = 0;

  for (const doc of inspSnap.docs) {
    const data = doc.data();
    if (data.status === 'PENDING_INSPECTION' || data.status === 'CANCELLED') {
      continue;
    }
    // 공급사 필터링 (품목 또는 lot 매핑)
    if (data.lot?.supplier_id === supplierId || data.item?.supplier_id === supplierId || !supplierId) {
      totalInspections++;
      if (data.judgment === 'PASS' || data.effective_judgment === 'CONDITIONAL_PASS') {
        passedInspections++;
      } else {
        failedInspections++;
      }
    }
  }

  const passRatePercent = totalInspections > 0
    ? Math.round((passedInspections / totalInspections) * 100 * 10) / 10
    : 100;

  let qualityGrade: 'A' | 'B' | 'C' | 'D' = 'A';
  let orderBlockRecommended = false;
  let notes = '우수 공급사입니다.';

  if (totalInspections >= 3) {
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
    // 검사 이력 3건 미만일 때의 처리
    if (failedInspections > 0) {
      qualityGrade = 'C';
      notes = '데이터 부족 + 불합격 이력 있음, 주의 관찰 필요';
    } else {
      qualityGrade = 'A';
      notes = '데이터 부족, 관찰 필요';
    }
  }

  return {
    supplierId,
    supplierName,
    totalInspections,
    passedInspections,
    failedInspections,
    passRatePercent,
    qualityGrade,
    orderBlockRecommended,
    notes,
  };
}
