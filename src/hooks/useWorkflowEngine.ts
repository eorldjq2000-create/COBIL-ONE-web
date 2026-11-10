import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { v2List, v2Mutate } from '@/lib/v2/client';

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
  company_code?: string;
  company_id?: string;
  doc_title: string;
  requester_uid?: string;
  requester_id?: string;
  requester_name: string;
  total_amount: number;
  current_step_order: number;
  total_steps: number;
  approval_line: ApprovalStep[];
  status: 'IN_PROGRESS' | 'COMPLETED' | 'APPROVED' | 'REJECTED' | 'DRAFT' | 'WITHDRAWN';
  created_at?: any;
  row_version?: number;
  definition_id?: string;
  document_type?: string;
  document_id?: string;
}

// 1. 금액 및 직급 기반 다단계 전결 승인 라인 자동 생성 파이프라인
export function buildApprovalLineByAmount(amount: number): ApprovalStep[] {
  const line: ApprovalStep[] = [{ stepOrder: 1, approverRank: 'TIM_JANG', status: 'PENDING' }];
  if (amount >= 5000000) line.push({ stepOrder: 2, approverRank: 'BU_JANG', status: 'PENDING' });
  if (amount >= 30000000) line.push({ stepOrder: 3, approverRank: 'ISA', status: 'PENDING' });
  if (amount >= 100000000) line.push({ stepOrder: 4, approverRank: 'DAE_PYO', status: 'PENDING' });
  return line;
}

function mapInstanceToWorkflowDoc(row: any, companyCode: string): WorkflowDoc {
  const amount = Number(
    row.total_amount ?? row.amount_krw ?? row.condition_snapshot?.amount_krw ?? row.condition_snapshot?.amount ?? 0
  );
  const line = Array.isArray(row.approval_line) && row.approval_line.length > 0
    ? row.approval_line
    : buildApprovalLineByAmount(amount);
  const status = (row.status === 'APPROVED' ? 'COMPLETED' : (row.status ?? 'IN_PROGRESS')) as WorkflowDoc['status'];

  return {
    id: row.id,
    company_code: row.company_code ?? companyCode,
    company_id: row.company_id,
    doc_title: row.doc_title ?? `${row.document_type || '결재'} #${(row.document_id || row.id || '').slice(0, 8)}`,
    requester_uid: row.requester_id ?? row.requester_uid ?? '',
    requester_id: row.requester_id,
    requester_name: row.requester_name ?? (row.requester_id ? `사용자(${row.requester_id.slice(0, 6)})` : '기안자'),
    total_amount: amount,
    current_step_order: Number(row.current_step_order ?? 1),
    total_steps: Number(row.total_steps ?? line.length ?? 1),
    approval_line: line,
    status,
    created_at: row.created_at,
    row_version: typeof row.row_version === 'number' ? row.row_version : 1,
    definition_id: row.definition_id,
    document_type: row.document_type,
    document_id: row.document_id,
  };
}

export function useWorkflowEngine() {
  const { appUser } = useAuth();
  const { t } = useLanguage();
  const [docs, setDocs] = useState<WorkflowDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const idemRef = useRef<{ sig: string; key: string } | null>(null);

  // 2. v2 r/approval-instances 조회 및 15초 주기적 폴링
  const fetchInstances = useCallback(async () => {
    const companyId = appUser?.company_id ?? appUser?.company_code;
    if (!companyId) {
      setLoading(false);
      return;
    }

    try {
      const response = await v2List<any>('approval-instances', { limit: 50, offset: 0 }, { companyId });
      const rows = response?.rows ?? [];
      const mapped = rows.map((r: any) => mapInstanceToWorkflowDoc(r, appUser?.company_code || ''));
      setDocs(mapped);
    } catch (err: any) {
      console.error('[useWorkflowEngine] Fetch error:', err);
    } finally {
      setLoading(false);
    }
  }, [appUser?.company_id, appUser?.company_code]);

  useEffect(() => {
    let mounted = true;
    fetchInstances();
    const interval = setInterval(() => {
      if (mounted) fetchInstances();
    }, 15000);

    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, [fetchInstances]);

  // 3. 다단계 승인/반려 트랜잭션 처리 (v2 /api/v2/engines/approval/act 경유)
  const processApprovalStep = async (
    docId: string,
    action: 'APPROVE' | 'REJECT',
    comment?: string,
    expectedStepIndex?: number
  ) => {
    const companyId = appUser?.company_id ?? appUser?.company_code;
    if (!companyId) return;
    setIsSubmitting(true);

    try {
      const targetDoc = docs.find((d) => d.id === docId);
      const expectedVersion = typeof expectedStepIndex === 'number'
        ? expectedStepIndex
        : targetDoc?.row_version;

      const path = '/api/v2/engines/approval/act';
      const bodyStr = JSON.stringify({
        instance_id: docId,
        action,
        ...(comment?.trim() ? { comment: comment.trim() } : {}),
        ...(typeof expectedVersion === 'number' ? { expected_version: expectedVersion } : {}),
      });
      const sig = JSON.stringify(['POST', path, bodyStr]);
      if (!idemRef.current || idemRef.current.sig !== sig) {
        idemRef.current = { sig, key: crypto.randomUUID() };
      }

      const res = await v2Mutate<{ id: string; status: string; row_version: number }>(
        path,
        {
          method: 'POST',
          companyId,
          headers: { 'Idempotency-Key': idemRef.current.key },
          body: bodyStr,
        }
      );
      idemRef.current = null;

      setDocs((prev) =>
        prev.map((d) =>
          d.id === docId
            ? {
                ...d,
                status: (res.status === 'APPROVED' ? 'COMPLETED' : res.status) as WorkflowDoc['status'],
                row_version: res.row_version ?? d.row_version,
              }
            : d
        )
      );

      toast.success(action === 'APPROVE' ? t('성공적으로 승인 처리되었습니다.') : t('결재가 반려되었습니다.'));
      return res;
    } catch (err: any) {
      console.error('[useWorkflowEngine] Approval action error:', err);
      toast.error(err?.message || t('결재 처리 중 오류 발생'));
      throw err;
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
    refresh: fetchInstances,
  };
}
