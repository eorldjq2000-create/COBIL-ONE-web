import { apiError } from "@/lib/apiErrorResponse";
import { getAdminDb } from "@/lib/firebase-admin";
import { NextResponse } from "next/server";

export async function GET(request: Request) {
  try {
    const authHeader = request.headers.get("authorization");
    if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
      return NextResponse.json({ error: "Unauthorized: Invalid CRON_SECRET" }, { status: 401 });
    }

    const db = getAdminDb();
    const companiesSnapshot = await db.collection("Companies").get();

    const now = new Date();
    const tenYearsAgo = new Date(now.getTime());
    tenYearsAgo.setFullYear(tenYearsAgo.getFullYear() - 10);

    let totalPurgedCount = 0;

    for (const companyDoc of companiesSnapshot.docs) {
      const company_code = companyDoc.id;
      const archiveRef = db
        .collection("Companies")
        .doc(company_code)
        .collection("AuditLogsArchive");

      let hasMore = true;

      while (hasMore) {
        // created_at (or archived_at fallback) < 10 years ago
        const snapshot = await archiveRef
          .where("created_at", "<", tenYearsAgo)
          .limit(500)
          .get();

        if (snapshot.empty) {
          hasMore = false;
          break;
        }

        const countInBatch = snapshot.size;
        console.log(
          `[WORM Purge] Purging ${countInBatch} archived audit logs for company ${company_code} older than 10 years.`
        );

        const batch = db.batch();
        snapshot.docs.forEach((doc) => {
          batch.delete(doc.ref);
        });

        await batch.commit();
        totalPurgedCount += countInBatch;

        if (countInBatch < 500) {
          hasMore = false;
        }
      }
    }

    console.log(`[WORM Purge Summary] Total purged archived logs count: ${totalPurgedCount}`);

    return NextResponse.json({
      success: true,
      purgedCount: totalPurgedCount,
      message: `Successfully purged ${totalPurgedCount} old archived audit logs.`,
    });
  } catch (error: any) {
    return apiError(error);
  }
}
