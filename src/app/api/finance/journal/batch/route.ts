import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, getAdminApp } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { getMessaging } from 'firebase-admin/messaging';

export async function POST(req: NextRequest) {
  try {
    const { action, itemIds, fcmToken } = await req.json();

    const { uid, userData, status, error } = await verifyUser(req);
    if (status !== 200 || !userData) {
      return NextResponse.json({ error: error || "Unauthorized" }, { status: 401 });
    }
    
    const companyCode = userData.company_code;

    if (!companyCode || !itemIds || !Array.isArray(itemIds)) {
      return NextResponse.json({ error: "Missing required fields or invalid itemIds" }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const adminApp = getAdminApp();

    const jobId = adminDb.collection("Companies").doc(companyCode).collection("BatchJobs").doc().id;
    
    // Create job doc
    const jobRef = adminDb.collection("Companies").doc(companyCode).collection("BatchJobs").doc(jobId);
    await jobRef.set({
      id: jobId,
      action,
      totalItems: itemIds.length,
      processedItems: 0,
      status: "PENDING",
      createdAt: new Date().toISOString(),
      createdBy: uid
    });

    // Async processing function
    const processBatch = async () => {
      try {
        await jobRef.update({ status: "PROCESSING" });

        let processed = 0;
        let batch = adminDb.batch();
        for (const id of itemIds) {
          const docRef = adminDb.collection("Companies").doc(companyCode).collection("JournalEntries").doc(id);
          batch.update(docRef, { 
            status: action === 'APPROVE' ? 'APPROVED' : 'REJECTED',
            updated_at: new Date().toISOString()
          });
          processed++;
          
          if (processed % 400 === 0) {
            await batch.commit();
            batch = adminDb.batch();
          }
        }
        if (processed % 400 !== 0) {
          await batch.commit();
        }

        await jobRef.update({ 
          status: "COMPLETED",
          processedItems: processed,
          completedAt: new Date().toISOString()
        });

        // Send FCM notification
        if (fcmToken) {
          try {
            await getMessaging(adminApp).send({
              token: fcmToken,
              notification: {
                title: '배치 작업 완료',
                body: `대량 전표 ${action === 'APPROVE' ? '승인' : '반려'} 처리가 완료되었습니다. (${processed}건)`
              }
            });
          } catch (pushErr) {
            console.error("FCM Push Failed:", pushErr);
          }
        }

      } catch (err: any) {
        console.error("Batch Job Error:", err);
        await jobRef.update({ 
          status: "FAILED",
          error: err.message,
          completedAt: new Date().toISOString()
        });
      }
    };

    // In a Node.js environment this continues running after response. 
    processBatch();

    return NextResponse.json({ message: "Batch job started", jobId }, { status: 202 });
  } catch (error: any) {
    console.error("Batch Job API Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
