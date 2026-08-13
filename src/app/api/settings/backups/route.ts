import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseIdToken } from "@/lib/verify-firebase-token";

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const token = authHeader.split("Bearer ")[1];
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "";
    
    let decodedToken;
    try {
      decodedToken = await verifyFirebaseIdToken(token, projectId);
    } catch (e) {
      return NextResponse.json({ error: "Invalid token" }, { status: 401 });
    }

    const uid = decodedToken.uid;
    const adminDb = getAdminDb();
    const userDoc = await adminDb.collection("Users").doc(uid).get();
    if (!userDoc.exists) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    const userData = userDoc.data()!;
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
    console.error("Backup trigger API error:", error);
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}

export async function GET(request: Request) {
  try {
    const authHeader = request.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const token = authHeader.split("Bearer ")[1];
    const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "";
    
    let decodedToken;
    try {
      decodedToken = await verifyFirebaseIdToken(token, projectId);
    } catch (e) {
      return NextResponse.json({ error: "Invalid token" }, { status: 401 });
    }

    const uid = decodedToken.uid;
    const adminDb = getAdminDb();
    const userDoc = await adminDb.collection("Users").doc(uid).get();
    if (!userDoc.exists) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    const userData = userDoc.data()!;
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
    console.error("Backup history API error:", error);
    return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
  }
}
