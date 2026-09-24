import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    return NextResponse.json({ error: 'BACKUP_NOT_AVAILABLE' }, { status: 501 });
  } catch (error: any) {
    return apiError(error);
  }
}

export async function GET(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.uid || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const adminDb = getAdminDb();
    const userData = auth.userData;
    const company_code = userData.company_code;

    if (!company_code) {
      return NextResponse.json({ error: "No company associated" }, { status: 400 });
    }

    const backupsRef = adminDb.collection("Companies").doc(company_code).collection("Backups");
    const snapshot = await backupsRef.orderBy("created_at", "desc").limit(20).get();

    const backups = snapshot.docs.map(doc => {
      const data = doc.data();
      return {
        id: doc.id,
        status: data.status,
        requested_by: data.requested_by,
        requested_by_name: data.requested_by_name,
        created_at: data.created_at?.toDate()?.toISOString(),
        updated_at: data.updated_at?.toDate()?.toISOString(),
        s3_path: data.s3_path
      };
    });

    return NextResponse.json({ backups });
  } catch (error: any) {
    return apiError(error);
  }
}
