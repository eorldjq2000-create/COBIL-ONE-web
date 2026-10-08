import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { verifyUser } from "@/lib/api-auth";
import { readBranchSwitch, scopeAdminQuery } from "@/lib/branch/serverScope";
import { branchScope } from "@/lib/branch/branchScope";

function serializeDate(val: unknown): string | null {
  if (!val) return null;
  if (typeof val === "string") return val;
  if (val instanceof Date) return val.toISOString();
  if (typeof (val as { toDate?: () => Date }).toDate === "function") {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return String(val);
}

export async function GET(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json(
        { error: auth.error || "Unauthorized" },
        { status: auth.status || 401 }
      );
    }

    const company_code = auth.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: "회사 코드가 없습니다." }, { status: 400 });
    }

    const switchOn = await readBranchSwitch(adminDb, company_code);
    const scope = branchScope(auth.userData, switchOn);

    const { searchParams } = new URL(req.url);
    const listId = searchParams.get("listId");
    const itemId = searchParams.get("itemId");

    if (!listId || !itemId) {
      return NextResponse.json(
        { error: "listId와 itemId는 필수 파라미터입니다." },
        { status: 400 }
      );
    }

    const itemRef = adminDb
      .collection("Companies")
      .doc(company_code)
      .collection("Lists")
      .doc(listId)
      .collection("Items")
      .doc(itemId);

    const itemSnap = await itemRef.get();
    if (!itemSnap.exists) {
      return NextResponse.json({ error: "해당 품목을 찾을 수 없습니다." }, { status: 404 });
    }

    const itemData = (itemSnap.data() || {}) as Record<string, unknown>;
    if (itemData.is_deleted === true) {
      return NextResponse.json({ error: "삭제된 품목입니다." }, { status: 404 });
    }

    const txCol = adminDb
      .collection("Companies")
      .doc(company_code)
      .collection("Inventory_Transactions");

    const baseTxQuery = txCol.where("item_id", "==", itemId);
    const scopedTxQuery = scope === "ALL" ? baseTxQuery : scopeAdminQuery(baseTxQuery, scope);

    const querySnap = await scopedTxQuery.limit(500).get();

    type TxRecord = Record<string, unknown> & {
      id: string;
      created_at: string | null;
      list_id?: unknown;
    };

    const rawDocs: TxRecord[] = (
      querySnap.docs as Array<{ id: string; data: () => Record<string, unknown> }>
    ).map((doc) => {
      const d = doc.data();
      return {
        id: doc.id,
        ...d,
        created_at: serializeDate(d.created_at),
      };
    });

    const filtered = rawDocs.filter(
      (tx: TxRecord) => !tx.list_id || tx.list_id === listId
    );

    filtered.sort((a: TxRecord, b: TxRecord) => {
      const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
      const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
      return timeB - timeA;
    });

    const transactions = filtered.slice(0, 200);

    const rawHistory = Array.isArray(itemData.price_history)
      ? (itemData.price_history as Array<Record<string, unknown>>)
      : [];

    const price_history = rawHistory.map((h) => ({
      ...h,
      changed_at: serializeDate(h.changed_at),
    }));

    return NextResponse.json(
      {
        item: {
          item_id: itemSnap.id,
          item_name: typeof itemData.item_name === "string" ? itemData.item_name : "",
          quantity: Number(itemData.quantity ?? 0),
          unit: typeof itemData.unit === "string" ? itemData.unit : "",
          price: Number(itemData.price ?? 0),
        },
        transactions,
        price_history,
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error("Item History API Error:", error);
    return NextResponse.json({ error: "서버 오류가 발생했습니다." }, { status: 500 });
  }
}
