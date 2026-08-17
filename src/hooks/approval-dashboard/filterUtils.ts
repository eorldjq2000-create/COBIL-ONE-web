import { RankWeight, type AppUser } from "@/contexts/AuthContext";
import type { ApprovalCategory, ApprovalDocItem } from "./types";

export function filterSecuredDocs(combined: ApprovalDocItem[], appUser: AppUser | null): ApprovalDocItem[] {
  if (!appUser) return [];
  const isMasterOrAdmin = appUser?.role === "master" || appUser?.role === "admin";
  const isManager = appUser?.custom_permissions?.canViewHR === true || (appUser?.permission_level || 10) >= 80;

  return combined.filter((doc) => {
    if (isMasterOrAdmin || isManager) return true;
    
    const isDrafter = doc.drafter_uid === appUser.uid || doc.requester_uid === appUser.uid || doc.requester_name === appUser.user_name;
    const isApprover = doc.approver_name === appUser.user_name || doc.approver_uid === appUser.uid || (Array.isArray(doc.approval_line) && doc.approval_line.some((a) => a.approver_name === appUser.user_name || a.approver_uid === appUser.uid || a.name === appUser.user_name || a.uid === appUser.uid));

    return isDrafter || isApprover;
  });
}

export function computeApprovalCategories(allDocs: ApprovalDocItem[], appUser: AppUser | null) {
  const myUid = appUser?.uid || "";

  // 1. 내 결재 - 승인 대기
  const pendingDocs = allDocs.filter(d => {
    if (d.status !== "PENDING" || d.requester_uid === myUid) return false;
    
    if (!d.approval_line || d.approval_line.length === 0) {
      return d.approver_name === appUser?.user_name;
    }
    const currentStep = d.approval_line[d.current_step_index || 0];
    if (!currentStep) return false;
    
    const isMyTurn = currentStep.uid === myUid;
    const isBranchManager = (appUser?.rank === '지점장' || (RankWeight[appUser?.rank || '사원'] || 0) >= 50) && appUser?.branch === d.branch;
    const isHQAdmin = (RankWeight[appUser?.rank || '사원'] || 0) >= 50 || appUser?.role === 'master';
    const hoursPending = d.pending_since ? (Date.now() - new Date(d.pending_since).getTime()) / 3600000 : 0;
    const canProxy = !isMyTurn && (hoursPending >= 24);

    return isMyTurn || isBranchManager || isHQAdmin || canProxy;
  });

  // 2. 내 결재 - 확인할 문서
  const toCheckDocs = allDocs.filter(d => {
    if (d.status !== "PENDING" || d.requester_uid === myUid) return false;
    if (!d.approval_line || d.approval_line.length === 0) return false;
    const isMyFutureTurn = d.approval_line.some((s, idx: number) => idx > (d.current_step_index || 0) && s.uid === myUid);
    const notPendingNow = !pendingDocs.some(pd => pd.id === d.id);
    return isMyFutureTurn && notPendingNow;
  });

  // 3. 내 결재 - 내가 처리한 문서
  const processedDocs = allDocs.filter(d => {
    if (d.requester_uid === myUid) return false;
    if (!d.approval_line || d.approval_line.length === 0) {
      return d.status !== "PENDING" && d.approver_name === appUser?.user_name;
    }
    return d.approval_line.some((s) => s.uid === myUid && s.status !== 'PENDING');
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
  const myTemp: ApprovalDocItem[] = [];

  // 9. 문서함 - 전체 문서
  const isMaster = appUser?.role === "master" || appUser?.role === "admin" || (RankWeight[appUser?.rank || '사원'] || 0) >= 50;
  const allDocsVisible = isMaster 
    ? allDocs 
    : allDocs.filter(d => d.requester_uid === myUid || d.approval_line?.some((s) => s.uid === myUid));
  
  // 10. 문서함 - 참조 문서
  const refDocs = allDocsVisible.filter(d => d.requester_uid !== myUid && d.status === "APPROVED");

  const getFilteredList = (category: ApprovalCategory): ApprovalDocItem[] => {
    switch (category) {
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

  return { getFilteredList, counts };
}
