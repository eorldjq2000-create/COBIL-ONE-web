"use client";

import { useState, useMemo } from "react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { toast } from "sonner";

// ─────────────────────────────────────────────
// 권한 판정 훅 (custom_permissions 기반)
// master/admin은 모든 권한 프리패스
// ─────────────────────────────────────────────
export function usePermissionGuard(appUser: any) {
  const hasPermission = (permissionType: string): boolean => {
    if (appUser?.role === "master" || appUser?.role === "admin") return true;
    const perms = appUser?.custom_permissions;
    if (!perms) return false;
    switch (permissionType) {
      case "warehouse":  return perms.canManageWarehouse !== false;
      case "finance":    return perms.canViewExpenses !== false;
      case "payroll":    return perms.canViewAllPayroll === true; // 극비: 명시적 true만 허용
      case "hr":         return perms.canViewHR !== false;
      case "sales":      return perms.canViewSales !== false;
      case "production": return perms.canViewProduction !== false;
      case "client":     return perms.canViewSales !== false || perms.canViewExpenses !== false;
      default:           return false;
    }
  };

  // 본사(HQ) 전지점 통합 조회 권한 — master, admin, HQ 소속 또는 canViewAllBranches 보유자
  const isHQAuth = useMemo(() => {
    if (!appUser) return false;
    return (
      appUser.role === "master" ||
      appUser.role === "admin" ||
      appUser.branch === "HQ" ||
      appUser.branch === "본사" ||
      appUser.custom_permissions?.canViewAllBranches === true
    );
  }, [appUser]);

  return { hasPermission, isHQAuth };
}

// ─────────────────────────────────────────────
// 검색어 기반 다운로드 의도 분석 훅 (Fuzzy)
// ─────────────────────────────────────────────
export function useDownloadTriggers(searchQuery: string, lists: any[]) {
  return useMemo(() => {
    if (!searchQuery.trim()) return null;
    const q = searchQuery.toLowerCase().trim();
    const isDownloadIntent = /(다운로드|백업|다운|엑셀|excel|내려|받게|저장|정리|출력|만들어|보고|양식)/.test(q);
    if (!isDownloadIntent) return null;

    const matchedWarehouse = lists.find(l => q.includes(l.list_name.toLowerCase()));
    const hasTaxIntent     = /(세무|지출|비용|돈|회계)/.test(q) && !/(전표|장부)/.test(q);
    const allWarehouses    = q.includes("창고") && !matchedWarehouse;

    const rangeMatch  = q.match(/(\d+)\s*월\s*(?:부터|~|-|에서|까지)\s*(\d+)\s*월/);
    const singleMatch = q.match(/(\d+)\s*월/);
    const isJournalIntent = /(전표|장부|분개)/.test(q);
    let startMonth = 0, endMonth = 0;
    if (rangeMatch)       { startMonth = parseInt(rangeMatch[1]);  endMonth = parseInt(rangeMatch[2]); }
    else if (singleMatch) { startMonth = parseInt(singleMatch[1]); endMonth = startMonth; }

    return {
      warehouse:  matchedWarehouse || null,
      allWarehouses,
      tax:        hasTaxIntent,
      journal:    isJournalIntent && startMonth > 0 && endMonth > 0 ? { startMonth, endMonth } : null,
      payroll:    /(급여|월급|명세서|페이롤)/.test(q)        ? { month: startMonth || new Date().getMonth() + 1 } : null,
      attendance: /(근태|출퇴근|출근|퇴근|근무)/.test(q)    ? { month: startMonth || new Date().getMonth() + 1 } : null,
      leave:      /(휴가|연차|월차|반차|조퇴)/.test(q),
      sales:      /(수주|발주|주문|오더|납품|판매)/.test(q),
      production: /(생산|공정|지시|제조)/.test(q),
      bom:        /(bom|자재명세|봄)/.test(q),
      client:     /(거래처|고객|회사|파트너)/.test(q),
    };
  }, [searchQuery, lists]);
}

// ─────────────────────────────────────────────
// 엑셀 다운로드 핸들러 훅 (10개 영역 통합)
// ─────────────────────────────────────────────
export function useAiSearchDownloads(appUser: any) {
  const [isExporting, setIsExporting] = useState<string | null>(null);
  const cc = appUser?.company_code;

  const handleDownloadWarehouse = async (listId: string, listName: string) => {
    if (!cc) return;
    setIsExporting(listId);
    try {
      const XLSX = await import("xlsx");
      const snap = await getDocs(collection(db, "Companies", cc, "Lists", listId, "Items"));
      const items = snap.docs.map(doc => {
        const d = doc.data();
        return { "자재 ID": doc.id, "자재명": d.item_name || "", "현재고": d.quantity || 0, "안전재고": d.safety_stock || 0, "단위": d.unit || "개", "위치/구역": d.location || "", "최종수정": d.updated_at ? new Date(d.updated_at.seconds * 1000).toLocaleString() : "" };
      });
      if (items.length === 0) { toast.error(`"${listName}" 창고에 자재 데이터가 없습니다.`); return; }
      const ws = XLSX.utils.json_to_sheet(items);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "자재목록");
      XLSX.writeFile(wb, `[자재백업]_${listName}_${new Date().toISOString().slice(0, 10)}.xlsx`);
      toast.success(`"${listName}" 자재 내역 엑셀 다운로드 완료!`);
    } catch (e) { console.error(e); toast.error("자재 데이터 로드에 실패했습니다."); }
    finally { setIsExporting(null); }
  };

  const handleDownloadAllWarehouses = async (targetLists: any[]) => {
    if (!cc || targetLists.length === 0) return;
    setIsExporting("all_warehouses");
    try {
      const XLSX = await import("xlsx");
      const workbook = XLSX.utils.book_new();
      for (const l of targetLists) {
        const snap = await getDocs(collection(db, "Companies", cc, "Lists", l.list_id, "Items"));
        const items = snap.docs.map(doc => { const d = doc.data(); return { "자재 ID": doc.id, "자재명": d.item_name || "", "현재고": d.quantity || 0, "안전재고": d.safety_stock || 0, "단위": d.unit || "개", "위치/구역": d.location || "", "최종수정": d.updated_at ? new Date(d.updated_at.seconds * 1000).toLocaleString() : "" }; });
        XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(items.length > 0 ? items : [{ "자재 ID": "데이터 없음" }]), l.list_name.slice(0, 30));
      }
      XLSX.writeFile(workbook, `[전체창고통합백업]_${new Date().toISOString().slice(0, 10)}.xlsx`);
      toast.success("전체 창고 자재 내역 통합 엑셀 다운로드 완료!");
    } catch (e) { console.error(e); toast.error("통합 자재 데이터 로드에 실패했습니다."); }
    finally { setIsExporting(null); }
  };

  const handleDownloadExpenses = async () => {
    if (!cc) return;
    setIsExporting("expenses");
    try {
      const XLSX = await import("xlsx");
      const snap = await getDocs(collection(db, "Companies", cc, "Expenses"));
      const expenses = snap.docs.map(doc => { const d = doc.data(); return { "전표 ID": doc.id, "지출일자": d.date || "", "구분": d.category === "FIXED" ? "고정비" : "변동비", "항목명": d.name || "", "지출금액": d.amount || 0, "비고": d.memo || "", "지점 ID": d.branch_id || "본사/공용" }; });
      if (expenses.length === 0) { toast.error("다운로드할 세무/지출 내역이 없습니다."); return; }
      const ws = XLSX.utils.json_to_sheet(expenses);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "세무지출내역");
      XLSX.writeFile(wb, `[세무백업]_지출내역_${new Date().toISOString().slice(0, 10)}.xlsx`);
      toast.success("세무/지출 백업 엑셀 다운로드 완료!");
    } catch (e) { console.error(e); toast.error("세무 데이터 로드에 실패했습니다."); }
    finally { setIsExporting(null); }
  };

  const handleDownloadJournalEntries = async (startM: number, endM: number) => {
    if (!cc) return;
    setIsExporting("journal");
    try {
      const XLSX = await import("xlsx");
      const snap = await getDocs(collection(db, "Companies", cc, "JournalEntries"));
      const filtered = snap.docs.map(doc => ({ id: doc.id, ...doc.data() as any })).filter((e: any) => {
        if (!e.date) return false;
        const m = parseInt(e.date.split("-")[1]);
        return m >= startM && m <= endM;
      });
      if (filtered.length === 0) { toast.error(`${startM}월부터 ${endM}월 사이의 전표 데이터가 존재하지 않습니다.`); return; }
      const formatted = filtered.map((e: any) => ({ "전표 일자": e.date || "", "차변 계정": e.debitAccount || "", "차변 금액": e.debitAmount || 0, "대변 계정": e.creditAccount || "", "대변 금액": e.creditAmount || 0, "적요/설명": e.description || "", "등록 일시": e.created_at ? new Date(e.created_at.seconds * 1000).toLocaleString() : "" }));
      const ws = XLSX.utils.json_to_sheet(formatted);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "일반전표");
      XLSX.writeFile(wb, `[전표백업]_${startM}월_${endM}월_일반전표.xlsx`);
      toast.success(`${startM}월 ~ ${endM}월 일반전표 내역 다운로드 완료!`);
    } catch (e) { console.error(e); toast.error("전표 데이터 수급에 실패했습니다."); }
    finally { setIsExporting(null); }
  };

  const handleDownloadPayrolls = async (m: number) => {
    if (!cc) return;
    setIsExporting("payroll");
    try {
      const XLSX = await import("xlsx");
      const targetMonth = `${new Date().getFullYear()}-${String(m).padStart(2, "0")}`;
      const snap = await getDocs(collection(db, "Companies", cc, "Payrolls"));
      const data = snap.docs.map(doc => doc.data()).filter((d: any) => d.month === targetMonth);
      if (data.length === 0) { toast.error(`${m}월 급여대장 데이터가 존재하지 않습니다.`); return; }
      const formatted = data.map((d: any) => ({ "귀속월": d.month || "", "사원명": d.employee_name || "", "기본급": d.base_salary || 0, "식대": d.meal_allowance || 0, "자가운전보조": d.vehicle_allowance || 0, "상여금": d.bonus || 0, "소득세": d.income_tax || 0, "국민연금": d.national_pension || 0, "건강보험": d.health_insurance || 0, "고용보험": d.employment_insurance || 0, "실지급액": d.net_pay || 0 }));
      const ws = XLSX.utils.json_to_sheet(formatted);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "급여대장");
      XLSX.writeFile(wb, `[인사백업]_급여대장_${targetMonth}.xlsx`);
      toast.success(`${m}월 급여대장 다운로드 완료!`);
    } catch (e) { console.error(e); toast.error("급여 데이터 조회에 실패했습니다."); }
    finally { setIsExporting(null); }
  };

  const handleDownloadAttendance = async (m: number) => {
    if (!cc) return;
    setIsExporting("attendance");
    try {
      const XLSX = await import("xlsx");
      const snap = await getDocs(collection(db, "Companies", cc, "Attendance"));
      const data = snap.docs.map(doc => doc.data()).filter((d: any) => {
        if (!d.date) return false;
        return parseInt(d.date.split("-")[1]) === m;
      });
      if (data.length === 0) { toast.error(`${m}월 근태기록 데이터가 존재하지 않습니다.`); return; }
      const formatted = data.map((d: any) => ({ "일자": d.date || "", "사원명": d.employee_name || "", "출근시간": d.clock_in || "", "퇴근시간": d.clock_out || "", "근무상태": d.status || "출근", "비고": d.memo || "" }));
      const ws = XLSX.utils.json_to_sheet(formatted);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "근태기록");
      XLSX.writeFile(wb, `[인사백업]_근태기록_${m}월.xlsx`);
      toast.success(`${m}월 근태기록 다운로드 완료!`);
    } catch (e) { console.error(e); toast.error("근태기록 조회에 실패했습니다."); }
    finally { setIsExporting(null); }
  };

  const handleDownloadLeaves = async () => {
    if (!cc) return;
    setIsExporting("leave");
    try {
      const XLSX = await import("xlsx");
      const snap = await getDocs(collection(db, "Companies", cc, "LeaveRequests"));
      const data = snap.docs.map(doc => doc.data());
      if (data.length === 0) { toast.error("휴가신청 내역 데이터가 존재하지 않습니다."); return; }
      const formatted = data.map((d: any) => ({ "기안자": d.employee_name || "", "휴가종류": d.leave_type || "", "시작일": d.start_date || "", "종료일": d.end_date || "", "사용시간/일수": d.duration || "", "결재상태": d.status || "대기", "사유": d.reason || "" }));
      const ws = XLSX.utils.json_to_sheet(formatted);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "휴가신청");
      XLSX.writeFile(wb, `[인사백업]_휴가신청내역.xlsx`);
      toast.success("휴가신청내역 다운로드 완료!");
    } catch (e) { console.error(e); toast.error("휴가신청내역 조회에 실패했습니다."); }
    finally { setIsExporting(null); }
  };

  const handleDownloadSalesOrders = async () => {
    if (!cc) return;
    setIsExporting("sales");
    try {
      const XLSX = await import("xlsx");
      const [salesSnap, ordersSnap] = await Promise.all([
        getDocs(collection(db, "Companies", cc, "SalesOrders")),
        getDocs(collection(db, "Companies", cc, "Orders")),
      ]);
      const merged = [...salesSnap.docs.map(doc => ({ type: "수주", ...doc.data() as any })), ...ordersSnap.docs.map(doc => ({ type: "발주", ...doc.data() as any }))];
      if (merged.length === 0) { toast.error("주문서/수발주 데이터가 존재하지 않습니다."); return; }
      const formatted = merged.map((d: any) => ({ "구분": d.type, "주문번호": d.order_number || d.id || "", "거래처명": d.client_name || "", "일자": d.date || d.order_date || "", "자재명": d.item_name || "", "수량": d.quantity || 0, "단가": d.price || 0, "합계금액": d.total_amount || ((d.quantity || 0) * (d.price || 0)), "상태": d.status || "대기" }));
      const ws = XLSX.utils.json_to_sheet(formatted);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "수발주현황");
      XLSX.writeFile(wb, `[영업백업]_주문_수발주현황.xlsx`);
      toast.success("수발주현황 다운로드 완료!");
    } catch (e) { console.error(e); toast.error("영업 데이터 조회에 실패했습니다."); }
    finally { setIsExporting(null); }
  };

  const handleDownloadProductionOrders = async () => {
    if (!cc) return;
    setIsExporting("production");
    try {
      const XLSX = await import("xlsx");
      const snap = await getDocs(collection(db, "Companies", cc, "ProductionOrders"));
      const data = snap.docs.map(doc => doc.data());
      if (data.length === 0) { toast.error("생산지시 데이터가 존재하지 않습니다."); return; }
      const formatted = data.map((d: any) => ({ "지시 번호": d.instruction_number || "", "생산 제품": d.product_name || "", "목표 수량": d.target_quantity || 0, "완료 수량": d.completed_quantity || 0, "시작 예정일": d.start_date || "", "지시 상태": d.status || "대기", "비고": d.memo || "" }));
      const ws = XLSX.utils.json_to_sheet(formatted);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "생산지시");
      XLSX.writeFile(wb, `[생산백업]_생산지시현황.xlsx`);
      toast.success("생산지시현황 다운로드 완료!");
    } catch (e) { console.error(e); toast.error("생산 데이터 조회에 실패했습니다."); }
    finally { setIsExporting(null); }
  };

  const handleDownloadBOM = async () => {
    if (!cc) return;
    setIsExporting("bom");
    try {
      const XLSX = await import("xlsx");
      const snap = await getDocs(collection(db, "Companies", cc, "BOM"));
      const data = snap.docs.map(doc => doc.data());
      if (data.length === 0) { toast.error("BOM 데이터가 존재하지 않습니다."); return; }
      const formatted = data.map((d: any) => ({ "모품목명": d.parent_item_name || "", "자품목명": d.child_item_name || "", "소요량": d.dosage || 0, "단위": d.unit || "개", "BOM 레벨": d.level || 1, "메모": d.memo || "" }));
      const ws = XLSX.utils.json_to_sheet(formatted);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "BOM목록");
      XLSX.writeFile(wb, `[생산백업]_BOM목록.xlsx`);
      toast.success("BOM 목록 다운로드 완료!");
    } catch (e) { console.error(e); toast.error("BOM 데이터 조회에 실패했습니다."); }
    finally { setIsExporting(null); }
  };

  const handleDownloadClients = async () => {
    if (!cc) return;
    setIsExporting("client");
    try {
      const XLSX = await import("xlsx");
      const snap = await getDocs(collection(db, "Companies", cc, "Clients"));
      const data = snap.docs.map(doc => doc.data());
      if (data.length === 0) { toast.error("거래처 데이터가 존재하지 않습니다."); return; }
      const formatted = data.map((d: any) => ({ "거래처 코드": d.client_code || "", "거래처명": d.client_name || "", "대표자명": d.ceo_name || "", "사업자번호": d.business_number || "", "연락처": d.phone || "", "주소": d.address || "", "구분": d.type || "영업/매출" }));
      const ws = XLSX.utils.json_to_sheet(formatted);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "거래처목록");
      XLSX.writeFile(wb, `[마스터백업]_거래처목록.xlsx`);
      toast.success("거래처 목록 다운로드 완료!");
    } catch (e) { console.error(e); toast.error("거래처 데이터 조회에 실패했습니다."); }
    finally { setIsExporting(null); }
  };

  return {
    isExporting,
    handleDownloadWarehouse,
    handleDownloadAllWarehouses,
    handleDownloadExpenses,
    handleDownloadJournalEntries,
    handleDownloadPayrolls,
    handleDownloadAttendance,
    handleDownloadLeaves,
    handleDownloadSalesOrders,
    handleDownloadProductionOrders,
    handleDownloadBOM,
    handleDownloadClients,
  };
}
