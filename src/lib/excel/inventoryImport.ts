import { collection, getDocs, writeBatch, doc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { toast } from "sonner";

export const importFromExcel = async (
  e: React.ChangeEvent<HTMLInputElement>, 
  listId: string, 
  folderId: string, 
  company_code: string | null,
  folderType: "GENERAL" | "CONSUMABLE" = "GENERAL"
) => {
  const file = e.target.files?.[0];
  if (!file) return;

  // Reset input value so same file can be uploaded again if needed
  e.target.value = "";

  try {
    toast.info("엑셀 데이터를 처리하는 중입니다...");
    const XLSX = await import("xlsx");
    const data = await file.arrayBuffer();
    const workbook = XLSX.read(data);
    const worksheet = workbook.Sheets[workbook.SheetNames[0]];
    const jsonData = XLSX.utils.sheet_to_json(worksheet) as any[];

    if (jsonData.length === 0) {
      toast.error("엑셀 파일에 데이터가 없습니다.");
      return;
    }

    if (!company_code || !db) {
      toast.error("회사 코드가 필요합니다.");
      return;
    }
    const itemsRef = collection(db, "Companies", company_code, "Lists", listId, "Items");
    
    // 1. 기존 데이터 모두 불러오기 (중복 검사용)
    const existingSnapshot = await getDocs(itemsRef);
    const existingItems = existingSnapshot.docs.map(doc => ({
      id: doc.id,
      item_name: doc.data().item_name,
      sku_code: doc.data().sku_code,
      quantity: doc.data().quantity || 0,
      safety_stock: doc.data().safety_stock || 10
    }));

    const batch = writeBatch(db);
    let countNew = 0;
    let countUpdate = 0;
    const targetFolderId = folderId === "all" ? "unassigned" : folderId;

    jsonData.forEach((row) => {
      const itemName = String(row["자재명"] || row["item_name"] || "").trim();
      if (!itemName) return;

      const skuCode = String(row["바코드(SKU)"] || row["바코드"] || row["sku_code"] || "").trim();
      const expirationDate = String(row["유통기한"] || row["expiration_date"] || "").trim();
      const qty = Number(row["수량"] || row["quantity"]) || 0;
      const safety = Number(row["안전재고"] || row["safety_stock"]) || 10;
      const price = Number(row["단가"] || row["price"]) || 0;

      // 중복 체크 로직 (이름과 바코드가 모두 일치하는 항목 찾기)
      const existingMatch = existingItems.find(
        i => i.item_name === itemName && i.sku_code === skuCode
      );

      if (existingMatch) {
        // 기존 아이템 업데이트 (수량 합산)
        const newQty = existingMatch.quantity + qty;
        const newSafety = safety;
        
        let status = "정상";
        if (newQty === 0) status = "품절";
        else if (newQty < newSafety) status = "부족";

        let updateData: any = {
          quantity: newQty,
          safety_stock: newSafety,
          status: status,
          price: price,
          updated_at: serverTimestamp()
        };
        
        if (folderType === "CONSUMABLE" && expirationDate) {
          updateData.expiration_date = expirationDate;
        }

        batch.update(doc(itemsRef, existingMatch.id), updateData);
        
        existingMatch.quantity = newQty;
        existingMatch.safety_stock = newSafety;
        countUpdate++;
      } else {
        // 새 아이템 추가
        let status = "정상";
        if (qty === 0) status = "품절";
        else if (qty < safety) status = "부족";

        const newDocRef = doc(itemsRef);
        let insertData: any = {
          company_code: company_code || null,
          folder_id: targetFolderId,
          item_name: itemName,
          sku_code: skuCode,
          quantity: qty,
          unit: String(row["단위"] || row["unit"] || "개"),
          safety_stock: safety,
          price: price,
          status: status,
          updated_at: serverTimestamp()
        };
        
        if (folderType === "CONSUMABLE" && expirationDate) {
          insertData.expiration_date = expirationDate;
        }

        batch.set(newDocRef, insertData);

        existingItems.push({
          id: newDocRef.id,
          item_name: itemName,
          sku_code: skuCode,
          quantity: qty,
          safety_stock: safety
        });
        countNew++;
      }
    });

    const totalProcessed = countNew + countUpdate;
    if (totalProcessed > 0) {
      await batch.commit();
      toast.success(`총 ${totalProcessed}건 처리 완료! (신규: ${countNew}건, 기존 수량합산: ${countUpdate}건)`);
    } else {
      toast.error("유효한 자재 데이터(자재명)를 찾을 수 없습니다.");
    }
  } catch (error) {
    console.error("Excel Import Error:", error);
    toast.error("엑셀 업로드 중 오류가 발생했습니다. 양식을 확인해주세요.");
  }
};
