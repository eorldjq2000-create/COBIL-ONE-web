import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { worksheetToJson } from "@/lib/excel/exceljsRead";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase-admin";
import { verifyUser } from "@/lib/api-auth";
import { checkWritePermission } from "@/utils/permissions";
import {
  validateSpreadsheetFile,
  validateMagicBytes,
  MAX_SHEETS,
  MAX_ROWS,
  BATCH_CHUNK_SIZE,
  type ExcelInventoryRow,
} from "@/lib/excelValidation";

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
      return NextResponse.json({ success: false, error: "소속 회사 정보(company_code)가 없습니다." }, { status: 400 });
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
    if (!file) {
      return NextResponse.json({ success: false, error: "업로드할 엑셀 파일이 누락되었습니다." }, { status: 400 });
    }

    const basicFileError = validateSpreadsheetFile(file);
    if (basicFileError) {
      return NextResponse.json({ success: false, error: basicFileError }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const ext = file.name.toLowerCase().match(/\.[^.]+$/)?.[0] || "";
    const magicError = validateMagicBytes(buffer, ext);
    if (magicError) {
      return NextResponse.json({ success: false, error: magicError }, { status: 400 });
    }

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(buffer) as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    if (!workbook.worksheets || workbook.worksheets.length === 0) {
      return NextResponse.json({ success: false, error: "엑셀 시트를 찾을 수 없습니다." }, { status: 400 });
    }
    if (workbook.worksheets.length > MAX_SHEETS) {
      return NextResponse.json(
        { success: false, error: `과도한 시트 개수입니다 (최대 ${MAX_SHEETS}개 허용).` },
        { status: 400 }
      );
    }

    const worksheet = workbook.worksheets[0];
    const jsonData = worksheetToJson<ExcelInventoryRow>(worksheet);

    if (!jsonData || jsonData.length === 0) {
      return NextResponse.json({ success: false, error: "엑셀 파일에 데이터가 없습니다." }, { status: 400 });
    }
    if (jsonData.length > MAX_ROWS) {
      return NextResponse.json(
        { success: false, error: `처리 가능한 최대 행 수를 초과했습니다 (최대 ${MAX_ROWS}행 허용).` },
        { status: 400 }
      );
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

    interface ItemUpdateData {
      quantity: number;
      safety_stock: number;
      status: string;
      price: number;
      updated_at: FirebaseFirestore.FieldValue;
      expiration_date?: string;
    }

    interface ItemInsertData {
      company_code: string;
      folder_id: string;
      item_name: string;
      sku_code: string;
      quantity: number;
      unit: string;
      safety_stock: number;
      price: number;
      status: string;
      updated_at: FirebaseFirestore.FieldValue;
      expiration_date?: string;
    }

    const targetFolderId = folderId === "all" ? "unassigned" : (folderId || "unassigned");
    let countNew = 0;
    let countUpdate = 0;
    const operations: { type: "set" | "update"; ref: FirebaseFirestore.DocumentReference; data: ItemUpdateData | ItemInsertData }[] = [];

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
        let status = "정상";
        if (newQty === 0) status = "품절";
        else if (newQty < safety) status = "부족";

        const updateData: ItemUpdateData = {
          quantity: newQty,
          safety_stock: safety,
          status,
          price,
          updated_at: FieldValue.serverTimestamp(),
        };

        if (folderType === "CONSUMABLE" && expirationDate) {
          updateData.expiration_date = expirationDate;
        }

        operations.push({ type: "update", ref: itemsRef.doc(existingMatch.id), data: updateData });
        existingMatch.quantity = newQty;
        existingMatch.safety_stock = safety;
        countUpdate++;
      } else {
        let status = "정상";
        if (qty === 0) status = "품절";
        else if (qty < safety) status = "부족";

        const newDocRef = itemsRef.doc();
        const insertData: ItemInsertData = {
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

    for (let i = 0; i < operations.length; i += BATCH_CHUNK_SIZE) {
      const chunk = operations.slice(i, i + BATCH_CHUNK_SIZE);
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
