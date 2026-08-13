import { NextRequest, NextResponse } from "next/server";
import { verifyFirebaseIdToken } from '@/lib/verify-firebase-token';
import { adminDb } from "@/lib/firebaseAdmin";
import { FieldValue } from 'firebase-admin/firestore';

export async function POST(req: NextRequest) {
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const token = authHeader.split("Bearer ")[1];
    let decodedToken;
    try {
      const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
    if (!projectId) throw new Error('Project ID missing');
    decodedToken = await verifyFirebaseIdToken(token, projectId);
    } catch (err) {
      return NextResponse.json({ error: "Invalid token" }, { status: 401 });
    }

    const { 
      company_code: raw_company_code, 
      idempotencyKey,
      cardNo,
      approvedAt,
      merchantName,
      amount,
      supplyValue,
      taxValue,
      deductibleStatus,
      categoryRecommendation
    } = await req.json();

    if (!raw_company_code || !amount || !merchantName) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    // [Multi-tenant Isolation]
    const userDoc = await adminDb.collection("Users").doc(decodedToken.uid).get();
    const user_company_code = userDoc.data()?.company_code;
    
    if (user_company_code !== raw_company_code) {
      return NextResponse.json({ error: "Forbidden: Company code mismatch" }, { status: 403 });
    }

    const company_code = user_company_code;

    // [Idempotency]
    if (idempotencyKey) {
      const lockRef = adminDb.collection("IdempotencyKeys").doc(idempotencyKey);
      try {
        await lockRef.create({
          created_at: new Date().toISOString(),
          action: "finance_card_manual_create"
        });
      } catch (err: any) {
        if (err.code === 6) { // ALREADY_EXISTS
          return NextResponse.json({ message: "Already processed" }, { status: 200 });
        }
        throw err;
      }
    }

    // Create CardTransaction
    const docRef = adminDb
      .collection("Companies")
      .doc(company_code)
      .collection("CardTransactions")
      .doc();

    await docRef.set({
      card_no: cardNo || '수동입력-법인카드',
      approved_at: approvedAt, // Already formatted by frontend (YYYY-MM-DD HH:mm:ss)
      merchant_name: merchantName,
      amount: Number(amount),
      supply_value: supplyValue,
      tax_value: taxValue,
      deductibleStatus,
      categoryRecommendation,
      entryType: "MANUAL",
      isScrapped: false,
      created_at: FieldValue.serverTimestamp(),
      uid: decodedToken.uid
    });

    return NextResponse.json({ message: "Manual card transaction created successfully" }, { status: 200 });
  } catch (error: any) {
    console.error("Manual Card Create Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
