import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { verifyUser } from '@/lib/api-auth';
import { adminDb } from "@/lib/firebaseAdmin";
import { FieldValue } from 'firebase-admin/firestore';

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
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
    const user_company_code = auth.userData.company_code;
    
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
      uid: auth.uid
    });

    return NextResponse.json({ message: "Manual card transaction created successfully" }, { status: 200 });
  } catch (error: any) {
    return apiError(error);
  }
}
