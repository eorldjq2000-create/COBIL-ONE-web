"use client";

import { useState, useEffect, useCallback } from "react";
import { collection, query, where, getDocs, addDoc, updateDoc, doc, serverTimestamp, Timestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth, RankWeight } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { ApprovalStep } from "./usePurchaseOrders";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";
import { useSearchParams } from "next/navigation";
import { useLocalizedRouter } from "@/hooks/useLocalizedRouter";
import { DEMO_APPROVAL_DOCS } from "@/lib/demoData";


export type ApprovalCategory = 
  | "pending"          // 승인 대기
  | "to_check"         // 확인할 문서
  | "processed"        // 내가 처리한 문서
  | "my_drafts"        // 내가 기안
  | "my_progress"      // 진행 중
  | "my_completed"     // 완료
  | "my_rejected"      // 반려
  | "my_temp"          // 임시 저장
  | "all_docs"         // 전체 문서
  | "ref_docs"         // 참조 문서
  | "form_manage";     // 결재 양식 관리

export function useApprovalDashboard() {
  const { appUser } = useAuth();
  const { isDemoMode } = useFeatureFlags();
  const [allDocs, setAllDocs] = useState<any[]>([]);

  const [loading, setLoading] = useState(true);
  const searchParams = useSearchParams();
  const router = useLocalizedRouter();

  const [activeCategory, setActiveCategory] = useState<ApprovalCategory>(
    (searchParams?.get("tab") as ApprovalCategory) || "pending"
  );
  
  const currentMonthStr = new Date(new Date().getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 7);
  const targetMonth = searchParams?.get("month") || currentMonthStr;

  const handleTargetMonthChange = useCallback((month: string) => {
    router.push(`/approval?tab=${activeCategory}&month=${month}`);
  }, [router, activeCategory]);
  const [showFormModal, setShowFormModal] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState<any | null>(null);
  const [comment, setComment] = useState("");

  const handleCategoryChange = useCallback((cat: ApprovalCategory) => {
    setActiveCategory(cat);
    router.push(`/approval?tab=${cat}&month=${targetMonth}`);
  }, [router, targetMonth]);

  const loadAll = useCallback(async () => {
    if (!appUser?.company_code) return;
    setLoading(true);
    const cc = appUser.company_code;
    try {
      // 1. PENDING (진행 중) 문서 쿼리 - 언제 기안되었든 항상 실시간 노출
      const pendingApprovalQuery = query(collection(db, "Companies", cc, "Approvals"), where("status", "==", "PENDING"));
      const pendingLeaveQuery = query(collection(db, "Companies", cc, "LeaveRequests"), where("status", "==", "PENDING"));

      // 2. 과거/특정 월 문서 쿼리 - 선택한 targetMonth 에 속하는 모든 문서 (진행/완료/반려 등)
      // Month 필터링을 위한 시간 범위 계산 (UTC 기준이지만 KST 00:00:00 ~ 23:59:59 범위와 비슷하게 커버하기 위해 넉넉히 설정)
      const startOfMonth = new Date(`${targetMonth}-01T00:00:00+09:00`);
      const endOfMonth = new Date(startOfMonth.getFullYear(), startOfMonth.getMonth() + 1, 0, 23, 59, 59, 999);
      
      const monthApprovalQuery = query(
        collection(db, "Companies", cc, "Approvals"),
        where("created_at", ">=", Timestamp.fromDate(startOfMonth)),
        where("created_at", "<=", Timestamp.fromDate(endOfMonth))
      );
      const monthLeaveQuery = query(
        collection(db, "Companies", cc, "LeaveRequests"),
        where("created_at", ">=", Timestamp.fromDate(startOfMonth)),
        where("created_at", "<=", Timestamp.fromDate(endOfMonth))
      );

      // 하이브리드 읽기 (Hybrid Read): 4개의 쿼리를 병렬로 실행하여 가져옴
      const [pendAppSnap, pendLeaveSnap, monthAppSnap, monthLeaveSnap] = await Promise.all([
        getDocs(pendingApprovalQuery),
        getDocs(pendingLeaveQuery),
        getDocs(monthApprovalQuery),
        getDocs(monthLeaveQuery)
      ]);

      // Deduplication (중복 제거)
      const uniqueApprovals = new Map();
      [...pendAppSnap.docs, ...monthAppSnap.docs].forEach(d => {
        uniqueApprovals.set(d.id, d);
      });

      const uniqueLeaves = new Map();
      [...pendLeaveSnap.docs, ...monthLeaveSnap.docs].forEach(d => {
        uniqueLeaves.set(d.id, d);
      });

      const approvals = Array.from(uniqueApprovals.values()).map(d => ({
        id: d.id,
        _originalCollection: "Approvals",
        ...d.data()
      })) as any[];

      const leaves = Array.from(uniqueLeaves.values()).map(d => {
        const data = d.data();
        return {
          id: d.id,
          _originalCollection: "LeaveRequests",
          doc_type: "휴가신청서",
          title: `${data.employee_name} 휴가 신청 (${data.type})`,
          requester_uid: data.uid,
          requester_name: data.employee_name,
          approver_name: data.approver_name || "대표", // Fallback
          approval_line: data.approval_line || [],
          current_step_index: data.current_step_index || 0,
          pending_since: data.pending_since,
          branch: data.branch,
          amount: null,
          content: `기간: ${data.start_date} ~ ${data.end_date}\n사유: ${data.reason}`,
          status: data.status,
          created_at: data.created_at,
          comments: data.comments || [],
          leave_type: data.type,
          start_date: data.start_date,
          end_date: data.end_date,
          reason: data.reason
        };
      });

      const combined = [...approvals, ...leaves];
      combined.sort((a, b) => (b.created_at?.toMillis?.() || 0) - (a.created_at?.toMillis?.() || 0));

      const isMasterOrAdmin = appUser?.role === "master" || appUser?.role === "admin";
      const isManager = appUser?.custom_permissions?.canViewHR === true || (appUser?.permission_level || 10) >= 80;

      // 타 부서 민감 결재 문서 원천 격리 보안 필터링 (Security Access Isolation)
      const securedDocs = combined.filter((doc: any) => {
        if (isMasterOrAdmin || isManager) return true;
        
        const isDrafter = doc.drafter_uid === appUser.uid || doc.requester_uid === appUser.uid || doc.requester_name === appUser.user_name;
        const isApprover = doc.approver_name === appUser.user_name || doc.approver_uid === appUser.uid || (Array.isArray(doc.approval_line) && doc.approval_line.some((a: any) => a.approver_name === appUser.user_name || a.approver_uid === appUser.uid));

        return isDrafter || isApprover;
      });

      setAllDocs(securedDocs);
    } catch (e) {
      console.error(e);
      toast.error("결재 데이터 로드에 실패했습니다.");
    } finally {
      setLoading(false);
    }
  }, [appUser?.company_code, appUser?.uid, appUser?.role, appUser?.user_name, appUser?.custom_permissions, targetMonth]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // 결재 서류 작성 제출 (서버 API 경유)
  const handleCreateDocument = async (formData: any, approvalLine: ApprovalStep[]) => {
    if (!appUser?.company_code) return;

    try {
      const baseData = {
        requester_uid: appUser.uid,
        requester_name: appUser.user_name || "기안자",
        branch: appUser.branch || "",
        status: "PENDING",
        approval_line: approvalLine,
        current_step_index: 0,
        pending_since: new Date().toISOString(),
        comments: []
      };

      let payload: any = null;

      if (formData.is_enterprise_auto) {
        const { buildApprovalLineByAmount } = await import('@/hooks/useWorkflowEngine');
        const amountNum = formData.amount ? Number(formData.amount) : 0;
        const autoLine = buildApprovalLineByAmount(amountNum);
        
        payload = {
          is_enterprise_auto: true,
          company_code: appUser.company_code,
          doc_title: formData.title || '엔터프라이즈 자동전결 기안',
          requester_uid: appUser.uid,
          requester_name: appUser.user_name || (appUser as any)?.name || '기안자',
          total_amount: amountNum,
          current_step_order: 1,
          total_steps: autoLine.length,
          approval_line: autoLine,
          status: "IN_PROGRESS"
        };
      } else if (formData.doc_type === "휴가신청서") {
        payload = {
          ...baseData,
          doc_type: "휴가신청서",
          employee_name: appUser.user_name || "기안자",
          uid: appUser.uid,
          type: formData.leave_type,
          start_date: formData.start_date,
          end_date: formData.end_date,
          reason: formData.reason || ""
        };
      } else {
        payload = {
          ...baseData,
          doc_type: formData.doc_type,
          title: formData.title,
          content: formData.content,
          amount: formData.amount ? Number(formData.amount) : null
        };
      }

      const res = await fetch("/api/approval/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE",
          payload
        })
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "기안 제출 실패");

      toast.success(formData.is_enterprise_auto ? "엔터프라이즈 자동전결 기안이 성공적으로 제출되었습니다. (/approval/enterprise 확정)" : "결재 요청 기안이 제출되었습니다.");
      loadAll();
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "기안 제출 실패");
    }
  };

  // 결재 예약 (서버 API 경유)
  const handleReserveDocument = async (id: string) => {
    if (!appUser?.company_code) return;
    const target = allDocs.find(d => d.id === id);
    if (!target) return;

    try {
      const res = await fetch("/api/approval/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "RESERVE",
          collectionName: target._originalCollection || "Approvals",
          approvalId: id
        })
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "결재 예약 실패");

      toast.success("결재 예약이 완료되었습니다. 내 차례가 오면 자동 승인됩니다.");
      loadAll();
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "결재 예약 실패");
    }
  };

  // 결재 처리 (승인 / 반려 / 직권, 서버 API 경유)
  const handleProcessDocument = async (id: string, action: "APPROVED" | "REJECTED") => {
    if (!appUser?.company_code) return;
    const target = allDocs.find(d => d.id === id);
    if (!target) return;

    const collectionName = target._originalCollection || "Approvals";
    const line = [...(target.approval_line || [])];
    let currentIndex = target.current_step_index || 0;

    const currentStep = line[currentIndex] || {};
    const isMyTurn = currentStep.uid === appUser.uid;
    const isBranchManager = (appUser.rank === '지점장' || RankWeight[appUser.rank || '사원'] >= 50) && appUser.branch === target.branch;
    const isHQAdmin = RankWeight[appUser.rank || '사원'] >= 50 || appUser.role === 'master';

    let isProxy = false;
    let actualApproverStr = appUser.user_name || "결재자";

    if (line.length > 0 && !isMyTurn) {
      if (!isBranchManager && !isHQAdmin) {
        const hoursPending = target.pending_since ? (Date.now() - new Date(target.pending_since).getTime()) / 3600000 : 0;
        if (hoursPending < 24) {
          toast.error("결재 권한이 없습니다 (24시간 타임아웃 미달).");
          return;
        }
      }
      isProxy = true;
      actualApproverStr = `${appUser.user_name} ${appUser.rank || ''} (직권/대리 결재)`;
    }

    try {
      const res = await fetch("/api/approval/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "PROCESS",
          collectionName,
          approvalId: id,
          approvalAction: action,
          comment,
          isProxy,
          actualApproverStr
        })
      });

      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "처리에 실패했습니다.");

      toast.success(action === "APPROVED" ? "✅ 승인 완료" : "❌ 반려 완료");
      setSelectedDoc(null);
      setComment("");
      loadAll();
    } catch (e: any) {
      console.error(e);
      toast.error(e.message || "처리에 실패했습니다.");
    }
  };

  // --- 카테고리별 필터링 연산 ---
  const myUid = appUser?.uid || "";

  // 1. 내 결재 - 승인 대기 (내 차례이거나, 지연되어 대리결재 가능하거나)
  const pendingDocs = allDocs.filter(d => {
    if (d.status !== "PENDING" || d.requester_uid === myUid) return false;
    
    // 단순 결재 문서
    if (!d.approval_line || d.approval_line.length === 0) {
      return d.approver_name === appUser?.user_name;
    }
    // 다중 결재 문서
    const currentStep = d.approval_line[d.current_step_index];
    if (!currentStep) return false;
    
    const isMyTurn = currentStep.uid === myUid;
    const isBranchManager = (appUser?.rank === '지점장' || RankWeight[appUser?.rank || '사원'] >= 50) && appUser?.branch === d.branch;
    const isHQAdmin = RankWeight[appUser?.rank || '사원'] >= 50 || appUser?.role === 'master';
    const hoursPending = d.pending_since ? (Date.now() - new Date(d.pending_since).getTime()) / 3600000 : 0;
    const canProxy = !isMyTurn && (hoursPending >= 24);

    return isMyTurn || isBranchManager || isHQAdmin || canProxy;
  });

  // 2. 내 결재 - 확인할 문서 (내가 결재선에 포함되어 있으나 아직 차례가 아닌 경우)
  const toCheckDocs = allDocs.filter(d => {
    if (d.status !== "PENDING" || d.requester_uid === myUid) return false;
    if (!d.approval_line || d.approval_line.length === 0) return false;
    const isMyFutureTurn = d.approval_line.some((s: any, idx: number) => idx > d.current_step_index && s.uid === myUid);
    const notPendingNow = !pendingDocs.some(pd => pd.id === d.id);
    return isMyFutureTurn && notPendingNow;
  });

  // 3. 내 결재 - 내가 처리한 문서 (결재선에서 내가 승인/스킵한 기록이 있는 경우)
  const processedDocs = allDocs.filter(d => {
    if (d.requester_uid === myUid) return false;
    if (!d.approval_line || d.approval_line.length === 0) {
      return d.status !== "PENDING" && d.approver_name === appUser?.user_name;
    }
    return d.approval_line.some((s: any) => s.uid === myUid && s.status !== 'PENDING');
  });

  // 4. 내 문서 - 내가 기안
  const myDrafts = allDocs.filter(d => d.requester_uid === myUid);
  // 5. 내 문서 - 진행 중
  const myProgress = myDrafts.filter(d => d.status === "PENDING");
  // 6. 내 문서 - 완료
  const myCompleted = myDrafts.filter(d => d.status === "APPROVED");
  // 7. 내 문서 - 반려
  const myRejected = myDrafts.filter(d => d.status === "REJECTED");
  // 8. 내 문서 - 임시 저장
  const myTemp: any[] = [];

  // 9. 문서함 - 전체 문서 (마스터/임원은 다 보고, 사원은 본인 관련만)
  const isMaster = appUser?.role === "master" || appUser?.role === "admin" || RankWeight[appUser?.rank || '사원'] >= 50;
  const allDocsVisible = isMaster 
    ? allDocs 
    : allDocs.filter(d => d.requester_uid === myUid || d.approval_line?.some((s: any) => s.uid === myUid));
  
  // 10. 문서함 - 참조 문서
  const refDocs = allDocsVisible.filter(d => d.requester_uid !== myUid && d.status === "APPROVED");

  const getFilteredList = () => {
    switch (activeCategory) {
      case "pending": return pendingDocs;
      case "to_check": return toCheckDocs;
      case "processed": return processedDocs;
      case "my_drafts": return myDrafts;
      case "my_progress": return myProgress;
      case "my_completed": return myCompleted;
      case "my_rejected": return myRejected;
      case "my_temp": return myTemp;
      case "all_docs": return allDocsVisible;
      case "ref_docs": return refDocs;
      default: return [];
    }
  };

  const counts = {
    pending: pendingDocs.length,
    processed: processedDocs.length,
    my_progress: myProgress.length,
    all_docs: allDocsVisible.length
  };

  return {
    loading,
    activeCategory,
    setActiveCategory: handleCategoryChange,
    targetMonth,
    setTargetMonth: handleTargetMonthChange,
    showFormModal,
    setShowFormModal,
    selectedDoc,
    setSelectedDoc,
    comment,
    setComment,
    filteredDocs: isDemoMode
      ? [...DEMO_APPROVAL_DOCS, ...getFilteredList()]
      : getFilteredList(),
    counts,

    handleCreateDocument,
    handleProcessDocument,
    handleReserveDocument,
    loadAll
  };
}
