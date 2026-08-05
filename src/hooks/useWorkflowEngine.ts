import { useState, useEffect, useCallback } from 'react';
import { collection, query, where, onSnapshot, doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';

export interface ApprovalStep {
  stepOrder: number;
  approverRank: 'TIM_JANG' | 'BU_JANG' | 'ISA' | 'DAE_PYO';
  approverUid?: string;
  approverName?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  comment?: string;
  actedAt?: any;
}

export interface WorkflowDoc {
  id?: string;
  company_code: string;
  doc_title: string;
  requester_uid: string;
  requester_name: string;
  total_amount: number;
  current_step_order: number;
  total_steps: number;
  approval_line: ApprovalStep[];
  status: 'IN_PROGRESS' | 'COMPLETED' | 'REJECTED';
  created_at?: any;
}

// 1. 금액 및 직급 기반 다단계 전결 승인 라인 자동 생성 파이프라인
export function buildApprovalLineByAmount(amount: number): ApprovalStep[] {
  const line: ApprovalStep[] = [
    { stepOrder: 1, approverRank: 'TIM_JANG', status: 'PENDING' }
  ];

  if (amount >= 5000000) { // 500만 원 이상 ➡️ 부장 결재 추가
    line.push({ stepOrder: 2, approverRank: 'BU_JANG', status: 'PENDING' });
  }
  if (amount >= 30000000) { // 3,000만 원 이상 ➡️ 이사 결재 추가
    line.push({ stepOrder: 3, approverRank: 'ISA', status: 'PENDING' });
  }
  if (amount >= 100000000) { // 1억 원 이상 ➡️ 대표이사 전결 필수
    line.push({ stepOrder: 4, approverRank: 'DAE_PYO', status: 'PENDING' });
  }

  return line;
}

export function useWorkflowEngine() {
  const { appUser } = useAuth();
  const { t } = useLanguage();
  const [docs, setDocs] = useState<WorkflowDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 2. 실시간 구독 및 useEffect 이탈 시 unsubscribe Cleanup 메모리 누수 방어
  useEffect(() => {
    if (!appUser?.company_code) {
      setLoading(false);
      return;
    }

    const companyCode = appUser.company_code;
    const q = query(
      collection(db, 'Companies', companyCode, 'Workflow_Docs')
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: WorkflowDoc[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as any),
        }));
        list.sort((a, b) => (b.created_at?.toMillis?.() || 0) - (a.created_at?.toMillis?.() || 0));
        setDocs(list);
        setLoading(false);
      },
      (error) => {
        console.error('[useWorkflowEngine] Subscription error:', error);
        setLoading(false);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [appUser?.company_code]);

  // 3. 다단계 승인/반려 트랜잭션 처리
  const processApprovalStep = async (docId: string, action: 'APPROVE' | 'REJECT', comment?: string) => {
    if (!appUser?.company_code || !appUser?.uid) return;
    setIsSubmitting(true);

    try {
      const companyCode = appUser.company_code;
      const targetDoc = docs.find((d) => d.id === docId);
      if (!targetDoc) throw new Error(t('결재 문서를 찾을 수 없습니다.'));

      const currentOrder = targetDoc.current_step_order;
      const updatedLine = targetDoc.approval_line.map((step) => {
        if (step.stepOrder === currentOrder) {
          return {
            ...step,
            approverUid: appUser.uid,
            approverName: (appUser as any).name || appUser.email || '결재자',
            status: action === 'APPROVE' ? ('APPROVED' as const) : ('REJECTED' as const),
            comment: comment || (action === 'APPROVE' ? t('승인합니다.') : t('반려합니다.')),
            actedAt: new Date(),
          };
        }
        return step;
      });

      let nextOrder = currentOrder;
      let nextStatus = targetDoc.status;

      if (action === 'REJECT') {
        nextStatus = 'REJECTED';
      } else {
        if (currentOrder >= targetDoc.total_steps) {
          nextStatus = 'COMPLETED';
        } else {
          nextOrder = currentOrder + 1;
        }
      }

      const docRef = doc(db, 'Companies', companyCode, 'Workflow_Docs', docId);
      await updateDoc(docRef, {
        current_step_order: nextOrder,
        approval_line: updatedLine,
        status: nextStatus,
        updated_at: serverTimestamp(),
      });

      toast.success(action === 'APPROVE' ? t('성공적으로 승인 처리되었습니다.') : t('결재가 반려되었습니다.'));
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || t('결재 처리 중 오류 발생'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return {
    docs,
    loading,
    isSubmitting,
    processApprovalStep,
    buildApprovalLineByAmount,
  };
}
