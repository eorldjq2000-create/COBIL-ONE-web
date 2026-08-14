import { adminDb } from '@/lib/firebase-admin';
import { FieldValue, Query } from 'firebase-admin/firestore';

export interface ProductionSnapshotData {
  monthly_completed_count: number;
  cumulative_completed_count: number;
  updated_at: FieldValue;
}

/**
 * 특정 월(YYYY-MM)의 생산 완료 스냅샷을 생성합니다.
 * 멱등성을 보장하며, 이전 달 스냅샷이 없으면 누적 데이터를 처음부터 전체 스캔하여 자가 복구(Self-healing)합니다.
 */
export async function generateProductionSnapshot(company_code: string, targetMonth: string) {
  const companyRef = adminDb.collection('Companies').doc(company_code);
  const snapshotRef = companyRef.collection('production_snapshots').doc(targetMonth);

  // 대상 월의 시작일과 종료일 계산 (KST 기준)
  const [yearStr, monthStr] = targetMonth.split('-');
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStr, 10);
  
  // startOfMonth: targetMonth 1일 00:00:00 (KST 기준 UTC)
  // endOfMonth: targetMonth 다음달 1일 00:00:00 (KST 기준 UTC)
  const startDateStr = `${targetMonth}-01`;
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextMonthYear = month === 12 ? year + 1 : year;
  const endDateStr = `${nextMonthYear}-${String(nextMonth).padStart(2, '0')}-01`;

  // 1. 이전 달 스냅샷 조회
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevMonthYear = month === 1 ? year - 1 : year;
  const prevMonthStr = `${prevMonthYear}-${String(prevMonth).padStart(2, '0')}`;
  const prevSnapshotDoc = await companyRef.collection('production_snapshots').doc(prevMonthStr).get();

  let baseCumulativeCount = 0;
  let isFullScanRequired = false;

  if (prevSnapshotDoc.exists) {
    const prevData = prevSnapshotDoc.data() as ProductionSnapshotData;
    baseCumulativeCount = prevData.cumulative_completed_count || 0;
  } else {
    // 이전 달 스냅샷이 없으면(최초 실행 또는 단절), 이번 달 종료일까지 전체를 스캔하여 복구
    isFullScanRequired = true;
    console.log(`[ProductionSnapshot] ${prevMonthStr} 스냅샷 누락. 전체 기간 스캔 수행 (Self-healing).`);
  }

  // 2. 쿼리 범위 설정
  let ordersQuery = companyRef.collection('ProductionOrders').where('status', '==', 'COMPLETED');

  let snapshotQuery: Query = ordersQuery;

  if (!isFullScanRequired) {
    // 이번 달 완료된 데이터만 쿼리
    // 참고: COMPLETED 상태로 변경된 시점을 추적하려면 updated_at을 사용해야 하지만, 
    // 여기서는 단순함을 위해 created_at(생산지시일) 기준으로 통계를 냅니다.
    const startDate = new Date(`${startDateStr}T00:00:00+09:00`);
    const endDate = new Date(`${endDateStr}T00:00:00+09:00`);
    snapshotQuery = ordersQuery
      .where('created_at', '>=', startDate)
      .where('created_at', '<', endDate);
  } else {
    // 풀스캔 모드: 이번 달 마지막 날짜 이전의 모든 완료 데이터 조회
    const endDate = new Date(`${endDateStr}T00:00:00+09:00`);
    snapshotQuery = ordersQuery.where('created_at', '<', endDate);
  }

  const orderSnap = await snapshotQuery.get();

  let monthlyCompletedCount = 0;
  let cumulativeCompletedCount = baseCumulativeCount;

  orderSnap.docs.forEach(doc => {
    const data = doc.data();
    
    // created_at이 targetMonth에 속하는지 체크
    const createdAtDate = data.created_at?.toDate();
    const isThisMonth = createdAtDate && createdAtDate.getTime() >= new Date(`${startDateStr}T00:00:00+09:00`).getTime();
    
    if (isFullScanRequired) {
      cumulativeCompletedCount += 1;
      if (isThisMonth) {
        monthlyCompletedCount += 1;
      }
    } else {
      monthlyCompletedCount += 1;
      cumulativeCompletedCount += 1;
    }
  });

  // 3. 스냅샷 문서 저장 (멱등성 보장)
  const snapshotData: ProductionSnapshotData = {
    monthly_completed_count: monthlyCompletedCount,
    cumulative_completed_count: cumulativeCompletedCount,
    updated_at: FieldValue.serverTimestamp()
  };

  await snapshotRef.set(snapshotData, { merge: true });

  console.log(`[ProductionSnapshot] ${company_code} - ${targetMonth} 생성 완료.`);
  return snapshotData;
}
