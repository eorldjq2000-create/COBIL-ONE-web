import type { Firestore, DocumentReference } from "firebase-admin/firestore";

export type CompanyItem = {
  id: string;
  listId: string;
  ref: DocumentReference;
  data: Record<string, unknown>;
};

// ponytail: 회사 품목 전체를 한 번에 읽는다 — 품목 수천 건 회사가 생기면 페이지 단위로
export async function listCompanyItems(db: Firestore, cc: string): Promise<CompanyItem[]> {
  const snapshot = await db.collectionGroup("Items").where("company_code", "==", cc).get();
  const items: CompanyItem[] = [];

  for (const doc of snapshot.docs) {
    const data = doc.data() as Record<string, unknown>;
    if (data.is_deleted === true) {
      continue;
    }
    const parts = doc.ref.path.split("/");
    if (
      parts.length === 6 &&
      parts[0] === "Companies" &&
      parts[1] === cc &&
      parts[2] === "Lists" &&
      parts[4] === "Items"
    ) {
      items.push({
        id: doc.id,
        listId: parts[3],
        ref: doc.ref,
        data,
      });
    }
  }

  return items;
}

export function calculateItemStatus(quantity: number, safetyStock: number): "정상" | "부족" | "품절" {
  if (quantity <= 0) return "품절";
  if (quantity < safetyStock) return "부족";
  return "정상";
}
