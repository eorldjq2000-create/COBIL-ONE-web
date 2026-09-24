import { adminDb } from '@/lib/firebase-admin';
import { FieldValue, Query } from 'firebase-admin/firestore';
import { normalizeSalesOrder } from '@/lib/sales/salesAggregation';

export interface CumulativeClientBalance {
  totalSales: number;
  totalCollected: number;
}

export interface SalesSnapshotData {
  monthly_sales_amount: number;
  monthly_sales_count: number;
  monthly_collections_amount: number;
  monthly_collections_count: number;
  cumulative_client_balances: Record<string, CumulativeClientBalance>;
  updated_at: FieldValue;
}

/**
 * 특정 월(YYYY-MM)의 영업/수금 스냅샷을 생성합니다.
 * 멱등성을 보장하며, 이전 달 스냅샷이 없으면 누적 데이터를 처음부터 전체 스캔하여 자가 복구(Self-healing)합니다.
 */
export async function generateSalesSnapshot(company_code: string, targetMonth: string) {
  const companyRef = adminDb.collection('Companies').doc(company_code);
  const snapshotRef = companyRef.collection('sales_snapshots').doc(targetMonth);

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
  const prevSnapshotDoc = await companyRef.collection('sales_snapshots').doc(prevMonthStr).get();

  let baseBalances: Record<string, CumulativeClientBalance> = {};
  let isFullScanRequired = false;

  if (prevSnapshotDoc.exists) {
    const prevData = prevSnapshotDoc.data() as SalesSnapshotData;
    baseBalances = prevData.cumulative_client_balances || {};
  } else {
    // 이전 달 스냅샷이 없으면(최초 실행 또는 단절), 이번 달 종료일까지 전체를 스캔하여 복구
    isFullScanRequired = true;
    console.log(`[SalesSnapshot] ${prevMonthStr} 스냅샷 누락. 전체 기간 스캔 수행 (Self-healing).`);
  }

  // 2. 쿼리 범위 설정
  let salesQuery = companyRef.collection('SalesOrders');
  let collectionsQuery = companyRef.collection('Collections');

  // isFullScanRequired가 아니면 이번 달 데이터만 쿼리 (Firestore string comparison on YYYY-MM-DD)
  // 'created_at'이나 'date' 필드가 문자열 'YYYY-MM-DD' 형식인지, Timestamp인지 확인 필요.
  // 영업 모듈 코드 분석 결과, SalesOrders는 'created_at'(Timestamp)을 쓰고, Collections는 'date'(String YYYY-MM-DD)를 씁니다.

  let salesSnapshotQuery: Query = salesQuery;
  let collectionsSnapshotQuery: Query = collectionsQuery;

  if (!isFullScanRequired) {
    // SalesOrders (Timestamp filtering)
    const startDate = new Date(`${startDateStr}T00:00:00+09:00`);
    const endDate = new Date(`${endDateStr}T00:00:00+09:00`);
    salesSnapshotQuery = salesQuery
      .where('created_at', '>=', startDate)
      .where('created_at', '<', endDate);

    // Collections (String filtering YYYY-MM-DD)
    // endDateStr is the 1st of next month, so '<' will include up to the last day of this month
    collectionsSnapshotQuery = collectionsQuery
      .where('date', '>=', startDateStr)
      .where('date', '<', endDateStr);
  } else {
    // 풀스캔 모드: 이번 달 마지막 날짜 이전의 모든 데이터 조회
    const endDate = new Date(`${endDateStr}T00:00:00+09:00`);
    salesSnapshotQuery = salesQuery.where('created_at', '<', endDate);
    collectionsSnapshotQuery = collectionsQuery.where('date', '<', endDateStr);
  }

  const [salesSnap, collectionsSnap] = await Promise.all([
    salesSnapshotQuery.get(),
    collectionsSnapshotQuery.get()
  ]);

  let monthlySalesAmount = 0;
  let monthlySalesCount = 0;
  let monthlyCollectionsAmount = 0;
  let monthlyCollectionsCount = 0;

  // 깊은 복사 (Mutation 방지)
  const cumulativeBalances = JSON.parse(JSON.stringify(baseBalances)) as Record<string, CumulativeClientBalance>;

  // 3. 수주 데이터 집계
  salesSnap.docs.forEach(doc => {
    const data = doc.data();
    const normalized = normalizeSalesOrder(data);
    if (normalized.isEligible) {
      const clientName = normalized.clientName;
      const amount = normalized.amount;
      
      // 이번 달 통계 합산 (풀스캔 모드일지라도, 당월 통계는 당월 데이터로만 집계해야 함)
      // created_at이 targetMonth에 속하는지 체크
      const createdAtDate = data.created_at?.toDate();
      const isThisMonth = createdAtDate && createdAtDate.getTime() >= new Date(`${startDateStr}T00:00:00+09:00`).getTime();
      
      if (isFullScanRequired) {
         if (isThisMonth) {
            monthlySalesAmount += amount;
            monthlySalesCount += 1;
         }
      } else {
         monthlySalesAmount += amount;
         monthlySalesCount += 1;
      }

      if (!cumulativeBalances[clientName]) {
        cumulativeBalances[clientName] = { totalSales: 0, totalCollected: 0 };
      }
      cumulativeBalances[clientName].totalSales += amount;
    }
  });

  // 4. 수금 데이터 집계
  collectionsSnap.docs.forEach(doc => {
    const data = doc.data();
    const clientName = data.client || '기타';
    const amount = Number(data.amount) || 0;
    
    // date (String YYYY-MM-DD)
    const isThisMonth = data.date && data.date >= startDateStr;
    
    if (isFullScanRequired) {
      if (isThisMonth) {
        monthlyCollectionsAmount += amount;
        monthlyCollectionsCount += 1;
      }
    } else {
      monthlyCollectionsAmount += amount;
      monthlyCollectionsCount += 1;
    }

    if (!cumulativeBalances[clientName]) {
      cumulativeBalances[clientName] = { totalSales: 0, totalCollected: 0 };
    }
    cumulativeBalances[clientName].totalCollected += amount;
  });

  // 5. 스냅샷 문서 저장 (멱등성 보장)
  const snapshotData: SalesSnapshotData = {
    monthly_sales_amount: monthlySalesAmount,
    monthly_sales_count: monthlySalesCount,
    monthly_collections_amount: monthlyCollectionsAmount,
    monthly_collections_count: monthlyCollectionsCount,
    cumulative_client_balances: cumulativeBalances,
    updated_at: FieldValue.serverTimestamp()
  };

  await snapshotRef.set(snapshotData, { merge: true });

  console.log(`[SalesSnapshot] ${company_code} - ${targetMonth} 생성 완료.`);
  return snapshotData;
}

/**
 * 특정 월(YYYY-MM)의 영업 실적 스냅샷을 읽어옵니다.
 * 스냅샷 문서가 없으면 null을 반환합니다. (0으로 지어내지 않음)
 */
export async function getMonthlySalesActual(
  company_code: string,
  month: string
): Promise<{ amount: number | null; updated_at: Date | null; invalidSnapshot?: boolean } | null> {
  const doc = await adminDb.collection('Companies').doc(company_code).collection('sales_snapshots').doc(month).get();
  if (!doc.exists) return null;
  const data = doc.data();
  if (!data) return null;
  const rawAmount = data.monthly_sales_amount;
  const isFinite = typeof rawAmount === 'number' && Number.isFinite(rawAmount);
  const amount = isFinite ? rawAmount : null;
  const rawUpdated = data.updated_at;
  const updated_at = rawUpdated && typeof rawUpdated.toDate === 'function' ? rawUpdated.toDate() : rawUpdated instanceof Date ? rawUpdated : null;
  return { amount, updated_at, invalidSnapshot: !isFinite };
}
