import { RankWeight, type AppUser } from "@/contexts/AuthContext";
import { hasPermission } from "@/utils/permissions";
import { canActOnCurrentStep, isUserStepProcessed, stepUids } from "@/lib/approval/lineHelpers";
import type { ApprovalCategory, ApprovalDocItem } from "./types";

export function filterSecuredDocs(combined: ApprovalDocItem[], appUser: AppUser | null): ApprovalDocItem[] {
  if (!appUser) return [];
  const isMasterOrAdmin = appUser?.role === "master" || appUser?.role === "admin";
  const isManager = hasPermission(appUser, "canViewHR");

  const me = appUser.member_id || "";
  const isMe = (v: unknown) => me !== "" && v === me;
  return combined.filter((doc) => {
    if (isMasterOrAdmin || isManager) return true;

    const isDrafter =
      isMe(doc.drafter_uid) ||
      isMe(doc.requester_uid) ||
      doc.requester_name === appUser.user_name;

    const isApprover =
      doc.approver_name === appUser.user_name ||
      isMe(doc.approver_uid) ||
      (Array.isArray(doc.approval_line) &&
        doc.approval_line.some((a) => {
          if (!a || typeof a !== "object") return false;
          const aObj = a as unknown as Record<string, unknown>;
          if (
            aObj.approver_name === appUser.user_name ||
            isMe(aObj.approver_uid) ||
            aObj.name === appUser.user_name ||
            isMe(aObj.uid)
          ) {
            return true;
          }
          return stepUids(a).some(isMe);
        }));

    return isDrafter || isApprover;
  });
}

export function computeApprovalCategories(allDocs: ApprovalDocItem[], appUser: AppUser | null) {
  const myUid = appUser?.member_id || "";
  const rank = appUser?.rank || undefined;
  const role = appUser?.role || undefined;

  // 1. 내 결재 - 승인 대기
  const pendingDocs = allDocs.filter((d) => {
    if (d.status !== "PENDING" || d.requester_uid === myUid) return false;
    if (!d.approval_line || d.approval_line.length === 0) {
      return (
        d.approver_name === appUser?.user_name ||
        canActOnCurrentStep(d, myUid, rank, role)
      );
    }
    return canActOnCurrentStep(d, myUid, rank, role);
  });

  // 2. 내 결재 - 확인할 문서
  const toCheckDocs = allDocs.filter((d) => {
    if (d.status !== "PENDING" || d.requester_uid === myUid) return false;
    if (!d.approval_line || d.approval_line.length === 0) return false;
    const isMyFutureTurn = d.approval_line.some(
      (s, idx: number) => idx > (d.current_step_index || 0) && stepUids(s).includes(myUid)
    );
    const notPendingNow = !pendingDocs.some((pd) => pd.id === d.id);
    return isMyFutureTurn && notPendingNow;
  });

  // 3. 내 결재 - 내가 처리한 문서
  const processedDocs = allDocs.filter((d) => {
    if (d.requester_uid === myUid) return false;
    if (!d.approval_line || d.approval_line.length === 0) {
      return d.status !== "PENDING" && d.approver_name === appUser?.user_name;
    }
    return d.approval_line.some((s) => isUserStepProcessed(s, myUid));
  });

  // 4. 내 문서 - 내가 기안
  const myDrafts = myUid ? allDocs.filter((d) => d.requester_uid === myUid) : [];
  // 5. 내 문서 - 진행 중
  const myProgress = myDrafts.filter((d) => d.status === "PENDING");
  // 6. 내 문서 - 완료
  const myCompleted = myDrafts.filter((d) => d.status === "APPROVED");
  // 7. 내 문서 - 반려 / 회수
  const myRejected = myDrafts.filter((d) => d.status === "REJECTED" || d.status === "WITHDRAWN");
  // 내 문서 - 회수됨
  const myWithdrawn = myDrafts.filter((d) => d.status === "WITHDRAWN");
  // 8. 내 문서 - 임시 저장
  const myTemp: ApprovalDocItem[] = [];

  // 9. 문서함 - 전체 문서
  const isMaster =
    appUser?.role === "master" ||
    appUser?.role === "admin" ||
    (RankWeight[appUser?.rank || "사원"] || 0) >= 50;
  const allDocsVisible = isMaster
    ? allDocs
    : allDocs.filter(
        (d) => d.requester_uid === myUid || d.approval_line?.some((s) => stepUids(s).includes(myUid))
      );

  // 10. 문서함 - 참조 문서
  const refDocs = allDocsVisible.filter((d) => d.requester_uid !== myUid && d.status === "APPROVED");

  const getFilteredList = (category: ApprovalCategory | string): ApprovalDocItem[] => {
    switch (category) {
      case "pending": return pendingDocs;
      case "to_check": return toCheckDocs;
      case "processed": return processedDocs;
      case "my_drafts": return myDrafts;
      case "my_progress": return myProgress;
      case "my_completed": return myCompleted;
      case "my_rejected": return myRejected;
      case "my_withdrawn": return myWithdrawn;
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
    all_docs: allDocsVisible.length,
  };

  return { getFilteredList, counts };
}

/**
 * 결재 문서 검색 필터 (순수 함수)
 * - 제목, 기안자 이름, 문서 종류 대상
 * - 대소문자 및 공백 무시
 */
export function filterBySearch(docs: ApprovalDocItem[], q: string): ApprovalDocItem[] {
  if (!docs || !Array.isArray(docs)) return [];
  if (!q || !q.trim()) return docs;
  const normalize = (val: unknown) => String(val || "").toLowerCase().replace(/\s+/g, "");
  const needle = normalize(q);
  if (!needle) return docs;
  return docs.filter((doc) => {
    const title = normalize(doc.title);
    const drafter = normalize(doc.requester_name || doc.drafter_name || doc.employee_name);
    const docType = normalize(doc.doc_type || doc.type);
    return title.includes(needle) || drafter.includes(needle) || docType.includes(needle);
  });
}
