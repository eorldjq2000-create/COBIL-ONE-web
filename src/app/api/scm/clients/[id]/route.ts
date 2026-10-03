import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { verifyUser } from "@/lib/api-auth";
import { checkWritePermission } from "@/utils/permissions";
import { canOverrideCreditLimit } from "@/services/sales.service";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const body = await req.json();
    const { client_name, contact, email, warehouse_ids, credit_limit } = body;
    const { id } = await params;

    // BOLA Protection
    const { status, userData, uid, error } = await verifyUser(req);
    if (status !== 200 || !userData || !uid || !userData.company_code) {
      return NextResponse.json({ error: error || "Unauthorized" }, { status: 401 });
    }

    const company_code = userData.company_code;
    if (!id || !client_name) {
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

    if (credit_limit !== undefined) {
      if (typeof credit_limit !== 'number' || !Number.isInteger(credit_limit) || credit_limit < 0) {
        return NextResponse.json({ error: "Invalid credit_limit" }, { status: 400 });
      }
      if (!canOverrideCreditLimit(userData)) {
        return NextResponse.json({ error: "CREDIT_LIMIT_FORBIDDEN" }, { status: 403 });
      }
    }

    const docRef = adminDb.collection("Companies").doc(company_code).collection("Clients").doc(id);
    const updateData: Record<string, unknown> = {
      client_name,
      contact: contact || "",
      email: email || "",
      warehouse_ids: warehouse_ids || ['ALL'],
    };
    if (credit_limit !== undefined) {
      updateData.credit_limit = credit_limit;
    }
    await docRef.update(updateData);

    return NextResponse.json({ message: "Client updated successfully" }, { status: 200 });
  } catch (error: unknown) {
    return apiError(error);
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;

    // BOLA Protection
    const { status, userData, uid, error } = await verifyUser(req);
    if (status !== 200 || !userData || !uid || !userData.company_code) {
      return NextResponse.json({ error: error || "Unauthorized" }, { status: 401 });
    }

    const company_code = userData.company_code;
    if (!id) {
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

    const docRef = adminDb.collection("Companies").doc(company_code).collection("Clients").doc(id);
    await docRef.delete();

    return NextResponse.json({ message: "Client deleted successfully" }, { status: 200 });
  } catch (error: unknown) {
    return apiError(error);
  }
}
