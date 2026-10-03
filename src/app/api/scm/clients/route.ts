import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { verifyUser } from "@/lib/api-auth";
import { checkWritePermission } from "@/utils/permissions";
import { canOverrideCreditLimit } from "@/services/sales.service";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { client_name, contact, email, warehouse_ids, credit_limit } = body;

    // 1. Verify User and extract company_code server-side (BOLA Protection)
    const { status, userData, uid, error } = await verifyUser(req);
    if (status !== 200 || !userData || !uid) {
      return NextResponse.json({ error: error || "Unauthorized" }, { status: 401 });
    }

    const company_code = userData.company_code;
    if (!company_code || !client_name) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const isMasterOrAdmin = userData.role === 'master' || userData.role === 'admin';
    if (!isMasterOrAdmin) {
      const [canSales, canWh] = await Promise.all([
        checkWritePermission(uid, company_code, 'canWriteSales', adminDb),
        checkWritePermission(uid, company_code, 'canManageWarehouse', adminDb),
      ]);
      if (!canSales && !canWh) {
        return NextResponse.json({ error: "CLIENT_WRITE_FORBIDDEN" }, { status: 403 });
      }
    }

    let validatedCreditLimit = 0;
    if (credit_limit !== undefined) {
      if (typeof credit_limit !== 'number' || !Number.isInteger(credit_limit) || credit_limit < 0) {
        return NextResponse.json({ error: "Invalid credit_limit" }, { status: 400 });
      }
      if (credit_limit !== 0 && !canOverrideCreditLimit(userData)) {
        return NextResponse.json({ error: "CREDIT_LIMIT_FORBIDDEN" }, { status: 403 });
      }
      validatedCreditLimit = credit_limit;
    }

    // 2. Perform DB write securely
    const newClientRef = adminDb.collection("Companies").doc(company_code).collection("Clients").doc();
    
    await newClientRef.set({
      client_name,
      contact: contact || "",
      email: email || "",
      warehouse_ids: warehouse_ids || ['ALL'],
      credit_limit: validatedCreditLimit,
      company_code,
      created_at: new Date().toISOString()
    });

    return NextResponse.json({ message: "Client added successfully", id: newClientRef.id }, { status: 201 });
  } catch (error: unknown) {
    return apiError(error);
  }
}
