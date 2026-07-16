"use client";

import { useState, useEffect, useCallback } from "react";
import { collection, getDocs, addDoc, updateDoc, doc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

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
  const [allDocs, setAllDocs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState<ApprovalCategory>("pending");
  const [showFormModal, setShowFormModal] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState<any | null>(null);
  const [comment, setComment] = useState("");

  const loadAll = useCallback(async () => {
    if (!appUser?.company_code) return;
    setLoading(true);
    const cc = appUser.company_code;
    try {
      const [snap, leaveSnap] = await Promise.all([
        getDocs(collection(db, "Companies", cc, "Approvals")),
        getDocs(collection(db, "Companies", cc, "LeaveRequests"))
      ]);

      const approvals = snap.docs.map(d => ({
        id: d.id,
        _originalCollection: "Approvals",
        ...d.data()
      })) as any[];

      const leaves = leaveSnap.docs.map(d => {
        const data = d.data();
        return {
          id: d.id,
          _originalCollection: "LeaveRequests",
          doc_type: "휴가신청서",
          title: `${data.employee_name} 휴가 신청 (${data.type})`,
          requester_uid: data.uid,
          requester_name: data.employee_name,
          approver_name: "대표", // 기본 결재선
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
      setAllDocs(combined);
    } catch (e) {
      console.error(e);
      toast.error("결재 데이터 로드에 실패했습니다.");
    } finally {
      setLoading(false);
    }
  }, [appUser?.company_code]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // 결재 서류 작성 제출
  const handleCreateDocument = async (formData: any) => {
    if (!appUser?.company_code) return;
    const cc = appUser.company_code;

    try {
      if (formData.doc_type === "휴가신청서") {
        await addDoc(collection(db, "Companies", cc, "LeaveRequests"), {
          employee_name: appUser.user_name || "기안자",
          uid: appUser.uid,
          type: formData.leave_type,
          start_date: formData.start_date,
          end_date: formData.end_date,
          reason: formData.reason || "",
          status: "PENDING",
          comments: [],
          created_at: serverTimestamp()
        });
      } else {
        await addDoc(collection(db, "Companies", cc, "Approvals"), {
          doc_type: formData.doc_type,
          title: formData.title,
          content: formData.content,
          amount: formData.amount ? Number(formData.amount) : null,
          approver_name: formData.approver_name || "대표",
          requester_uid: appUser.uid,
          requester_name: appUser.user_name || "기안자",
          status: "PENDING",
          comments: [],
          created_at: serverTimestamp()
        });
      }
      toast.success("결재 요청 기안이 제출되었습니다.");
      loadAll();
    } catch (err) {
      console.error(err);
      toast.error("기안 제출 실패");
    }
  };

  // 결재 처리 (승인 / 반려)
  const handleProcessDocument = async (id: string, action: "APPROVED" | "REJECTED") => {
    if (!appUser?.company_code) return;
    const cc = appUser.company_code;
    const target = allDocs.find(d => d.id === id);
    if (!target) return;

    const newComment = {
      author: appUser.user_name || "결재자",
      text: comment || (action === "APPROVED" ? "승인합니다." : "반려합니다."),
      action,
      time: new Date().toISOString()
    };
    const collectionName = target._originalCollection || "Approvals";

    try {
      await updateDoc(doc(db, "Companies", cc, collectionName, id), {
        status: action,
        comments: [...(target.comments || []), newComment],
        updated_at: serverTimestamp()
      });
      toast.success(action === "APPROVED" ? "✅ 승인 완료" : "❌ 반려 완료");
      setSelectedDoc(null);
      setComment("");
      loadAll();
    } catch (err) {
      console.error(err);
      toast.error("처리에 실패했습니다.");
    }
  };

  // --- 카테고리별 필터링 연산 ---
  const myUid = appUser?.uid || "";

  // 1. 내 결재 - 승인 대기 (내가 결재자이고 PENDING인 상태)
  const pendingDocs = allDocs.filter(d => d.status === "PENDING" && d.requester_uid !== myUid);
  // 2. 내 결재 - 확인할 문서 (전체 중 기안자가 아니고 나에게 할당된 것 등)
  const toCheckDocs = allDocs.filter(d => d.requester_uid !== myUid && d.status === "PENDING");
  // 3. 내 결재 - 내가 처리한 문서 (기안자가 아니고 상태가 APPROVED 또는 REJECTED)
  const processedDocs = allDocs.filter(d => d.requester_uid !== myUid && d.status !== "PENDING");

  // 4. 내 문서 - 내가 기안
  const myDrafts = allDocs.filter(d => d.requester_uid === myUid);
  // 5. 내 문서 - 진행 중
  const myProgress = myDrafts.filter(d => d.status === "PENDING");
  // 6. 내 문서 - 완료
  const myCompleted = myDrafts.filter(d => d.status === "APPROVED");
  // 7. 내 문서 - 반려
  const myRejected = myDrafts.filter(d => d.status === "REJECTED");
  // 8. 내 문서 - 임시 저장 (파이어베이스 연결 구현 생략, 목업으로 유지)
  const myTemp: any[] = [];

  // 9. 문서함 - 전체 문서 (마스터는 다 보고 사원은 본인 관련만)
  const isMaster = appUser?.role === "master" || appUser?.role === "admin";
  const allDocsVisible = isMaster 
    ? allDocs 
    : allDocs.filter(d => d.requester_uid === myUid || d.approver_name === appUser?.user_name);
  
  // 10. 문서함 - 참조 문서 (임시로 전체 중 일부 연동)
  const refDocs = allDocsVisible.filter(d => d.requester_uid !== myUid && d.status === "APPROVED");

  // 선택된 카테고리에 맞는 리스트 리턴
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

  // 카테고리별 개수 뱃지 데이터
  const counts = {
    pending: pendingDocs.length,
    processed: processedDocs.length,
    my_progress: myProgress.length,
    all_docs: allDocsVisible.length
  };

  return {
    loading,
    activeCategory,
    setActiveCategory,
    showFormModal,
    setShowFormModal,
    selectedDoc,
    setSelectedDoc,
    comment,
    setComment,
    filteredDocs: getFilteredList(),
    counts,
    handleCreateDocument,
    handleProcessDocument,
    loadAll
  };
}
