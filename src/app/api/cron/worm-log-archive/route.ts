import { apiError } from "@/lib/apiErrorResponse";
import { getAdminDb } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import { NextResponse } from "next/server";
import { isAuthorizedCron } from "@/lib/cronAuth";
import { withCronRun } from "@/lib/cron/withCronRun";

async function handleGet(request: Request) {
  try {
    if (!isAuthorizedCron(request)) {
      return NextResponse.json({ error: "Unauthorized: Invalid CRON_SECRET" }, { status: 401 });
    }

    const db = getAdminDb();
    const companiesSnapshot = await db.collection("Companies").get();

    const now = new Date();
    const fiveYearsAgo = new Date(now.getTime());
    fiveYearsAgo.setFullYear(fiveYearsAgo.getFullYear() - 5);

    let totalArchivedCount = 0;

    for (const companyDoc of companiesSnapshot.docs) {
      const company_code = companyDoc.id;
      const auditLogsRef = db
        .collection("Companies")
        .doc(company_code)
        .collection("AuditLogs");
      const archiveRef = db
        .collection("Companies")
        .doc(company_code)
        .collection("AuditLogsArchive");

      let hasMore = true;

      while (hasMore) {
        const snapshot = await auditLogsRef
          .where("created_at", "<", fiveYearsAgo)
          .limit(500)
          .get();

        if (snapshot.empty) {
          hasMore = false;
          break;
        }

        const batch = db.batch();
        snapshot.docs.forEach((doc) => {
          const data = doc.data();
          const targetRef = archiveRef.doc(doc.id);
          batch.set(targetRef, {
            ...data,
            archived_at: FieldValue.serverTimestamp(),
          });
          batch.delete(doc.ref);
        });

        await batch.commit();
        totalArchivedCount += snapshot.size;

        if (snapshot.size < 500) {
          hasMore = false;
        }
      }
    }

    return NextResponse.json({
      success: true,
      archivedCount: totalArchivedCount,
      processed: totalArchivedCount,
      message: `Successfully archived ${totalArchivedCount} audit logs.`,
    });
  } catch (error: any) {
    return apiError(error);
  }
}

export const GET = withCronRun('worm-log-archive', handleGet);
