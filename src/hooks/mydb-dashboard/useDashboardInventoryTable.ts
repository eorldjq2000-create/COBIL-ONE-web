import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { collection, doc, getDocs, query } from "firebase/firestore";
import { toast } from "sonner";
import type { AppUser } from "@/contexts/AuthContext";
import { db } from "@/lib/firebase";
import type { InventoryList, InventorySortColumn, Item } from "./types";
interface UseDashboardInventoryTableParams {
  allItems: Item[];
  appUser: AppUser | null;
  lists: InventoryList[];
}
export function useDashboardInventoryTable({
  allItems,
  appUser,
  lists,
}: UseDashboardInventoryTableParams) {
  const [allItemsSearch, setAllItemsSearch] = useState("");
  const [sortColumn, setSortColumn] = useState<InventorySortColumn>("item_name");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [currentPage, setCurrentPage] = useState(1);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [printSelectedList, setPrintSelectedList] = useState<string>("all");
  const [isDownloading, setIsDownloading] = useState(false);
  const itemsPerPage = 50;
  const deferredAllItemsSearch = useDeferredValue(allItemsSearch);
  const filteredAllItems = useMemo(() => {
    return allItems.filter(item =>
      item.item_name.toLowerCase().includes(deferredAllItemsSearch.toLowerCase()) ||
      (item.sku_code || "").toLowerCase().includes(deferredAllItemsSearch.toLowerCase())
    );
  }, [allItems, deferredAllItemsSearch]);
  const sortedAllItems = useMemo(() => {
    return [...filteredAllItems].sort((a, b) => {
      const getListName = (it: Item) => lists.find(l => l.list_id === it.list_id)?.list_name || "-";
      const getStatus = (it: Item) => {
        const today = new Date(); today.setHours(0,0,0,0);
        const isExpired = it.expiration_date && new Date(it.expiration_date) < today;
        const isExpiring = it.expiration_date && !isExpired && Math.ceil((new Date(it.expiration_date).getTime() - today.getTime()) / (1000 * 60 * 60 * 24)) <= 30;
        return isExpired ? "만료됨" : (isExpiring ? "임박" : (it.status || "정상"));
      };
      let aVal: any = a.item_name;
      let bVal: any = b.item_name;
      if (sortColumn === "item_name") { aVal = a.item_name; bVal = b.item_name; }
      else if (sortColumn === "sku_code") { aVal = a.sku_code || ""; bVal = b.sku_code || ""; }
      else if (sortColumn === "quantity") { aVal = a.quantity; bVal = b.quantity; }
      else if (sortColumn === "safety_stock") { aVal = a.safety_stock; bVal = b.safety_stock; }
      else if (sortColumn === "list_name") { aVal = getListName(a); bVal = getListName(b); }
      else if (sortColumn === "status") { aVal = getStatus(a); bVal = getStatus(b); }
      if (typeof aVal === "number" && typeof bVal === "number") {
        return sortDirection === "asc" ? aVal - bVal : bVal - aVal;
      }
      return sortDirection === "asc"
        ? String(aVal).localeCompare(String(bVal))
        : String(bVal).localeCompare(String(aVal));
    });
  }, [filteredAllItems, sortColumn, sortDirection, lists]);
  const paginatedItems = useMemo(() => {
    return sortedAllItems.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  }, [sortedAllItems, currentPage]);
  const totalPages = Math.max(1, Math.ceil(sortedAllItems.length / itemsPerPage));
  useEffect(() => {
    setCurrentPage(1);
  }, [allItemsSearch]);
  const handleSort = (col: typeof sortColumn) => {
    if (sortColumn === col) {
      setSortDirection(prev => prev === "asc" ? "desc" : "asc");
    } else {
      setSortColumn(col);
      setSortDirection("asc");
    }
  };
  const handleDownloadBackup = async () => {
    if (!db || !appUser?.company_code) return;
    setIsDownloading(true);
    try {
      if (!(window as any).ExcelJS) {
        toast.loading("고급 엑셀 엔진을 불러오는 중입니다...", { id: "excel-load" });
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement("script");
          script.src = "https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.3.0/exceljs.min.js";
          script.onload = () => resolve();
          script.onerror = () => reject(new Error("엑셀 엔진 로드 실패"));
          document.head.appendChild(script);
        });
        toast.dismiss("excel-load");
      }
      const ExcelJS = (window as any).ExcelJS;
      if (!ExcelJS) throw new Error("ExcelJS 라이브러리를 찾을 수 없습니다.");
      const workbook = new ExcelJS.Workbook();
      let hasData = false;
      for (let i = 0; i < lists.length; i++) {
        const list = lists[i];
        const q = query(collection(db, "Companies", appUser.company_code, "Lists", list.list_id, "Items"));
        const snapshot = await getDocs(q);
        const listItems: any[] = [];
        const safeNum = (val: any) => {
          if (typeof val === 'string' && val.trim() !== '') {
            const num = Number(val);
            if (!isNaN(num) && String(num) === val.trim()) return num;
          }
          return val || "";
        };
        snapshot.forEach(doc => {
          const data = doc.data() as Record<string, any>;
          listItems.push([
            safeNum(data.item_name),
            safeNum(data.sku_code),
            data.category || "",
            data.unit || "",
            Number(data.quantity) || 0,
            Number(data.price) || 0,
            data.status || "정상",
            data.expiration_date || "",
            data.created_at?.toDate ? data.created_at.toDate().toLocaleString(undefined, { timeZone: 'Asia/Seoul' }) : "",
            data.updated_at?.toDate ? data.updated_at.toDate().toLocaleString(undefined, { timeZone: 'Asia/Seoul' }) : "",
            data.manager_name || ""
          ]);
        });
        let safeName = list.list_name.replace(/[\[\]\*\\\?\/\:]/g, "").substring(0, 31);
        if (!safeName) safeName = `Sheet${i + 1}`;
        const worksheet = workbook.addWorksheet(safeName);
        if (listItems.length > 0) {
          hasData = true;
          const headerRow = worksheet.addRow(['품명', '바코드/SKU', '분류', '단위', '재고수량', '입고단가', '상태', '유통기한', '등록일', '최근수정일', '담당자']);
          headerRow.eachCell((cell: any) => {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4F81BD' } };
            cell.font = { color: { argb: 'FFFFFFFF' }, bold: true };
            cell.alignment = { vertical: 'middle', horizontal: 'center' };
          });
          worksheet.addRows(listItems);
          worksheet.eachRow((row: any, rowNumber: number) => {
            if (rowNumber > 1) {
              row.eachCell((cell: any) => { cell.alignment = { vertical: 'middle', horizontal: 'left' }; });
            }
          });
          worksheet.autoFilter = `A1:K${listItems.length + 1}`;
          worksheet.columns = [
            { width: 25 }, { width: 15 }, { width: 12 }, { width: 8 }, { width: 10 }, 
            { width: 12 }, { width: 10 }, { width: 15 }, { width: 20 }, { width: 20 }, { width: 15 }
          ];
        } else {
          worksheet.addRow(["이 창고에는 재고 데이터가 없습니다."]);
          worksheet.columns = [{ width: 40 }];
        }
      }
      if (!hasData && workbook.worksheets.length === 0) {
        toast.error("다운로드할 창고가 없습니다.");
        setIsDownloading(false);
        return;
      }
      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `재고데이터_창고별백업_${new Date().toISOString().slice(0, 10)}.xlsx`;
      anchor.click();
      window.URL.revokeObjectURL(url);
      toast.success("전체 재고 데이터가 성공적으로 다운로드되었습니다.");
    } catch (e) {
      console.error(e);
      toast.error("다운로드 중 실패했습니다.");
    } finally {
      setIsDownloading(false);
    }
  };
  return {
    allItemsSearch,
    currentPage,
    handleDownloadBackup,
    handleSort,
    isDownloading,
    isPrintModalOpen,
    paginatedItems,
    printSelectedList,
    setAllItemsSearch,
    setCurrentPage,
    setIsPrintModalOpen,
    setPrintSelectedList,
    sortColumn,
    sortDirection,
    totalPages,
  };
}
