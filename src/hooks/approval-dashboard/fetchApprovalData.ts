import { collection, query, where, getDocs, Timestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import type { ApprovalDocItem } from "./types";

export async function fetchHybridApprovalDocs(company_code: string, targetMonth: string): Promise<ApprovalDocItem[]> {
  if (!db || !company_code) return [];

  // 1. PENDING (진행 중) 문서 쿼리 - 언제 기안되었든 항상 실시간 노출
  const pendingApprovalQuery = query(collection(db, "Companies", company_code, "Approvals"), where("status", "==", "PENDING"));
  const pendingLeaveQuery = query(collection(db, "Companies", company_code, "LeaveRequests"), where("status", "==", "PENDING"));

  // 2. 과거/특정 월 문서 쿼리 - 선택한 targetMonth 에 속하는 모든 문서 (진행/완료/반려 등)
  const startOfMonth = new Date(`${targetMonth}-01T00:00:00+09:00`);
  const endOfMonth = new Date(startOfMonth.getFullYear(), startOfMonth.getMonth() + 1, 0, 23, 59, 59, 999);
  
  const monthApprovalQuery = query(
    collection(db, "Companies", company_code, "Approvals"),
    where("created_at", ">=", Timestamp.fromDate(startOfMonth)),
    where("created_at", "<=", Timestamp.fromDate(endOfMonth))
  );
  const monthLeaveQuery = query(
    collection(db, "Companies", company_code, "LeaveRequests"),
    where("created_at", ">=", Timestamp.fromDate(startOfMonth)),
    where("created_at", "<=", Timestamp.fromDate(endOfMonth))
  );

  // 하이브리드 읽기: 4개 쿼리 병렬 실행
  const [pendAppSnap, pendLeaveSnap, monthAppSnap, monthLeaveSnap] = await Promise.all([
    getDocs(pendingApprovalQuery),
    getDocs(pendingLeaveQuery),
    getDocs(monthApprovalQuery),
    getDocs(monthLeaveQuery)
  ]);

  // 중복 제거
  const uniqueApprovals = new Map();
  [...pendAppSnap.docs, ...monthAppSnap.docs].forEach(d => {
    uniqueApprovals.set(d.id, d);
  });

  const uniqueLeaves = new Map();
  [...pendLeaveSnap.docs, ...monthLeaveSnap.docs].forEach(d => {
    uniqueLeaves.set(d.id, d);
  });

  const approvals: ApprovalDocItem[] = Array.from(uniqueApprovals.values()).map(d => ({
    id: d.id,
    _originalCollection: "Approvals",
    ...d.data()
  }));

  const leaves = Array.from(uniqueLeaves.values()).map(d => {
    const data = d.data();
    return {
      id: d.id,
      _originalCollection: "LeaveRequests",
      doc_type: "휴가신청서",
      title: `${data.employee_name} 휴가 신청 (${data.type})`,
      requester_uid: data.uid,
      requester_name: data.employee_name,
      approver_name: data.approver_name || "대표",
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
  return combined;
}
