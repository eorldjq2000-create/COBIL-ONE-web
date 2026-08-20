import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { FieldValue } from 'firebase-admin/firestore';
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";

async function verifyAuth(req: NextRequest) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new Error("Unauthorized");
  }
  const token = authHeader.split("Bearer ")[1];
  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) throw new Error("Project ID missing");
  const decodedToken = await verifyFirebaseIdToken(token, projectId);
  
  const userDoc = await adminDb.collection("Users").doc(decodedToken.uid).get();
  return { decodedToken, userProfile: userDoc.data() };
}

export async function POST(req: NextRequest) {
  try {
    const { decodedToken, userProfile } = await verifyAuth(req);
    const body = await req.json();
    // eslint-disable-next-line no-restricted-syntax -- payload body key fallback compatibility for clients sending companyCode
    const company_code = body.company_code || body.companyCode;
    const { listId, item, type, qty, memo, newUnit, idempotencyKey } = body;

    if (!company_code || !listId || !item || typeof qty !== 'number' || !idempotencyKey) {
      return NextResponse.json({ success: false, error: "Missing required fields (including idempotencyKey)" }, { status: 400 });
    }

    if (userProfile?.company_code !== company_code) {
      return NextResponse.json({ success: false, error: "Forbidden: Company code mismatch" }, { status: 403 });
    }

    const itemRef = adminDb.collection("Companies").doc(company_code).collection("Lists").doc(listId).collection("Items").doc(item.item_id);
    const idempotencyRef = adminDb.collection("IdempotencyKeys").doc(idempotencyKey);
    
    let isDuplicate = false;
    
    await adminDb.runTransaction(async (transaction: any) => {
      const idempDoc = await transaction.get(idempotencyRef);
      if (idempDoc.exists) {
        isDuplicate = true;
        return; // Skip transaction to avoid double spending
      }

      const itemDoc = await transaction.get(itemRef);
      if (!itemDoc.exists) throw new Error("Document does not exist!");
      
      const currentQty = itemDoc.data()?.quantity || 0;
      let newQty = currentQty;
      
      // If type is provided, it's an IN/OUT transaction. If not, it's a direct quantity override.
      let txType = type;
      let diff = qty;
      
      if (txType) {
        if (txType === "IN") {
          newQty += qty;
        } else {
          if (currentQty < qty) throw new Error("재고가 부족합니다.");
          newQty -= qty;
        }
      } else {
        // Direct override (e.g. from handleSaveQuantityAndUnit)
        newQty = qty;
        diff = Math.abs(qty - currentQty);
        txType = qty > currentQty ? "IN" : (qty < currentQty ? "OUT" : null);
      }

      const safetyStock = itemDoc.data()?.safety_stock || 0;
      const status = newQty <= safetyStock ? (newQty === 0 ? "품절" : "부족") : "정상";

      interface ItemUpdatePayload {
        quantity: number;
        status: string;
        updated_at: FirebaseFirestore.FieldValue;
        unit?: string;
      }

      const updatePayload: ItemUpdatePayload = {
        quantity: newQty,
        status,
        updated_at: FieldValue.serverTimestamp()
      };
      if (newUnit) updatePayload.unit = newUnit;

      transaction.update(itemRef, updatePayload);

      // Only add transaction log if quantity actually changed
      if (txType && diff > 0) {
        const txLogRef = adminDb.collection("Companies").doc(company_code).collection("Inventory_Transactions").doc();
        transaction.set(txLogRef, {
          company_code,
          list_id: listId,
          item_id: item.item_id,
          item_name: item.item_name,
          sku_code: item.sku_code || null,
          type: txType,
          quantity: diff,
          prev_quantity: currentQty,
          next_quantity: newQty,
          memo: memo || "관리자 직접 재고수정",
          created_at: FieldValue.serverTimestamp(),
          created_by: decodedToken.uid || null,
          manager_name: userProfile?.user_name || null
        });
      }

      transaction.create(idempotencyRef, {
        created_at: FieldValue.serverTimestamp(),
        ttl: new Date(Date.now() + 24 * 60 * 60 * 1000) // 24-hour TTL
      });
    });

    if (isDuplicate) {
      return NextResponse.json({ success: true, message: "Transaction completed successfully (Idempotent replay)" }, { status: 200 });
    }

    return NextResponse.json({ success: true, message: "Transaction completed successfully" }, { status: 200 });
  } catch (error: any) {
    console.error("Inventory Transaction Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: error.message === "Unauthorized" ? 401 : 500 });
  }
}
