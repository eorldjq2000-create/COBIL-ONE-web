import { NextRequest, NextResponse } from "next/server";
import { verifyUser } from "@/lib/api-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { checkWritePermission } from "@/utils/permissions";
import { z } from "zod";

const AlarmSettingsSchema = z.object({
  enableAbnormalQty: z.boolean(),
  abnormalQtyThreshold: z.number().int().min(1).max(1000000),
}).strict();

export async function POST(req: NextRequest) {
  const authResult = await verifyUser(req);
  if (authResult.error || !authResult.userData || !authResult.uid) {
    return NextResponse.json(
      { error: authResult.error || "Unauthorized" },
      { status: authResult.status || 401 }
    );
  }

  const company_code = authResult.userData.company_code;
  if (!company_code) {
    return NextResponse.json({ error: "Company code missing in token" }, { status: 403 });
  }

  const adminDb = getAdminDb();
  const isMaster = authResult.userData.role === "master";
  const hasPermission = isMaster || await checkWritePermission(authResult.uid, company_code, "canManageWarehouse", adminDb);
  if (!hasPermission) {
    return NextResponse.json({ error: "창고 관리 권한이 없습니다." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parseResult = AlarmSettingsSchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(
      { error: "Invalid request payload", details: parseResult.error.issues },
      { status: 400 }
    );
  }

  const companyRef = adminDb.collection("Companies").doc(company_code);
  await companyRef.set(
    {
      alarmSettings: {
        enableAbnormalQty: parseResult.data.enableAbnormalQty,
        abnormalQtyThreshold: parseResult.data.abnormalQtyThreshold,
      },
    },
    { merge: true }
  );

  return NextResponse.json({ success: true });
}
