import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { checkWritePermission } from "@/utils/permissions";
import { generateSearchTokens } from "@/utils/auditLogger";
import { ExcelUploadRequestSchema, type ExcelUploadType } from "@/validators/excel-upload.schema";

const REQUIRED_PERMISSIONS: Record<ExcelUploadType, { key: "canManageWarehouse" | "canWriteFinance" | "canWriteSales"; label: string }> = {
  items: { key: "canManageWarehouse", label: "사창/재고 관리" },
  entries: { key: "canWriteFinance", label: "재무/회계 관리" },
  clients: { key: "canWriteSales", label: "영업/거래처 관리" },
};

function getKstContext() {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  const kstIso = kst.toISOString();
  return {
    dateOnly: kstIso.slice(0, 10),
    minuteKey: kstIso.slice(0, 16),
    fullKst: kstIso.replace("Z", "+09:00"),
  };
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.error || !authResult.userData || !authResult.userData.company_code) {
      return NextResponse.json({ error: authResult.error || "Unauthorized" }, { status: authResult.status || 401 });
    }

    const { uid, userData } = authResult;
    const cc = userData.company_code;
    const db = getAdminDb();

    const body = await req.json();
    const parsed = ExcelUploadRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "유효하지 않은 요청 데이터입니다.", details: parsed.error.format() }, { status: 400 });
    }

    const { fileName, detectedType, data } = parsed.data;
    const permConfig = REQUIRED_PERMISSIONS[detectedType];
    const isPrivileged = userData.role === "master" || userData.role === "admin" || Boolean(userData.is_master);
    const hasPerm = isPrivileged || (await checkWritePermission(uid, cc, permConfig.key, db));
    if (!hasPerm) {
      return NextResponse.json({ error: `${permConfig.label} 쓰기 권한이 없습니다. (권한: ${permConfig.key})` }, { status: 403 });
    }

    const kst = getKstContext();

    // 1. entries 타입 차대변 일치 검증 (행 단위)
    if (detectedType === "entries") {
      for (let i = 0; i < data.length; i++) {
        const row = data[i];
        const debit = Math.max(0, Math.floor(Number(row["차변"] || row["입금"] || 0))) || 0;
        const credit = Math.max(0, Math.floor(Number(row["대변"] || row["출금"] || 0))) || 0;
        if (debit !== credit) {
          return NextResponse.json({
            error: `차변과 대변 금액이 일치하지 않는 전표 행이 존재합니다. (행 ${i + 1}: 차변 ${debit}원 / 대변 ${credit}원)`,
          }, { status: 400 });
        }
      }
    }

    // 2. 멱등성 해시 검증 (파일명 + 행수 + uid + 타입 + 분단위 KST)
    const hashInput = `${fileName}_${data.length}_${uid}_${detectedType}_${kst.minuteKey}`;
    const hash = crypto.createHash("sha256").update(hashInput).digest("hex");
    const hashDocRef = db.collection("Companies").doc(cc).collection("Idempotent_Hashes").doc(hash);
    const hashSnap = await hashDocRef.get();
    if (hashSnap.exists) {
      return NextResponse.json({ error: "중복 감지: 동일한 파일이 1분 이내에 이미 업로드되었습니다." }, { status: 409 });
    }

    const userName = userData.user_name || userData.name || "시스템 사용자";
    const collectionName = detectedType === "items" ? "Items" : detectedType === "entries" ? "JournalEntries" : "Clients";
    const targetColl = db.collection("Companies").doc(cc).collection(collectionName);

    // 3. 배치 쓰기 (500개 한도 준수 위해 400개씩 분할)
    let batch = db.batch();
    let opCount = 0;

    for (const row of data) {
      const docRef = targetColl.doc();
      let payload: Record<string, any> = {};

      if (detectedType === "items") {
        payload = {
          item_name: String(row["자재명"] || row["품목명"] || row["이름"] || "미지정 자재").trim(),
          spec: String(row["규격"] || row["사이즈"] || "-").trim(),
          quantity: Math.max(0, Math.floor(Number(row["현재고"] || row["수량"] || 0))) || 0,
          safety_stock: Math.max(0, Math.floor(Number(row["안전재고"] || 0))) || 0,
          unit: String(row["단위"] || "EA").trim(),
          company_code: cc,
          created_by: uid,
          creator_name: userName,
          created_at: FieldValue.serverTimestamp(),
        };
      } else if (detectedType === "entries") {
        const debit = Math.max(0, Math.floor(Number(row["차변"] || row["입금"] || 0))) || 0;
        const credit = Math.max(0, Math.floor(Number(row["대변"] || row["출금"] || 0))) || 0;
        payload = {
          date: String(row["날짜"] || row["전표일자"] || kst.dateOnly).trim(),
          description: String(row["적요"] || row["내용"] || "엑셀 일괄 등록").trim(),
          debit,
          credit,
          account_code: String(row["계정과목코드"] || row["계정코드"] || "101").trim(),
          status: "APPROVED",
          company_code: cc,
          created_by: uid,
          creator_name: userName,
          created_at: FieldValue.serverTimestamp(),
        };
      } else if (detectedType === "clients") {
        payload = {
          client_name: String(row["거래처명"] || row["상호"] || "미지정 거래처").trim(),
          ceo: String(row["대표자"] || row["대표"] || "-").trim(),
          biz_no: String(row["사업자번호"] || row["사업자등록번호"] || "-").trim(),
          phone: String(row["연락처"] || row["전화번호"] || "-").trim(),
          warehouse_ids: ["ALL"],
          company_code: cc,
          created_by: uid,
          creator_name: userName,
          created_at: FieldValue.serverTimestamp(),
        };
      }

      batch.set(docRef, payload);
      opCount++;

      if (opCount % 400 === 0) {
        await batch.commit();
        batch = db.batch();
      }
    }

    if (opCount % 400 !== 0) {
      await batch.commit();
    }

    // 4. 멱등성 해시 저장
    await hashDocRef.set({
      fileName,
      rowCount: data.length,
      detectedType,
      uploadedBy: uid,
      created_at: FieldValue.serverTimestamp(),
      kst_time: kst.fullKst,
    });

    // 5. 감사 로그 저장
    const auditRef = db.collection("Companies").doc(cc).collection("AuditLogs").doc();
    const searchTokens = generateSearchTokens({
      company_code: cc,
      branchCode: String(userData.branch_code || userData.branch || "HQ"),
      uid,
      name: userName,
      rank: String(userData.position_name || userData.rank || "사원"),
      module: collectionName,
      action: "CREATE",
      documentId: auditRef.id,
    });

    await auditRef.set({
      branch_code: userData.branch_code || userData.branch || "HQ",
      user_uid: uid,
      user_name: userName,
      user_rank: userData.position_name || userData.rank || "사원",
      module: collectionName,
      action: "CREATE",
      document_id: auditRef.id,
      searchTokens,
      afterData: {
        source: "EXCEL_BULK_UPLOAD",
        fileName,
        detectedType,
        totalCount: data.length,
        uploaded_at_kst: kst.fullKst,
      },
      created_at: FieldValue.serverTimestamp(),
    });

    return NextResponse.json({
      success: true,
      count: data.length,
      message: `총 ${data.length}건의 데이터가 성공적으로 적재되었습니다.`,
    });
  } catch (error: any) {
    console.error("Excel bulk upload error:", error);
    return NextResponse.json({ error: error.message || "서버 내부 오류가 발생했습니다." }, { status: 500 });
  }
}
