import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { checkWritePermission } from "@/utils/permissions";
import { generateSearchTokens } from "@/utils/auditLogger";
import { ExcelUploadRequestSchema, type ExcelUploadType } from "@/validators/excel-upload.schema";
import { ACCOUNT_CHART } from "@/lib/finance/accountChart";
import { parseJournalRows } from "@/lib/finance/journalExcelParser";
import { getPostingMode, resolveEntryStatus } from "@/lib/finance/postingMode";
import { assertMonthOpen, AccountingMonthLockedError } from "@/lib/finance/monthLock";
import { docBranchUid } from "@/lib/branch/docBranch";

const REQUIRED_PERMISSIONS: Record<ExcelUploadType, { key: "canManageWarehouse" | "canWriteFinance" | "canWriteSales"; label: string }> = {
  items: { key: "canManageWarehouse", label: "사창/재고 관리" },
  entries: { key: "canWriteFinance", label: "재무/회계 관리" },
  clients: { key: "canWriteSales", label: "영업/거래처 관리" },
};

function getKstContext() {
  const now = new Date(), kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const kstIso = kst.toISOString();
  return { dateOnly: kstIso.slice(0, 10), minuteKey: kstIso.slice(0, 16), fullKst: kstIso.replace("Z", "+09:00") };
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || "Unauthorized" }, { status: authResult.status || 401 });
    }
    const { uid, userData } = authResult, cc = userData.company_code, db = getAdminDb();
    const body = await req.json();
    const parsed = ExcelUploadRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "유효하지 않은 요청 데이터입니다.", details: parsed.error.format() }, { status: 400 });
    }

    const { fileName, detectedType, data } = parsed.data;
    const permConfig = REQUIRED_PERMISSIONS[detectedType];
    const isPrivileged = userData.role === "master" || userData.role === "admin" || Boolean(userData.is_master);
    const hasPerm = isPrivileged || (await checkWritePermission(uid, cc, permConfig.key, db));
    if (!hasPerm) return NextResponse.json({ error: `${permConfig.label} 쓰기 권한이 없습니다. (권한: ${permConfig.key})` }, { status: 403 });

    const kst = getKstContext();
    let parsedEntries: any[] = [];
    let entryStatus: 'DRAFT' | 'POSTED' = 'DRAFT';

    // 1. entries 타입 전표 파싱 및 검증
    if (detectedType === "entries") {
      const postingMode = await getPostingMode(db, cc);
      entryStatus = resolveEntryStatus(postingMode, 'AUTO');

      const knownCodes = new Set<string>();
      let hasAccount135Doc = false;
      try {
        const snap = await db.collection("Companies").doc(cc).collection("Accounts").get();
        snap?.forEach((doc: any) => {
          const d = doc.data();
          if (doc.id === '135' || String(d?.code).trim() === '135') hasAccount135Doc = true;
          if (d && d.active !== false && d.code) knownCodes.add(String(d.code).trim());
        });
      } catch { /* Accounts 조회 실패 시 기본 차트 사용 */ }
      if (knownCodes.size === 0) ACCOUNT_CHART.forEach((a) => knownCodes.add(a.code));
      if (!hasAccount135Doc) knownCodes.add('135');

      const { entries, errors } = parseJournalRows(data, { knownCodes, defaultStatus: entryStatus });
      if (errors.length > 0 || entries.length === 0) {
        return NextResponse.json({
          error: errors.length > 0 ? `전표 데이터 오류가 발생했습니다. (총 ${errors.length}건)` : "유효한 전표 데이터(차대변 일치)를 찾을 수 없습니다.",
          errors,
        }, { status: 400 });
      }
      const unlockedEntries: typeof entries = [];
      const failedRows: Array<{ date: string; description: string; error: string }> = [];

      for (const entry of entries) {
        try {
          await assertMonthOpen(db, cc, entry.date);
          unlockedEntries.push(entry);
        } catch (lockErr: unknown) {
          if (
            lockErr instanceof AccountingMonthLockedError ||
            (lockErr as { code?: string })?.code === 'ACCOUNTING_MONTH_LOCKED'
          ) {
            const m = (lockErr as { month?: string })?.month || entry.date?.slice(0, 7);
            failedRows.push({
              date: entry.date,
              description: entry.description || '',
              error: `${m}은 회계 마감된 달입니다`,
            });
          } else {
            throw lockErr;
          }
        }
      }

      if (unlockedEntries.length === 0 && failedRows.length > 0) {
        return NextResponse.json({
          error: `업로드할 전표가 모두 마감된 달에 속해 있습니다. (${failedRows.length}건 실패)`,
          errors: failedRows.map((f) => `${f.date}: ${f.error}`),
        }, { status: 400 });
      }
      parsedEntries = unlockedEntries;
    }

    // 2. 멱등성 해시 검증
    const hashInput = `${fileName}_${data.length}_${uid}_${detectedType}_${kst.minuteKey}`;
    const hash = crypto.createHash("sha256").update(hashInput).digest("hex");
    const hashDocRef = db.collection("Companies").doc(cc).collection("Idempotent_Hashes").doc(hash);
    const hashSnap = await hashDocRef.get();
    if (hashSnap.exists) return NextResponse.json({ error: "중복 감지: 동일한 파일이 1분 이내에 이미 업로드되었습니다." }, { status: 409 });

    const userName = userData.user_name || userData.name || "시스템 사용자";
    const collectionName = detectedType === "items" ? "Items" : detectedType === "entries" ? "JournalEntries" : "Clients";
    const targetColl = db.collection("Companies").doc(cc).collection(collectionName);

    // 3. 배치 쓰기 (400건 단위 분할)
    let batch = db.batch(), opCount = 0;
    const listToWrite = detectedType === "entries" ? parsedEntries : data;

    for (const item of listToWrite) {
      const docRef = targetColl.doc();
      let payload: Record<string, any> = {};

      if (detectedType === "items") {
        payload = {
          item_name: String(item["자재명"] || item["품목명"] || item["이름"] || "미지정 자재").trim(),
          spec: String(item["규격"] || item["사이즈"] || "-").trim(),
          quantity: Math.max(0, Math.floor(Number(item["현재고"] || item["수량"] || 0))) || 0,
          safety_stock: Math.max(0, Math.floor(Number(item["안전재고"] || 0))) || 0,
          unit: String(item["단위"] || "EA").trim(),
          company_code: cc, created_by: uid, creator_name: userName, created_at: FieldValue.serverTimestamp(),
        };
      } else if (detectedType === "entries") {
        payload = {
          date: item.date, description: item.description, type: "MANUAL", status: entryStatus,
          total_amount: item.total_amount, lines: item.lines, source: "EXCEL_UPLOAD",
          company_code: cc, created_by: uid, creator_name: userName, created_at: FieldValue.serverTimestamp(),
        };
        if (item.voucher_no) payload.voucher_no = item.voucher_no;
        if (item.client_name) payload.client_name = item.client_name;
        if (item.project_name) payload.project_name = item.project_name;
        payload.branch_uid = docBranchUid({ actor: userData });
      } else if (detectedType === "clients") {
        payload = {
          client_name: String(item["거래처명"] || item["상호"] || "미지정 거래처").trim(),
          ceo: String(item["대표자"] || item["대표"] || "-").trim(),
          biz_no: String(item["사업자번호"] || item["사업자등록번호"] || "-").trim(),
          phone: String(item["연락처"] || item["전화번호"] || "-").trim(),
          warehouse_ids: ["ALL"],
          company_code: cc, created_by: uid, creator_name: userName, created_at: FieldValue.serverTimestamp(),
        };
      }

      batch.set(docRef, payload);
      if (++opCount % 400 === 0) { await batch.commit(); batch = db.batch(); }
    }
    if (opCount % 400 !== 0) await batch.commit();

    // 4. 멱등성 및 감사 로그 저장
    await hashDocRef.set({ fileName, rowCount: data.length, detectedType, uploadedBy: uid, created_at: FieldValue.serverTimestamp(), kst_time: kst.fullKst });
    const auditRef = db.collection("Companies").doc(cc).collection("AuditLogs").doc();
    const branchCode = String(userData.branch_code || userData.branch || "HQ");
    const rank = String(userData.position_name || userData.rank || "사원");
    const searchTokens = generateSearchTokens({ company_code: cc, branchCode, uid, name: userName, rank, module: collectionName, action: "CREATE", documentId: auditRef.id });

    await auditRef.set({
      branch_code: branchCode, user_uid: uid, user_name: userName, user_rank: rank,
      module: collectionName, action: "CREATE", document_id: auditRef.id, searchTokens,
      afterData: { source: "EXCEL_BULK_UPLOAD", fileName, detectedType, totalCount: data.length, uploaded_at_kst: kst.fullKst },
      created_at: FieldValue.serverTimestamp(),
    });

    const savedCount = listToWrite.length;
    return NextResponse.json({ success: true, count: savedCount, message: `총 ${savedCount}건의 데이터가 성공적으로 적재되었습니다.` });
  } catch (error: any) {
    return apiError(error);
  }
}
