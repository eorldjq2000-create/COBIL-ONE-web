import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { checkWritePermission } from "@/utils/permissions";

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const ALLOWED_EXTENSIONS = [".xlsx", ".xls"];

interface ExcelRow {
  자재명?: string;
  item_name?: string;
  "바코드(SKU)"?: string;
  바코드?: string;
  sku_code?: string;
  유통기한?: string;
  expiration_date?: string;
  수량?: number | string;
  quantity?: number | string;
  안전재고?: number | string;
  safety_stock?: number | string;
  단가?: number | string;
  price?: number | string;
  단위?: string;
  unit?: string;
  [key: string]: any;
}

function validateFile(file: File | null): string | null {
  if (!file) return "업로드할 엑셀 파일이 누락되었습니다.";
  if (file.size > MAX_FILE_SIZE) return "파일 크기는 최대 10MB까지 가능합니다.";
  const lowerName = file.name.toLowerCase();
  const hasValidExt = ALLOWED_EXTENSIONS.some(ext => lowerName.endsWith(ext));
  if (!hasValidExt) return "엑셀 파일(.xlsx, .xls)만 업로드할 수 있습니다.";
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (authResult.status !== 200 || !authResult.uid || !authResult.userData) {
      return NextResponse.json(
        { success: false, error: authResult.error || "인증에 실패했습니다." },
        { status: authResult.status || 401 }
      );
    }

    const company_code = authResult.userData.company_code;
    if (!company_code) {
      return NextResponse.json(
        { success: false, error: "소속 회사 정보(company_code)가 없습니다." },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const canWrite = await checkWritePermission(authResult.uid, company_code, "canManageWarehouse", db);
    if (!canWrite) {
      return NextResponse.json(
        { success: false, error: "창고/재고 관리 권한이 없습니다. (권한: canManageWarehouse)" },
        { status: 403 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const listId = String(formData.get("listId") || "").trim();
    const folderId = String(formData.get("folderId") || "").trim();
    const folderType = String(formData.get("folderType") || "GENERAL").toUpperCase();

    if (!listId) {
      return NextResponse.json({ success: false, error: "listId가 누락되었습니다." }, { status: 400 });
    }

    const fileError = validateFile(file);
    if (fileError || !file) {
      return NextResponse.json({ success: false, error: fileError || "파일이 유효하지 않습니다." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const workbook = XLSX.read(buffer, { type: "buffer" });
    if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
      return NextResponse.json({ success: false, error: "엑셀 시트를 찾을 수 없습니다." }, { status: 400 });
    }

    const worksheet = workbook.Sheets[workbook.SheetNames[0]];
    const jsonData = XLSX.utils.sheet_to_json<ExcelRow>(worksheet);

    if (!jsonData || jsonData.length === 0) {
      return NextResponse.json({ success: false, error: "엑셀 파일에 데이터가 없습니다." }, { status: 400 });
    }

    const itemsRef = db.collection("Companies").doc(company_code).collection("Lists").doc(listId).collection("Items");
    const existingSnapshot = await itemsRef.get();
    const existingItems = existingSnapshot.docs.map(d => ({
      id: d.id,
      item_name: d.data().item_name,
      sku_code: d.data().sku_code,
      quantity: Number(d.data().quantity) || 0,
      safety_stock: Number(d.data().safety_stock) || 10,
    }));

    const targetFolderId = folderId === "all" ? "unassigned" : (folderId || "unassigned");
    let countNew = 0;
    let countUpdate = 0;
    const operations: { type: "set" | "update"; ref: FirebaseFirestore.DocumentReference; data: any }[] = [];

    for (const row of jsonData) {
      const itemName = String(row["자재명"] || row["item_name"] || "").trim();
      if (!itemName) continue;

      const skuCode = String(row["바코드(SKU)"] || row["바코드"] || row["sku_code"] || "").trim();
      const expirationDate = String(row["유통기한"] || row["expiration_date"] || "").trim();
      const qty = Number(row["수량"] || row["quantity"]) || 0;
      const safety = Number(row["안전재고"] || row["safety_stock"]) || 10;
      const price = Number(row["단가"] || row["price"]) || 0;

      const existingMatch = existingItems.find(i => i.item_name === itemName && i.sku_code === skuCode);

      if (existingMatch) {
        const newQty = existingMatch.quantity + qty;
        const newSafety = safety;
        let status = "정상";
        if (newQty === 0) status = "품절";
        else if (newQty < newSafety) status = "부족";

        const updateData: any = {
          quantity: newQty,
          safety_stock: newSafety,
          status,
          price,
          updated_at: FieldValue.serverTimestamp(),
        };

        if (folderType === "CONSUMABLE" && expirationDate) {
          updateData.expiration_date = expirationDate;
        }

        operations.push({ type: "update", ref: itemsRef.doc(existingMatch.id), data: updateData });
        existingMatch.quantity = newQty;
        existingMatch.safety_stock = newSafety;
        countUpdate++;
      } else {
        let status = "정상";
        if (qty === 0) status = "품절";
        else if (qty < safety) status = "부족";

        const newDocRef = itemsRef.doc();
        const insertData: any = {
          company_code,
          folder_id: targetFolderId,
          item_name: itemName,
          sku_code: skuCode,
          quantity: qty,
          unit: String(row["단위"] || row["unit"] || "개"),
          safety_stock: safety,
          price,
          status,
          updated_at: FieldValue.serverTimestamp(),
        };

        if (folderType === "CONSUMABLE" && expirationDate) {
          insertData.expiration_date = expirationDate;
        }

        operations.push({ type: "set", ref: newDocRef, data: insertData });
        existingItems.push({ id: newDocRef.id, item_name: itemName, sku_code: skuCode, quantity: qty, safety_stock: safety });
        countNew++;
      }
    }

    const totalProcessed = countNew + countUpdate;
    if (totalProcessed === 0) {
      return NextResponse.json({ success: false, error: "유효한 자재 데이터(자재명)를 찾을 수 없습니다." }, { status: 400 });
    }

    const BATCH_SIZE = 400;
    for (let i = 0; i < operations.length; i += BATCH_SIZE) {
      const chunk = operations.slice(i, i + BATCH_SIZE);
      const batch = db.batch();
      for (const op of chunk) {
        if (op.type === "set") {
          batch.set(op.ref, op.data);
        } else {
          batch.update(op.ref, op.data);
        }
      }
      await batch.commit();
    }

    return NextResponse.json({ success: true, countNew, countUpdate, totalProcessed }, { status: 200 });
  } catch (error: any) {
    console.error("Inventory Excel Import API Error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "엑셀 임포트 중 서버 오류가 발생했습니다." },
      { status: 500 }
    );
  }
}
