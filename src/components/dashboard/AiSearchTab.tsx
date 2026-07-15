"use client";

import { useMemo, useState, useEffect, useRef } from "react";
import { Cloud, CloudRain, CloudSnow, Sun, Paperclip, X, Search, Lock, ArrowDown, Sparkles, CornerDownLeft, FileSpreadsheet } from "lucide-react";
import Mascot3D, { MascotMood } from "@/components/dashboard/Mascot3D";
import LocalAiToggle from "@/components/dashboard/LocalAiToggle";
import LocalAiResultView from "@/components/dashboard/LocalAiResultView";
import { toast } from "sonner";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useExcelUploader } from "@/hooks/useExcelUploader";
import { useAiContextBuilder } from "@/hooks/useAiContextBuilder";
import * as XLSX from "xlsx";

interface LocalAiState {
  isAiActive: boolean;
  isDownloading: boolean;
  progress: number;
  statusText: string;
  isSupported: boolean;
  isGenerating: boolean;
  response: string;
  setResponse: (val: string) => void;
  toggleAi: () => void;
  askLocalAi: (prompt: string, systemPrompt?: string) => Promise<void>;
}

interface AiSearchTabProps {
  weather: { temp: number; status: string; location: string } | null;
  isSearching: boolean;
  mascotDrag: { x: number; y: number };
  dragContainerRef: React.RefObject<HTMLDivElement | null>;
  handlePointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  handlePointerMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  handlePointerUp: (e: React.PointerEvent<HTMLDivElement>) => void;
  mascotBubble: string;
  mascotMood: MascotMood;
  isDraggingMascot: boolean;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  searchQuery: string;
  setSearchQuery: (val: string) => void;
  matchedShortcuts: any[];
  handleShortcutClick: (shortcut: any) => void;
  appUser: any;
  localAi: LocalAiState;
  lists: any[];
}

export default function AiSearchTab({
  weather,
  isSearching,
  mascotDrag,
  dragContainerRef,
  handlePointerDown,
  handlePointerMove,
  handlePointerUp,
  mascotBubble,
  mascotMood,
  isDraggingMascot,
  fileInputRef,
  searchQuery,
  setSearchQuery,
  matchedShortcuts,
  handleShortcutClick,
  appUser,
  localAi,
  lists,
}: AiSearchTabProps) {

  const excelUploader = useExcelUploader();
  const contextBuilder = useAiContextBuilder();

  const [isExporting, setIsExporting] = useState<string | null>(null);

  // 본사 전지점 통합 조회 권한 판정
  const isHQAuth = useMemo(() => {
    if (!appUser) return false;
    return (
      appUser.role === 'master' || 
      appUser.role === 'admin' || 
      appUser.branch === 'HQ' || 
      appUser.branch === '본사' || 
      appUser.custom_permissions?.canViewAllBranches === true
    );
  }, [appUser]);

  // 회사 관리자로부터 부여받은 실제 권한 객체(custom_permissions) 기반 권한 평가 함수
  const hasPermission = (permissionType: string) => {
    // 1. 마스터(대표) 및 어드민(최고관리자)은 모든 권한 패스
    if (appUser?.role === "master" || appUser?.role === "admin") return true;

    const perms = appUser?.custom_permissions;
    if (!perms) return false;

    switch (permissionType) {
      case "warehouse": // 창고 관리 권한
        return perms.canManageWarehouse !== false;
      case "finance": // 회계/지출/전표 권한
        return perms.canViewExpenses !== false;
      case "payroll": // 급여대장 열람 권한 (매우 민감)
        return perms.canViewAllPayroll === true;
      case "hr": // 인사/근태/휴가 권한
        return perms.canViewHR !== false;
      case "sales": // 영업/수주 권한
        return perms.canViewSales !== false;
      case "production": // 생산/BOM 권한
        return perms.canViewProduction !== false;
      case "client": // 거래처 정보 열람 권한 (영업 또는 지출 권한 중 하나만 있어도 통과)
        return perms.canViewSales !== false || perms.canViewExpenses !== false;
      default:
        return false;
    }
  };

  // 사용자의 다운로드 및 백업 의도 분석 (Fuzzy)
  const downloadTriggers = useMemo(() => {
    if (!searchQuery.trim()) return null;
    const queryLower = searchQuery.toLowerCase().trim();
    const isDownloadIntent = /(다운로드|백업|다운|엑셀|excel|내려|받게|저장|정리|출력|만들어|보고|양식)/.test(queryLower);
    if (!isDownloadIntent) return null;

    // 1. 창고 목록 중 매칭되는 창고가 있는지 확인
    const matchedWarehouse = lists.find(l => queryLower.includes(l.list_name.toLowerCase()));
    // 2. 세무/지출/비용 언급 여부 확인
    const hasTaxIntent = /(세무|지출|비용|돈|회계)/.test(queryLower) && !/(전표|장부)/.test(queryLower);
    // 3. 창고라는 글자만 있고 특정 창고명이 없을 때 전체 창고 백업으로 판정
    const allWarehouses = queryLower.includes("창고") && !matchedWarehouse;

    // 4. 기간 매칭 (@@월부터 @@월까지 전표)
    const rangeMatch = queryLower.match(/(\d+)\s*월\s*(?:부터|~|-|에서|까지)\s*(\d+)\s*월/);
    const singleMatch = queryLower.match(/(\d+)\s*월/);
    const isJournalIntent = /(전표|장부|분개)/.test(queryLower);

    let startMonth = 0;
    let endMonth = 0;
    if (rangeMatch) {
      startMonth = parseInt(rangeMatch[1]);
      endMonth = parseInt(rangeMatch[2]);
    } else if (singleMatch) {
      startMonth = parseInt(singleMatch[1]);
      endMonth = startMonth;
    }

    // 5. 급여대장
    const isPayrollIntent = /(급여|월급|명세서|페이롤)/.test(queryLower);
    // 6. 근태기록
    const isAttendanceIntent = /(근태|출퇴근|출근|퇴근|근무)/.test(queryLower);
    // 7. 휴가신청
    const isLeaveIntent = /(휴가|연차|월차|반차|조퇴)/.test(queryLower);
    // 8. 영업 주문서 (수주/발주)
    const isSalesIntent = /(수주|발주|주문|오더|납품|판매)/.test(queryLower);
    // 9. 생산지시
    const isProductionIntent = /(생산|공정|지시|제조)/.test(queryLower);
    // 10. BOM
    const isBomIntent = /(bom|자재명세|봄)/.test(queryLower);
    // 11. 거래처
    const isClientIntent = /(거래처|고객|회사|파트너)/.test(queryLower);

    return {
      warehouse: matchedWarehouse || null,
      allWarehouses,
      tax: hasTaxIntent,
      journal: isJournalIntent && startMonth > 0 && endMonth > 0 ? { startMonth, endMonth } : null,
      payroll: isPayrollIntent ? { month: startMonth || new Date().getMonth() + 1 } : null,
      attendance: isAttendanceIntent ? { month: startMonth || new Date().getMonth() + 1 } : null,
      leave: isLeaveIntent,
      sales: isSalesIntent,
      production: isProductionIntent,
      bom: isBomIntent,
      client: isClientIntent
    };
  }, [searchQuery, lists]);

  // 본사 권한 여부와 매칭 상태에 따른 실제 조회 가능한 창고 목록 필터링
  const viewableLists = useMemo(() => {
    return lists.filter(l => {
      // 1. 본사 권한을 가졌거나 마스터면 모든 지점 창고 다운로드 허용
      if (isHQAuth) return true;
      // 2. 지사 직원은 본인 소속 지점 창고 및 공용(common) 창고만 다운로드 허용
      const isCommon = !l.branch_id || l.branch_id === "common";
      const isMyBranch = l.branch_id === appUser?.branch_id;
      return isCommon || isMyBranch;
    });
  }, [lists, isHQAuth, appUser]);

  const handleDownloadWarehouse = async (listId: string, listName: string) => {
    const cc = appUser?.company_code;
    if (!cc) return;
    setIsExporting(listId);
    try {
      const snap = await getDocs(collection(db, "Companies", cc, "Lists", listId, "Items"));
      const items = snap.docs.map(doc => {
        const d = doc.data();
        return {
          "자재 ID": doc.id,
          "자재명": d.item_name || "",
          "현재고": d.quantity || 0,
          "안전재고": d.safety_stock || 0,
          "단위": d.unit || "개",
          "위치/구역": d.location || "",
          "최종수정": d.updated_at ? new Date(d.updated_at.seconds * 1000).toLocaleString() : ""
        };
      });

      if (items.length === 0) {
        toast.error(`"${listName}" 창고에 자재 데이터가 없습니다.`);
        return;
      }

      const ws = XLSX.utils.json_to_sheet(items);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "자재목록");
      XLSX.writeFile(wb, `[자재백업]_${listName}_${new Date().toISOString().slice(0, 10)}.xlsx`);
      toast.success(`"${listName}" 자재 내역 엑셀 다운로드 완료!`);
    } catch (e) {
      console.error(e);
      toast.error("자재 데이터 로드에 실패했습니다.");
    } finally {
      setIsExporting(null);
    }
  };

  // 전체 조회 가능한 창고 목록 통합 엑셀 다운로드 (Sheet별 개별화하여 단일 파일로 묶어 패키징 다운로드)
  const handleDownloadAllWarehouses = async (targetLists: any[]) => {
    const cc = appUser?.company_code;
    if (!cc || targetLists.length === 0) return;
    setIsExporting("all_warehouses");
    try {
      const workbook = XLSX.utils.book_new();
      
      for (const l of targetLists) {
        const snap = await getDocs(collection(db, "Companies", cc, "Lists", l.list_id, "Items"));
        const items = snap.docs.map(doc => {
          const d = doc.data();
          return {
            "자재 ID": doc.id,
            "자재명": d.item_name || "",
            "현재고": d.quantity || 0,
            "안전재고": d.safety_stock || 0,
            "단위": d.unit || "개",
            "위치/구역": d.location || "",
            "최종수정": d.updated_at ? new Date(d.updated_at.seconds * 1000).toLocaleString() : ""
          };
        });
        
        const sheetName = l.list_name.slice(0, 30);
        const ws = XLSX.utils.json_to_sheet(items.length > 0 ? items : [{"자재 ID": "데이터 없음"}]);
        XLSX.utils.book_append_sheet(workbook, ws, sheetName);
      }
      
      XLSX.writeFile(workbook, `[전체창고통합백업]_${new Date().toISOString().slice(0, 10)}.xlsx`);
      toast.success("전체 창고 자재 내역 통합 엑셀 다운로드 완료!");
    } catch (e) {
      console.error(e);
      toast.error("통합 자재 데이터 로드에 실패했습니다.");
    } finally {
      setIsExporting(null);
    }
  };

  const handleDownloadExpenses = async () => {
    const cc = appUser?.company_code;
    if (!cc) return;
    setIsExporting("expenses");
    try {
      const snap = await getDocs(collection(db, "Companies", cc, "Expenses"));
      const expenses = snap.docs.map(doc => {
        const d = doc.data();
        return {
          "전표 ID": doc.id,
          "지출일자": d.date || "",
          "구분": d.category === "FIXED" ? "고정비" : "변동비",
          "항목명": d.name || "",
          "지출금액": d.amount || 0,
          "비고": d.memo || "",
          "지점 ID": d.branch_id || "본사/공용"
        };
      });

      if (expenses.length === 0) {
        toast.error("다운로드할 세무/지출 내역이 없습니다.");
        return;
      }

      const ws = XLSX.utils.json_to_sheet(expenses);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "세무지출내역");
      XLSX.writeFile(wb, `[세무백업]_지출내역_${new Date().toISOString().slice(0, 10)}.xlsx`);
      toast.success("세무/지출 백업 엑셀 다운로드 완료!");
    } catch (e) {
      console.error(e);
      toast.error("세무 데이터 로드에 실패했습니다.");
    } finally {
      setIsExporting(null);
    }
  };

  const handleDownloadJournalEntries = async (startM: number, endM: number) => {
    const cc = appUser?.company_code;
    if (!cc) return;
    setIsExporting("journal");
    try {
      const snap = await getDocs(collection(db, "Companies", cc, "JournalEntries"));
      const entries = snap.docs.map(doc => ({ id: doc.id, ...doc.data() as any }));

      const filtered = entries.filter((e: any) => {
        if (!e.date) return false;
        const m = parseInt(e.date.split("-")[1]);
        return m >= startM && m <= endM;
      });

      if (filtered.length === 0) {
        toast.error(`${startM}월부터 ${endM}월 사이의 전표 데이터가 존재하지 않습니다.`);
        return;
      }

      const formatted = filtered.map((e: any) => ({
        "전표 일자": e.date || "",
        "차변 계정": e.debitAccount || "",
        "차변 금액": e.debitAmount || 0,
        "대변 계정": e.creditAccount || "",
        "대변 금액": e.creditAmount || 0,
        "적요/설명": e.description || "",
        "등록 일시": e.created_at ? new Date(e.created_at.seconds * 1000).toLocaleString() : ""
      }));

      const ws = XLSX.utils.json_to_sheet(formatted);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "일반전표");
      XLSX.writeFile(wb, `[전표백업]_${startM}월_${endM}월_일반전표.xlsx`);
      toast.success(`${startM}월 ~ ${endM}월 일반전표 내역 다운로드 완료!`);
    } catch (e) {
      console.error(e);
      toast.error("전표 데이터 수급에 실패했습니다.");
    } finally {
      setIsExporting(null);
    }
  };

  const handleDownloadPayrolls = async (m: number) => {
    const cc = appUser?.company_code;
    if (!cc) return;
    setIsExporting("payroll");
    try {
      const snap = await getDocs(collection(db, "Companies", cc, "Payrolls"));
      const targetMonth = `${new Date().getFullYear()}-${String(m).padStart(2, '0')}`;
      const data = snap.docs.map(doc => doc.data()).filter((d: any) => d.month === targetMonth);

      if (data.length === 0) {
        toast.error(`${m}월 급여대장 데이터가 존재하지 않습니다.`);
        return;
      }

      const formatted = data.map((d: any) => ({
        "귀속월": d.month || "",
        "사원명": d.employee_name || "",
        "기본급": d.base_salary || 0,
        "식대": d.meal_allowance || 0,
        "자가운전보조": d.vehicle_allowance || 0,
        "상여금": d.bonus || 0,
        "소득세": d.income_tax || 0,
        "국민연금": d.national_pension || 0,
        "건강보험": d.health_insurance || 0,
        "고용보험": d.employment_insurance || 0,
        "실지급액": d.net_pay || 0
      }));

      const ws = XLSX.utils.json_to_sheet(formatted);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "급여대장");
      XLSX.writeFile(wb, `[인사백업]_급여대장_${targetMonth}.xlsx`);
      toast.success(`${m}월 급여대장 다운로드 완료!`);
    } catch (e) {
      console.error(e);
      toast.error("급여 데이터 조회에 실패했습니다.");
    } finally {
      setIsExporting(null);
    }
  };

  const handleDownloadAttendance = async (m: number) => {
    const cc = appUser?.company_code;
    if (!cc) return;
    setIsExporting("attendance");
    try {
      const snap = await getDocs(collection(db, "Companies", cc, "Attendance"));
      const data = snap.docs.map(doc => doc.data()).filter((d: any) => {
        if (!d.date) return false;
        const monthNum = parseInt(d.date.split("-")[1]);
        return monthNum === m;
      });

      if (data.length === 0) {
        toast.error(`${m}월 근태기록 데이터가 존재하지 않습니다.`);
        return;
      }

      const formatted = data.map((d: any) => ({
        "일자": d.date || "",
        "사원명": d.employee_name || "",
        "출근시간": d.clock_in || "",
        "퇴근시간": d.clock_out || "",
        "근무상태": d.status || "출근",
        "비고": d.memo || ""
      }));

      const ws = XLSX.utils.json_to_sheet(formatted);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "근태기록");
      XLSX.writeFile(wb, `[인사백업]_근태기록_${m}월.xlsx`);
      toast.success(`${m}월 근태기록 다운로드 완료!`);
    } catch (e) {
      console.error(e);
      toast.error("근태기록 조회에 실패했습니다.");
    } finally {
      setIsExporting(null);
    }
  };

  const handleDownloadLeaves = async () => {
    const cc = appUser?.company_code;
    if (!cc) return;
    setIsExporting("leave");
    try {
      const snap = await getDocs(collection(db, "Companies", cc, "LeaveRequests"));
      const data = snap.docs.map(doc => doc.data());

      if (data.length === 0) {
        toast.error("휴가신청 내역 데이터가 존재하지 않습니다.");
        return;
      }

      const formatted = data.map((d: any) => ({
        "기안자": d.employee_name || "",
        "휴가종류": d.leave_type || "",
        "시작일": d.start_date || "",
        "종료일": d.end_date || "",
        "사용시간/일수": d.duration || "",
        "결재상태": d.status || "대기",
        "사유": d.reason || ""
      }));

      const ws = XLSX.utils.json_to_sheet(formatted);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "휴가신청");
      XLSX.writeFile(wb, `[인사백업]_휴가신청내역.xlsx`);
      toast.success("휴가신청내역 다운로드 완료!");
    } catch (e) {
      console.error(e);
      toast.error("휴가신청내역 조회에 실패했습니다.");
    } finally {
      setIsExporting(null);
    }
  };

  const handleDownloadSalesOrders = async () => {
    const cc = appUser?.company_code;
    if (!cc) return;
    setIsExporting("sales");
    try {
      const [salesSnap, ordersSnap] = await Promise.all([
        getDocs(collection(db, "Companies", cc, "SalesOrders")),
        getDocs(collection(db, "Companies", cc, "Orders"))
      ]);

      const sales = salesSnap.docs.map(doc => ({ type: "수주", ...doc.data() as any }));
      const orders = ordersSnap.docs.map(doc => ({ type: "발주", ...doc.data() as any }));
      const merged = [...sales, ...orders];

      if (merged.length === 0) {
        toast.error("주문서/수발주 데이터가 존재하지 않습니다.");
        return;
      }

      const formatted = merged.map((d: any) => ({
        "구분": d.type,
        "주문번호": d.order_number || d.id || "",
        "거래처명": d.client_name || "",
        "일자": d.date || d.order_date || "",
        "자재명": d.item_name || "",
        "수량": d.quantity || 0,
        "단가": d.price || 0,
        "합계금액": d.total_amount || ((d.quantity || 0) * (d.price || 0)),
        "상태": d.status || "대기"
      }));

      const ws = XLSX.utils.json_to_sheet(formatted);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "수발주현황");
      XLSX.writeFile(wb, `[영업백업]_주문_수발주현황.xlsx`);
      toast.success("수발주현황 다운로드 완료!");
    } catch (e) {
      console.error(e);
      toast.error("영업 데이터 조회에 실패했습니다.");
    } finally {
      setIsExporting(null);
    }
  };

  const handleDownloadProductionOrders = async () => {
    const cc = appUser?.company_code;
    if (!cc) return;
    setIsExporting("production");
    try {
      const snap = await getDocs(collection(db, "Companies", cc, "ProductionOrders"));
      const data = snap.docs.map(doc => doc.data());

      if (data.length === 0) {
        toast.error("생산지시 데이터가 존재하지 않습니다.");
        return;
      }

      const formatted = data.map((d: any) => ({
        "지시 번호": d.instruction_number || "",
        "생산 제품": d.product_name || "",
        "목표 수량": d.target_quantity || 0,
        "완료 수량": d.completed_quantity || 0,
        "시작 예정일": d.start_date || "",
        "지시 상태": d.status || "대기",
        "비고": d.memo || ""
      }));

      const ws = XLSX.utils.json_to_sheet(formatted);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "생산지시");
      XLSX.writeFile(wb, `[생산백업]_생산지시현황.xlsx`);
      toast.success("생산지시현황 다운로드 완료!");
    } catch (e) {
      console.error(e);
      toast.error("생산 데이터 조회에 실패했습니다.");
    } finally {
      setIsExporting(null);
    }
  };

  const handleDownloadBOM = async () => {
    const cc = appUser?.company_code;
    if (!cc) return;
    setIsExporting("bom");
    try {
      const snap = await getDocs(collection(db, "Companies", cc, "BOM"));
      const data = snap.docs.map(doc => doc.data());

      if (data.length === 0) {
        toast.error("BOM 데이터가 존재하지 않습니다.");
        return;
      }

      const formatted = data.map((d: any) => ({
        "모품목명": d.parent_item_name || "",
        "자품목명": d.child_item_name || "",
        "소요량": d.dosage || 0,
        "단위": d.unit || "개",
        "BOM 레벨": d.level || 1,
        "메모": d.memo || ""
      }));

      const ws = XLSX.utils.json_to_sheet(formatted);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "BOM목록");
      XLSX.writeFile(wb, `[생산백업]_BOM목록.xlsx`);
      toast.success("BOM 목록 다운로드 완료!");
    } catch (e) {
      console.error(e);
      toast.error("BOM 데이터 조회에 실패했습니다.");
    } finally {
      setIsExporting(null);
    }
  };

  const handleDownloadClients = async () => {
    const cc = appUser?.company_code;
    if (!cc) return;
    setIsExporting("client");
    try {
      const snap = await getDocs(collection(db, "Companies", cc, "Clients"));
      const data = snap.docs.map(doc => doc.data());

      if (data.length === 0) {
        toast.error("거래처 데이터가 존재하지 않습니다.");
        return;
      }

      const formatted = data.map((d: any) => ({
        "거래처 코드": d.client_code || "",
        "거래처명": d.client_name || "",
        "대표자명": d.ceo_name || "",
        "사업자번호": d.business_number || "",
        "연락처": d.phone || "",
        "주소": d.address || "",
        "구분": d.type || "영업/매출"
      }));

      const ws = XLSX.utils.json_to_sheet(formatted);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "거래처목록");
      XLSX.writeFile(wb, `[마스터백]_거래처목록.xlsx`);
      toast.success("거래처 목록 다운로드 완료!");
    } catch (e) {
      console.error(e);
      toast.error("거래처 데이터 조회에 실패했습니다.");
    } finally {
      setIsExporting(null);
    }
  };

  const [branches, setBranches] = useState<string[]>([]);

  useEffect(() => {
    const loadBranches = async () => {
      if (!appUser?.company_code) return;
      try {
        const snap = await getDocs(collection(db, "Companies", appUser.company_code, "Branches"));
        const branchNames = snap.docs.map(doc => doc.data().branch_name as string).filter(Boolean);
        setBranches(branchNames);
      } catch (e) {
        console.error("AI 지점 목록 로드 실패:", e);
      }
    };
    loadBranches();
  }, [appUser?.company_code]);

  // 동적 시스템 프롬프트 조립 (프로필, 지점목록, ERP 메뉴 컨텍스트 주입)
  const dynamicSystemPrompt = useMemo(() => {
    const weatherInfo = weather 
      ? `현재 본사 날씨 정보: [위치: ${weather.location}], [상태: ${weather.status}], [온도: ${weather.temp}°C] 입니다.` 
      : "현재 본사 날씨 정보: 실시간 날씨 데이터가 수집되지 않았습니다.";

    const userInfo = appUser 
      ? `로그인 프로필: 이름은 [${appUser.user_name || '사원'}], 직급은 [${appUser.rank || '사원'}], 역할은 [${appUser.role || '사원'}] 입니다. 본사 코드는 [${appUser.company_code || '무소속'}] 입니다.`
      : "로그인 프로필: 로그인 정보가 없습니다.";

    const branchList = branches.length > 0
      ? `등록된 지점 목록: [본사], ${branches.map(b => `[${b}]`).join(', ')}`
      : "등록된 지점 목록: [본사]만 존재합니다.";

    return `당신은 코빌원 ERP 시스템의 똑똑하고 친절한 AI 업무 비서입니다.
아래의 [실시간 날씨 정보], [로그인 사용자 정보], [등록된 지점 목록]과 RAG로 공급되는 [추가 비즈니스 정보]를 활용하여 질문에 지능적으로 답변해주세요.

[기본 시스템 정보]
- ${weatherInfo}
- ${userInfo}
- ${branchList}

[ERP 메뉴 목록 및 이동 경로]
- '대시보드 홈 / AI 검색': /dashboard?tab=ai (메인 대시보드 및 검색)
- '일정 / 캘린더': /dashboard?tab=calendar (회사 일정 달력)
- '재고 대시보드': /dashboard?tab=inventory (자재 총괄 대시보드)
- '스마트 회계 & 자금': /finance (전표 및 총계정원장 메인)
- '일반전표 관리': /finance/journal-entries (분개 및 전표 등록)
- '총계정원장': /finance/general-ledger (장부 조회)
- '금융/세무 통합관리': /finance/tax-finance (카드/통장/세금계산서 연동)
- '영업 & 구매 사이클': /sales (수주 및 발주 관리)
- '수금 관리': /sales?tab=collections (수금 등록 및 미수금)
- '주문서 현황': /sales?tab=orders (주문서 조회)
- '생산 & 다단계 BOM': /production (BOM 및 생산 공정)
- '인사 & 급여 관리': /hr (임직원 급여 및 인사카드)
- '근태 기록': /hr?tab=attendance (출퇴근 관리)
- '급여 명세': /hr?tab=payroll (급여 대장 작성)
- '휴가 관리': /hr?tab=leave (연차 신청 및 승인)
- '다목적 전자결재': /approval (결재 상신 및 대기함)
- '창고 재고이동': /branch-transfer (지점간 자재 이동)
- '입출고 내역': /transactions (전체 수불 기록 조회)
- '거래처 관리': /clients (고객/거래처 관리)
- '구독 및 결제 관리': /settings/billing (요금제 및 billing)
- '환경 설정': /settings (회사 정보 및 권한)

[답변 작성 가이드]
1. 사용자가 날씨를 물어보면 위의 [실시간 날씨 정보] 및 RAG 데이터를 기반으로 도시별 날씨를 상세하게 안내해줘.
2. 사용자가 지점 목록이나 사용 가능한 기능(메뉴)을 물어보면 위의 [지점 목록] 및 [ERP 메뉴 목록]에 입각하여 정확하게 대답해줘.
3. 사용자가 직급이나 역할, 본사코드를 물어보면 위의 [로그인 사용자 정보]에 입각하여 본인의 프로필을 답해줘.
4. 코빌원의 세부 ERP 기능 사용법을 질문하면 위치(메뉴 경로)와 사용 방법을 핵심만 3~5문장 이내로 친절하게 한국어로 대답해줘.
5. 코빌원 ERP 범위를 벗어나는 일반 교양, 역사, 뉴스, 트렌드, 정보 등 대시보드 외 질문에는 제공된 [* [실시간 인터넷 웹 검색 결과 (참고자료)]] 컨텍스트를 바탕으로 사실에 입각하여 성실하고 친절하게 한국어로 대답해줘.`;
  }, [weather, appUser, branches]);

  // AI ON: ERP 질문 전송 / AI OFF: 메뉴 바로가기
  const handleSearchSubmit = async () => {
    if (!searchQuery.trim()) return;

    if (localAi.isAiActive) {
      localAi.setResponse("");
      const ragContext = await contextBuilder.buildAiContext(searchQuery);

      let excelContext = "";
      if (excelUploader.excelData.length > 0) {
        const sample = excelUploader.excelData.slice(0, 3);
        const cols = Object.keys(excelUploader.excelData[0] || {});
        excelContext = `\n\n--- [첨부 엑셀 파일 정보] ---\n파일명: ${excelUploader.fileName}\n데이터 건수: ${excelUploader.excelData.length}건\n컬럼 구조: [${cols.join(', ')}]\n상위 3개 행 샘플: ${JSON.stringify(sample)}\n\n사용자가 이 파일의 업로드나 분석을 요구했습니다. 데이터 컬럼명과 샘플 내용을 확인하여 '자재 목록', '일반전표', '거래처 목록' 3개 중 하나로 대형 분류를 정확히 판별하고 한국어로 설명과 함께 알려줘.`;
      }

      const finalSystemPrompt = `${dynamicSystemPrompt}\n\n${ragContext}${excelContext}`;
      await localAi.askLocalAi(searchQuery, finalSystemPrompt);
    } else {
      if (matchedShortcuts.length > 0) handleShortcutClick(matchedShortcuts[0]);
    }
  };

  // AI 답변 완료 시 엑셀 데이터 성격 분류 판독
  useEffect(() => {
    if (localAi.response && !localAi.isGenerating) {
      const res = localAi.response;
      if (res.includes("자재 목록")) {
        excelUploader.setDetectedType("items");
      } else if (res.includes("일반전표")) {
        excelUploader.setDetectedType("entries");
      } else if (res.includes("거래처 목록")) {
        excelUploader.setDetectedType("clients");
      }
    }
  }, [localAi.response, localAi.isGenerating]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      await excelUploader.parseExcelFile(file);
      toast.success(`"${file.name}" 파싱 성공! (총 ${excelUploader.excelData.length}행)`);
      setSearchQuery(`${file.name} 분석하고 등록해줘.`);
    } catch (err) {
      console.error(err);
      toast.error("엑셀 파일 파싱에 실패했습니다.");
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      handleSearchSubmit();
    }
  };

  return (
    <div className="w-full bg-white/40 dark:bg-neutral-900/10 border border-neutral-200/65 dark:border-neutral-800/80 rounded-[32px] p-6 shadow-xl backdrop-blur-2xl transition-all duration-[600ms] flex flex-col space-y-6">
      <div ref={dragContainerRef} className="relative w-full h-[180px] flex items-center justify-center pointer-events-none z-20">
        
        {/* Mascot drag & interaction wrapper */}
        <div 
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          style={{ transform: `translate(${mascotDrag.x}px, ${mascotDrag.y}px)` }}
          className="absolute z-20 cursor-grab active:cursor-grabbing pointer-events-auto"
        >
          <Mascot3D 
            mascotMood={mascotMood} 
            isDraggingMascot={isDraggingMascot}
            isSearching={isSearching}
          />
        </div>

        {/* Mascot Speech Bubble */}
        <div className="absolute top-0 z-10 bg-white/95 dark:bg-neutral-900/95 border border-neutral-200 dark:border-neutral-800 px-5 py-3 rounded-2xl shadow-lg max-w-[280px] pointer-events-none text-center">
          <p className="text-[11px] font-extrabold text-neutral-800 dark:text-neutral-200 leading-normal whitespace-pre-line">
            {mascotBubble}
          </p>
          <div className="absolute bottom-[-6px] left-1/2 -translate-x-1/2 w-3 h-3 bg-white dark:bg-neutral-900 border-r border-b border-neutral-200 dark:border-neutral-800 rotate-45" />
        </div>
      </div>

      <div className="w-full max-w-4xl flex flex-col items-center justify-center space-y-3 z-10 mx-auto">
        {/* 날씨 배지 */}
        {weather && (
          <div className="order-1 z-10 flex items-center gap-2 bg-white/60 dark:bg-neutral-900/60 backdrop-blur-md px-4 py-2 rounded-full border border-neutral-200/50 dark:border-neutral-800 text-xs font-bold shadow-sm">
            <span key={`${weather.location}_${weather.temp}`} className="weather-text-fade flex items-center gap-1.5 text-neutral-800 dark:text-neutral-200">
              {weather.status === '비' && <CloudRain className="w-4 h-4 text-blue-500 animate-bounce" />}
              {weather.status === '눈' && <CloudSnow className="w-4 h-4 text-sky-400 animate-spin" style={{ animationDuration: '6s' }} />}
              {weather.status === '흐림' && <Cloud className="w-4 h-4 text-neutral-400 animate-pulse" />}
              {weather.status === '맑음' && <Sun className="w-4 h-4 text-orange-500 animate-spin" style={{ animationDuration: '10s' }} />}
              <span>{weather.location || "현재위치"} • {weather.status} {weather.temp}°C</span>
            </span>
          </div>
        )}

        {/* 타이틀 */}
        <div className="order-2 text-center space-y-2">
          <h2 className="text-2xl font-black text-neutral-800 dark:text-white flex items-center justify-center gap-2">
            {localAi.isAiActive
              ? <><Sparkles className="w-6 h-6 text-blue-500 animate-pulse" /> 코빌원 AI 업무 비서</>
              : "무엇이든 검색해 보세요"
            }
          </h2>
          <p className="text-xs text-neutral-400 dark:text-neutral-500">
            {localAi.isAiActive
              ? "실시간 날씨/환율 질문, 재고/지출/결재 대기 요약, 엑셀 첨부 자동 등록까지 대행합니다."
              : "창고 지점, 자재 목록, 인사/회계 사이드바 메뉴 등 코빌원의 모든 위치로 이동할 수 있습니다."}
          </p>
        </div>

        {/* 마스코트 (3D Canvas 왜곡과 깨짐 방지: 검색결과를 전혀 가리지 않도록 결과 표출 시 완전히 우측 바깥 경계인 md:translate-x-[490px]로 쫓아냄!) */}
        <div className={`relative flex flex-col items-center justify-center w-full max-w-md z-20 order-3 mt-1 -mb-[72px] transition-transform duration-[800ms] cubic-bezier(0.16, 1, 0.3, 1) will-change-transform ${
          isSearching 
            ? "translate-y-[420px] md:translate-x-[490px] translate-x-0" 
            : (!localAi.isAiActive
                ? "translate-y-[82px] md:translate-x-[270px] translate-x-0"
                : "translate-y-0 translate-x-0")
        }`}>
          <svg className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-40 h-40 pointer-events-none overflow-visible">
            {(mascotDrag.x !== 0 || mascotDrag.y !== 0) && (
              <line x1="0" y1="0" x2={-mascotDrag.x} y2={-mascotDrag.y} stroke="#3b82f6" strokeWidth="2.5" strokeDasharray="5 5" opacity="0.65" />
            )}
          </svg>
        </div>

        {/* Search Bar / Input wrapper */}
        <div className="order-4 w-full space-y-4 pt-16">
          <div className="relative bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-lg p-2.5 flex items-center gap-3 focus-within:ring-2 focus-within:ring-blue-500/50 transition-all">
            <input 
              type="file" 
              ref={fileInputRef} 
              className="hidden"
              accept=".xlsx, .xls"
              onChange={handleFileChange} 
            />

            <button type="button" onClick={() => fileInputRef.current?.click()}
              className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors shrink-0 text-neutral-500 hover:text-neutral-700" title="엑셀 파일 첨부">
              <Paperclip className="w-5 h-5" />
            </button>

            <input type="text"
              placeholder={localAi.isAiActive ? "기능 질문, 실시간 날씨/환율, 엑셀 첨부 자동 분석..." : "지점명, 자재명, 메뉴이름(회계/BOM/급여 등)을 입력하세요..."}
              value={searchQuery} onChange={e => setSearchQuery(e.target.value)} onKeyDown={handleKeyDown}
              className="flex-1 bg-transparent p-2 text-sm text-neutral-800 dark:text-neutral-100 focus:outline-none" />

            {searchQuery.trim() !== "" && (
              <button type="button" onClick={() => { setSearchQuery(""); localAi.setResponse(""); excelUploader.handleReset(); }}
                className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors shrink-0 text-neutral-400 hover:text-neutral-600" title="지우기">
                <X className="w-4 h-4" />
              </button>
            )}

            {/* AI Toggle + Search Button */}
            <div className="relative flex flex-col items-center shrink-0 gap-1">
              <LocalAiToggle
                isAiActive={localAi.isAiActive}
                isDownloading={localAi.isDownloading}
                isSupported={localAi.isSupported}
                progress={localAi.progress}
                statusText={localAi.statusText}
                toggleAi={localAi.toggleAi}
              />
              <button type="button" onClick={handleSearchSubmit}
                disabled={localAi.isAiActive && localAi.isGenerating}
                className="p-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl transition-colors shadow-md shadow-blue-500/20 disabled:opacity-60"
                title={localAi.isAiActive ? "AI에게 질문하기" : "검색"}>
                {localAi.isAiActive ? <CornerDownLeft className="w-4 h-4" /> : <Search className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* LocalAiResultView: AI 답변 출력 및 자동 업로드 버튼 연계 */}
          <LocalAiResultView 
            isGenerating={localAi.isGenerating} 
            response={localAi.response} 
            detectedType={excelUploader.detectedType}
            isUploading={excelUploader.isUploading}
            onUpload={excelUploader.uploadToFirebase}
            onResetExcel={excelUploader.handleReset}
          />

          {/* 실시간 백업 및 다운로드 퀵 액션 연동 */}
          {downloadTriggers && (
            <div className="w-full mt-2 p-4 rounded-xl border border-blue-500/20 bg-blue-50/30 dark:bg-blue-950/20 backdrop-blur-md flex flex-col sm:flex-row justify-between items-center gap-3 animate-in fade-in slide-in-from-bottom-2 duration-300">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs font-bold text-neutral-800 dark:text-neutral-200">데이터 백업/다운로드 퀵 액션</h4>
                  <p className="text-[10px] text-neutral-400 dark:text-neutral-500 truncate mt-0.5">권한 등급에 부합하는 자료의 다운로드를 지원합니다.</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 w-full sm:w-auto shrink-0 justify-end">
                
                {/* 1. 창고 자재 다운로드 (권한 보유 시 다운로드 가능) */}
                {(downloadTriggers.warehouse || downloadTriggers.allWarehouses) && hasPermission("warehouse") && (
                  <>
                    {/* 전체 통합 다운로드 단추 (검색된 창고가 2개 이상이거나 전체 창고 요구 시 노출) */}
                    {viewableLists.length > 1 && (
                      <button
                        onClick={() => handleDownloadAllWarehouses(viewableLists)}
                        disabled={isExporting !== null}
                        className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 py-1.5 text-[10px] font-extrabold text-white bg-blue-700 hover:bg-blue-800 disabled:bg-neutral-400 rounded-lg shadow-md transition-all ring-2 ring-blue-400/30"
                      >
                        {isExporting === "all_warehouses" ? "통합 생성중..." : "📥 [통합] 전체 창고 받기"}
                      </button>
                    )}
                    {/* 개별 창고 다운로드 단추 세트 */}
                    {viewableLists.map(l => (
                      <button
                        key={l.list_id}
                        onClick={() => handleDownloadWarehouse(l.list_id, l.list_name)}
                        disabled={isExporting !== null}
                        className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 text-[10px] font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-neutral-400 rounded-lg shadow-sm transition-all"
                      >
                        {isExporting === l.list_id ? "생성중..." : `📥 ${l.list_name} 받기`}
                      </button>
                    ))}
                  </>
                )}

                {/* 세무/지출 엑셀 다운로드 (회계 권한 보유 시) */}
                {downloadTriggers.tax && hasPermission("finance") && (
                  <button
                    onClick={handleDownloadExpenses}
                    disabled={isExporting !== null}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 text-[10px] font-bold text-white bg-pink-600 hover:bg-pink-700 disabled:bg-neutral-400 rounded-lg shadow-sm transition-all"
                  >
                    {isExporting === "expenses" ? "생성중..." : "📥 세무내역 받기"}
                  </button>
                )}

                {/* 특정 기간 전표 다운로드 단추 (회계 권한 보유 시) */}
                {downloadTriggers.journal && hasPermission("finance") && (
                  <button
                    onClick={() => handleDownloadJournalEntries(downloadTriggers.journal!.startMonth, downloadTriggers.journal!.endMonth)}
                    disabled={isExporting !== null}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 text-[10px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:bg-neutral-400 rounded-lg shadow-sm transition-all"
                  >
                    {isExporting === "journal" ? "생성중..." : `📥 ${downloadTriggers.journal.startMonth}월~${downloadTriggers.journal.endMonth}월 전표 받기`}
                  </button>
                )}

                {/* 급여대장 다운로드 단추 (급여전용 극비권한 보유자만) */}
                {downloadTriggers.payroll && hasPermission("payroll") && (
                  <button
                    onClick={() => handleDownloadPayrolls(downloadTriggers.payroll!.month)}
                    disabled={isExporting !== null}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 text-[10px] font-bold text-white bg-violet-600 hover:bg-violet-700 disabled:bg-neutral-400 rounded-lg shadow-sm transition-all"
                  >
                    {isExporting === "payroll" ? "생성중..." : `📥 ${downloadTriggers.payroll.month}월 급여대장 받기`}
                  </button>
                )}

                {/* 근태기록 다운로드 단추 (인사 권한 보유 시) */}
                {downloadTriggers.attendance && hasPermission("hr") && (
                  <button
                    onClick={() => handleDownloadAttendance(downloadTriggers.attendance!.month)}
                    disabled={isExporting !== null}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 text-[10px] font-bold text-white bg-cyan-600 hover:bg-cyan-700 disabled:bg-neutral-400 rounded-lg shadow-sm transition-all"
                  >
                    {isExporting === "attendance" ? "생성중..." : `📥 ${downloadTriggers.attendance.month}월 근태기록 받기`}
                  </button>
                )}

                {/* 휴가신청 다운로드 단추 (인사 권한 보유 시) */}
                {downloadTriggers.leave && hasPermission("hr") && (
                  <button
                    onClick={handleDownloadLeaves}
                    disabled={isExporting !== null}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 text-[10px] font-bold text-white bg-amber-600 hover:bg-amber-700 disabled:bg-neutral-400 rounded-lg shadow-sm transition-all"
                  >
                    {isExporting === "leave" ? "생성중..." : "📥 휴가신청내역 받기"}
                  </button>
                )}

                {/* 영업/주문서 다운로드 단추 (영업 권한 보유 시) */}
                {downloadTriggers.sales && hasPermission("sales") && (
                  <button
                    onClick={handleDownloadSalesOrders}
                    disabled={isExporting !== null}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 text-[10px] font-bold text-white bg-rose-600 hover:bg-rose-700 disabled:bg-neutral-400 rounded-lg shadow-sm transition-all"
                  >
                    {isExporting === "sales" ? "생성중..." : "📥 수발주현황 받기"}
                  </button>
                )}

                {/* 생산지시 다운로드 단추 (생산 권한 보유 시) */}
                {downloadTriggers.production && hasPermission("production") && (
                  <button
                    onClick={handleDownloadProductionOrders}
                    disabled={isExporting !== null}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 text-[10px] font-bold text-white bg-teal-600 hover:bg-teal-700 disabled:bg-neutral-400 rounded-lg shadow-sm transition-all"
                  >
                    {isExporting === "production" ? "생성중..." : "📥 생산지시 받기"}
                  </button>
                )}

                {/* BOM 목록 다운로드 단추 (생산 권한 보유 시) */}
                {downloadTriggers.bom && hasPermission("production") && (
                  <button
                    onClick={handleDownloadBOM}
                    disabled={isExporting !== null}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 text-[10px] font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:bg-neutral-400 rounded-lg shadow-sm transition-all"
                  >
                    {isExporting === "bom" ? "생성중..." : "📥 BOM 목록 받기"}
                  </button>
                )}

                {/* 거래처 목록 다운로드 단추 (거래처 권한 보유 시) */}
                {downloadTriggers.client && hasPermission("client") && (
                  <button
                    onClick={handleDownloadClients}
                    disabled={isExporting !== null}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 text-[10px] font-bold text-white bg-gray-700 hover:bg-gray-800 disabled:bg-neutral-400 rounded-lg shadow-sm transition-all"
                  >
                    {isExporting === "client" ? "생성중..." : "📥 거래처 목록 받기"}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* 추천 메뉴 / 바로가기 */}
          <div className="space-y-2 w-full">
            <span className="text-[11px] font-bold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider block text-center sm:text-left">
              {searchQuery.trim() ? "검색 결과" : "추천 빠른 가기"}
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 w-full">
              {matchedShortcuts.slice(0, 6).map((shortcut) => {
                const isLocked = shortcut.moduleId !== "core" && !(appUser?.activeModules?.[shortcut.moduleId]?.status === "ACTIVE")
                return (
                  <button key={shortcut.name} onClick={() => handleShortcutClick(shortcut)}
                    className="bg-white/80 dark:bg-neutral-900/60 hover:bg-white dark:hover:bg-neutral-900 border border-neutral-200/60 dark:border-neutral-800 p-3 rounded-xl text-left transition-all hover:scale-[1.02] flex items-center justify-between gap-2 shadow-sm">
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200 truncate block">{shortcut.name}</span>
                      <span className="text-[10px] text-neutral-400 dark:text-neutral-500 truncate block mt-0.5">{shortcut.desc}</span>
                    </div>
                    {isLocked
                      ? <Lock className="w-3.5 h-3.5 text-orange-500 shrink-0 bg-orange-100 dark:bg-orange-950/50 p-0.5 rounded" />
                      : <ArrowDown className="w-3 h-3 text-blue-500 -rotate-90 shrink-0" />}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
