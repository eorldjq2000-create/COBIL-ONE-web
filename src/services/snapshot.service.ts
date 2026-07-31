import { getAdminDb } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";

export async function createMonthlyInventorySnapshot(companyCode: string) {
  const db = getAdminDb();
  
  // 1. 현재 시점 재고 마스터 원장 전체 조회
  const itemsSnapshot = await db
    .collection(`Companies/${companyCode}/Master_Items`)
    .get();

  let totalValuation = 0;
  let totalCount = 0;

  itemsSnapshot.forEach((doc) => {
    const data = doc.data();
    const stock = Number(data.current_stock || 0);
    const unitPrice = Number(data.unit_price || 0);
    
    // 원화(KRW) 정수 연산으로 부동소수점 오차 방지
    totalValuation += Math.floor(stock * unitPrice);
    totalCount += stock;
  });

  // 2. 현재 연월 계산 (예: "2026-07")
  const now = new Date();
  const yearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  const snapshotRef = db
    .collection(`Companies/${companyCode}/inventory_snapshots`)
    .doc(yearMonth);

  // 3. 멱등성 보장 덮어쓰기 (Set with merge)
  await snapshotRef.set({
    company_code: companyCode,
    snapshot_year_month: yearMonth,
    snapshot_date: now.toISOString(),
    total_valuation_amount: totalValuation,
    total_item_count: totalCount,
    created_at: FieldValue.serverTimestamp(),
  }, { merge: true });

  return { yearMonth, totalValuation, totalCount };
}
