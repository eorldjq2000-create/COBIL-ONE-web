import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";
import { FieldValue } from "firebase-admin/firestore";
import { cookies } from "next/headers";

function calculateStatus(quantity: number, safetyStock: number) {
  if (quantity <= 0) return "OUT_OF_STOCK";
  if (quantity <= safetyStock) return "LOW_STOCK";
  return "IN_STOCK";
}

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    let token = cookieStore.get("session_token")?.value;

    if (!token) {
      const authHeader = request.headers.get("Authorization");
      if (authHeader?.startsWith("Bearer ")) {
        token = authHeader.split("Bearer ")[1];
      }
    }

    if (!token) {
      return NextResponse.json({ error: "Unauthorized: Session token missing" }, { status: 401 });
    }

    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "";
    const decodedToken = await verifyFirebaseIdToken(token, projectId);

    if (!decodedToken) {
      return NextResponse.json({ error: "Unauthorized: Invalid token" }, { status: 401 });
    }

    const companyCode = decodedToken.company_code;
    if (!companyCode) {
      return NextResponse.json({ error: "Forbidden: No company code found in token" }, { status: 403 });
    }

    const payload = await request.json();
    const { listId, scannedItem, actionType, qty, memo, serialsToAdd, selectedSerialsToSubtract, userName } = payload;

    if (!listId || !scannedItem || !actionType || qty === undefined) {
      return NextResponse.json({ error: "Bad Request: Missing required parameters" }, { status: 400 });
    }

    const adminDb = getAdminDb();
    
    const itemRef = adminDb.collection("Companies").doc(companyCode).collection("Lists").doc(listId).collection("Items").doc(scannedItem.id);
    
    await adminDb.runTransaction(async (transaction) => {
      const snap = await transaction.get(itemRef);
      if (!snap.exists) throw new Error("Document missing");
      
      const currentData = snap.data();
      const currentQty = currentData?.quantity || 0;
      const currentSafety = currentData?.safety_stock || 0;
      
      if (actionType === 'subtract' && qty > currentQty) {
        throw new Error("INSUFFICIENT_STOCK");
      }
      
      const newQty = actionType === 'add' ? currentQty + qty : currentQty - qty;
      
      transaction.update(itemRef, {
        quantity: newQty,
        status: calculateStatus(newQty, currentSafety),
        updated_at: FieldValue.serverTimestamp()
      });
      
      // Log transaction
      const txRef = adminDb.collection("Companies").doc(companyCode).collection("Inventory_Transactions").doc();
      transaction.set(txRef, {
        company_code: companyCode,
        item_id: scannedItem.id,
        item_name: scannedItem.item_name,
        list_id: listId,
        type: actionType === 'add' ? 'IN' : 'OUT',
        quantity: qty,
        previous_quantity: currentQty,
        new_quantity: newQty,
        created_at: FieldValue.serverTimestamp(),
        created_by: decodedToken.uid,
        user_name: userName || "Unknown",
        memo: memo?.trim() || null,
        serials: actionType === 'add' ? (serialsToAdd || []) : (selectedSerialsToSubtract || [])
      });

      // Write serial numbers status
      if (actionType === 'add' && serialsToAdd) {
        serialsToAdd.forEach((serial: string) => {
          const sDocRef = adminDb.collection("Companies").doc(companyCode).collection("Lists").doc(listId).collection("Items").doc(scannedItem.id).collection("Serials").doc(serial);
          transaction.set(sDocRef, {
            serial_number: serial,
            status: "IN",
            created_at: FieldValue.serverTimestamp(),
            created_by: decodedToken.uid
          });
        });
      } else if (actionType === 'subtract' && selectedSerialsToSubtract) {
        selectedSerialsToSubtract.forEach((serial: string) => {
          const sDocRef = adminDb.collection("Companies").doc(companyCode).collection("Lists").doc(listId).collection("Items").doc(scannedItem.id).collection("Serials").doc(serial);
          transaction.update(sDocRef, {
            status: "OUT",
            updated_at: FieldValue.serverTimestamp(),
            updated_by: decodedToken.uid
          });
        });
      }
    });

    return NextResponse.json({ success: true, message: "Transaction completed successfully" });
  } catch (error: any) {
    console.error("Error in POST /api/warehouse/barcode:", error);
    if (error.message === "INSUFFICIENT_STOCK") {
      return NextResponse.json({ error: "INSUFFICIENT_STOCK" }, { status: 400 });
    }
    return NextResponse.json(
      { error: "Internal Server Error", details: error.message },
      { status: 500 }
    );
  }
}
