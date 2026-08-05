import { doc, getDoc, setDoc, collection, query, where, getDocs, runTransaction } from "firebase/firestore";
import { db } from "@/lib/firebase";

export interface InventoryLot {
  lot_id: string;
  item_code: string;
  company_code: string;
  qty: number;
  quality_status: "AVAILABLE" | "ON_HOLD" | "REJECTED" | "EXPIRING_SOON";
  hold_reason?: string;
  manufactured_date?: string;
  expiration_date?: string;
  is_allocated?: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * LOT 번호 생성 및 이력 적재
 */
export async function createInventoryLot(
  companyCode: string,
  itemCode: string,
  lotId: string,
  qty: number,
  manufacturedDate?: string,
  expirationDate?: string
): Promise<void> {
  const lotRef = doc(db, "Companies", companyCode, "InventoryLots", lotId);
  const now = new Date().toISOString();
  await setDoc(lotRef, {
    lot_id: lotId,
    item_code: itemCode,
    company_code: companyCode,
    qty,
    quality_status: "AVAILABLE",
    manufactured_date: manufacturedDate || now,
    expiration_date: expirationDate || "",
    is_allocated: false,
    created_at: now,
    updated_at: now,
  });
}

/**
 * 품질 하자 발생 시 해당 LOT 재고 원자적 동결 (Quality Hold Lock)
 */
export async function applyQualityHold(
  companyCode: string,
  lotId: string,
  reason: string,
  operatorUid: string
): Promise<boolean> {
  const lotRef = doc(db, "Companies", companyCode, "InventoryLots", lotId);
  try {
    await runTransaction(db, async (transaction) => {
      const lotDoc = await transaction.get(lotRef);
      if (!lotDoc.exists()) {
        throw new Error(`LOT #${lotId} not found`);
      }
      transaction.update(lotRef, {
        quality_status: "ON_HOLD",
        hold_reason: reason,
        updated_at: new Date().toISOString(),
        hold_by: operatorUid,
      });
    });
    return true;
  } catch (error) {
    console.error("[Quality Hold Error]", error);
    return false;
  }
}

/**
 * Firestore Transaction 기반 Race Condition 방어 선입선출(FIFO) LOT 원자적 선점
 */
export async function getFifoLotCandidateTransaction(
  companyCode: string,
  itemCode: string,
  requestedQty: number
): Promise<InventoryLot | null> {
  const lotsRef = collection(db, "Companies", companyCode, "InventoryLots");
  const q = query(
    lotsRef,
    where("item_code", "==", itemCode),
    where("quality_status", "==", "AVAILABLE"),
    where("is_allocated", "==", false)
  );
  
  const snap = await getDocs(q);
  if (snap.empty) return null;

  // 가장 오래된 입고일(manufactured_date/created_at) 순 정렬 (FIFO)
  const sortedDocs = snap.docs.map(d => d.data() as InventoryLot).sort((a, b) => {
    return new Date(a.manufactured_date || a.created_at).getTime() - new Date(b.manufactured_date || b.created_at).getTime();
  });

  const candidate = sortedDocs.find(l => l.qty >= requestedQty);
  if (!candidate) return null;

  // runTransaction으로 원자적 is_allocated 선점 마킹
  const targetRef = doc(db, "Companies", companyCode, "InventoryLots", candidate.lot_id);
  try {
    await runTransaction(db, async (transaction) => {
      const tDoc = await transaction.get(targetRef);
      if (!tDoc.exists() || tDoc.data().is_allocated === true) {
        throw new Error("LOT busy or already allocated");
      }
      transaction.update(targetRef, {
        is_allocated: true,
        updated_at: new Date().toISOString(),
      });
    });
    return candidate;
  } catch (err) {
    console.error("[FIFO Allocation Error]", err);
    return null;
  }
}

/**
 * 유통기한 30일 임박 LOT 자동 감지 & EXPIRING_SOON 배지 처리
 */
export function checkExpirationAlert(lot: InventoryLot): "NORMAL" | "EXPIRING_SOON" | "EXPIRED" {
  if (!lot.expiration_date) return "NORMAL";
  const expTime = new Date(lot.expiration_date).getTime();
  const now = Date.now();
  const diffDays = (expTime - now) / (1000 * 60 * 60 * 24);

  if (diffDays <= 0) return "EXPIRED";
  if (diffDays <= 30) return "EXPIRING_SOON";
  return "NORMAL";
}
