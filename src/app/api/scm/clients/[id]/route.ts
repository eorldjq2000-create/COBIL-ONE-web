import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { verifyUser } from "@/lib/api-auth";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { client_name, contact, email, warehouse_ids } = await req.json();
    const { id } = await params;

    // BOLA Protection
    const { status, userData, error } = await verifyUser(req);
    if (status !== 200 || !userData) {
      return NextResponse.json({ error: error || "Unauthorized" }, { status: 401 });
    }

    const company_code = userData.company_code;
    if (!company_code || !id || !client_name) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const docRef = adminDb.collection("Companies").doc(company_code).collection("Clients").doc(id);
    await docRef.update({
      client_name,
      contact: contact || "",
      email: email || "",
      warehouse_ids: warehouse_ids || ['ALL'],
    });

    return NextResponse.json({ message: "Client updated successfully" }, { status: 200 });
  } catch (error: any) {
    console.error("[SECURITY_LOG] Update Client Error:", error);
    return NextResponse.json({ error: "Internal Server Error (Code: 500-A)" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;

    // BOLA Protection
    const { status, userData, error } = await verifyUser(req);
    if (status !== 200 || !userData) {
      return NextResponse.json({ error: error || "Unauthorized" }, { status: 401 });
    }

    const company_code = userData.company_code;
    if (!company_code || !id) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const docRef = adminDb.collection("Companies").doc(company_code).collection("Clients").doc(id);
    await docRef.delete();

    return NextResponse.json({ message: "Client deleted successfully" }, { status: 200 });
  } catch (error: any) {
    console.error("[SECURITY_LOG] Delete Client Error:", error);
    return NextResponse.json({ error: "Internal Server Error (Code: 500-A)" }, { status: 500 });
  }
}
