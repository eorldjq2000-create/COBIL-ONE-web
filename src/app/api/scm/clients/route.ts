import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebaseAdmin";
import { verifyUser } from "@/lib/api-auth";

export async function POST(req: NextRequest) {
  try {
    const { client_name, contact, email, warehouse_ids } = await req.json();

    // 1. Verify User and extract company_code server-side (BOLA Protection)
    const { status, userData, error } = await verifyUser(req);
    if (status !== 200 || !userData) {
      return NextResponse.json({ error: error || "Unauthorized" }, { status: 401 });
    }

    const companyCode = userData.company_code;
    if (!companyCode || !client_name) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    // 2. Perform DB write securely
    const newClientRef = adminDb.collection("Companies").doc(companyCode).collection("Clients").doc();
    
    await newClientRef.set({
      client_name,
      contact: contact || "",
      email: email || "",
      warehouse_ids: warehouse_ids || ['ALL'],
      company_code: companyCode,
      created_at: new Date().toISOString()
    });

    return NextResponse.json({ message: "Client added successfully", id: newClientRef.id }, { status: 201 });
  } catch (error: any) {
    console.error("[SECURITY_LOG] Add Client Error:", error);
    return NextResponse.json({ error: "Internal Server Error (Code: 500-A)" }, { status: 500 });
  }
}
