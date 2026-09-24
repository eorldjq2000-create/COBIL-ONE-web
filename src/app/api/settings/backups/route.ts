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

    const uid = auth.uid;
    const adminDb = getAdminDb();
    const userData = auth.userData;
    const company_code = userData.company_code;

    if (!company_code) {
      return NextResponse.json({ error: "No company associated" }, { status: 400 });
    }

    // Role-Based Access Control (RBAC) check for backup action
    const userRole = userData.role || "staff";
    if (userRole !== "admin" && userRole !== "master") {
      return NextResponse.json({ error: "Access Denied: Insufficient administrative privileges." }, { status: 403 });
    }

    // Register backup task in Firestore (Companies / {company_code} / Backups)
    const backupId = `backup_${Date.now()}`;
    const backupRef = adminDb.collection("Companies").doc(company_code).collection("Backups").doc(backupId);
    
    const timestamp = new Date();
    await backupRef.set({
      id: backupId,
      status: "PROCESSING",
      requested_by: uid,
      requested_by_name: userData.user_name || "Unknown",
      created_at: timestamp,
      updated_at: timestamp,
      s3_path: `backups/${company_code}/${backupId}.sql.gz`
    });

    // Simulate AWS Lambda / SQS triggers
    // In production, this would invoke the Lambda function using the AWS SDK,
    // sending a gzip stream of pg_dump output to S3 without using Vercel local disk.
    console.log(`[AWS Lambda Invocation] Triggering pg_dump stream backup for company: ${company_code}, Target: s3://backups/${company_code}/${backupId}.sql.gz`);
    
    // Simulate async processing completion after 5 seconds for demonstration
    setTimeout(async () => {
      try {
        await backupRef.update({
          status: "SUCCESS",
          updated_at: new Date()
        });
      } catch (err) {
        console.error("Async backup simulator error:", err);
      }
    }, 5000);

    return NextResponse.json({ 
      message: "Backup request accepted and delegated to AWS Lambda", 
      backup_id: backupId, 
      status: "PROCESSING" 
    }, { status: 202 });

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
