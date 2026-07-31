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
  return await verifyFirebaseIdToken(token, projectId);
}

export async function POST(req: NextRequest) {
  try {
    const decodedToken = await verifyAuth(req);
    const body = await req.json();
    const { companyCode, listId, folderId, ...itemData } = body;

    if (!companyCode || !listId || !folderId || !itemData.item_name) {
      return NextResponse.json({ success: false, error: "Missing required fields" }, { status: 400 });
    }

    const userDoc = await adminDb.collection("Users").doc(decodedToken.uid).get();
    if (userDoc.data()?.company_code !== companyCode) {
      return NextResponse.json({ success: false, error: "Forbidden: Company code mismatch" }, { status: 403 });
    }

    const docRef = adminDb.collection("Companies").doc(companyCode).collection("Lists").doc(listId).collection("Items").doc();
    await docRef.set({
      ...itemData,
      folder_id: folderId,
      company_code: companyCode,
      isDeleted: false,
      created_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp()
    });

    return NextResponse.json({ success: true, message: "Item created successfully", id: docRef.id }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: error.message === "Unauthorized" ? 401 : 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const decodedToken = await verifyAuth(req);
    const body = await req.json();
    const { companyCode, listId, itemId, updateData, isMultiMove } = body;

    if (!companyCode || !listId || (!itemId && !isMultiMove)) {
      return NextResponse.json({ success: false, error: "Missing required fields" }, { status: 400 });
    }

    const userDoc = await adminDb.collection("Users").doc(decodedToken.uid).get();
    if (userDoc.data()?.company_code !== companyCode) {
      return NextResponse.json({ success: false, error: "Forbidden: Company code mismatch" }, { status: 403 });
    }

    if (isMultiMove) {
      const { itemIds, folderId } = body;
      const batch = adminDb.batch();
      itemIds.forEach((id: string) => {
        const ref = adminDb.collection("Companies").doc(companyCode).collection("Lists").doc(listId).collection("Items").doc(id);
        batch.update(ref, { folder_id: folderId, updated_at: FieldValue.serverTimestamp() });
      });
      await batch.commit();
      return NextResponse.json({ success: true, message: "Items moved successfully" }, { status: 200 });
    }

    const docRef = adminDb.collection("Companies").doc(companyCode).collection("Lists").doc(listId).collection("Items").doc(itemId);
    await docRef.update({
      ...updateData,
      updated_at: FieldValue.serverTimestamp()
    });

    return NextResponse.json({ success: true, message: "Item updated successfully" }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: error.message === "Unauthorized" ? 401 : 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const decodedToken = await verifyAuth(req);
    const body = await req.json();
    const { companyCode, listId, itemId } = body;

    if (!companyCode || !listId || !itemId) {
      return NextResponse.json({ success: false, error: "Missing required fields" }, { status: 400 });
    }

    const userDoc = await adminDb.collection("Users").doc(decodedToken.uid).get();
    if (userDoc.data()?.company_code !== companyCode) {
      return NextResponse.json({ success: false, error: "Forbidden: Company code mismatch" }, { status: 403 });
    }

    const docRef = adminDb.collection("Companies").doc(companyCode).collection("Lists").doc(listId).collection("Items").doc(itemId);
    await docRef.update({
      isDeleted: true,
      deletedAt: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
      deletedBy: decodedToken.uid
    });

    return NextResponse.json({ success: true, message: "Item deleted successfully" }, { status: 200 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: error.message === "Unauthorized" ? 401 : 500 });
  }
}
