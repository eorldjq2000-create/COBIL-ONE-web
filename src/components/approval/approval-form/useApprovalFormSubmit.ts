import { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { ApprovalStep } from '@/hooks/usePurchaseOrders';
import { LEAVE_TYPES } from './constants';
import { approvalFormBridge } from './ExpenseAccountSelect';
import type { ApprovalFormStepItem } from './useApprovalFormData';

interface UseApprovalFormSubmitProps {
  appUser: Record<string, unknown> | null;
  onSubmit: (data: Record<string, unknown>, approvalLine: ApprovalStep[]) => Promise<void>;
  onClose: () => void;
  availableStaff: Record<string, unknown>[];
  selectedApproverIds: ApprovalFormStepItem[];
  idempotencyKey: string;
}

export function buildGeneralApprovalPayload(params: {
  idempotencyKey?: string; docType: string; title: string; content: string;
  amount: string; accountCode: string; isEnterpriseAuto: boolean;
  fileAttachmentUrl?: string; appUser?: Record<string, unknown> | null;
}) {
  return {
    idempotency_key: params.idempotencyKey || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : 'temp-id'),
    doc_type: params.docType, title: params.title, content: params.content,
    amount: params.amount ? Number(params.amount) : null,
    account_code: params.docType === '지출결의서' ? (params.accountCode || null) : null,
    is_enterprise_auto: params.docType === '지출결의서' ? false : params.isEnterpriseAuto,
    attached_file_url: params.fileAttachmentUrl || null, leave_type: null,
    start_date: '', end_date: '', reason: '',
    requester_stamp_url: (params.appUser?.stamp_url as string) || null
  };
}

export function useApprovalFormSubmit({
  appUser,
  onSubmit,
  onClose,
  availableStaff,
  selectedApproverIds,
  idempotencyKey
}: UseApprovalFormSubmitProps) {
  const { t } = useLanguage();
  const [docType, setDocTypeState] = useState<string>('기안서');
  const [accountCode, setAccountCodeState] = useState<string>('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [amount, setAmount] = useState('');
  const [fileAttachmentUrl, setFileAttachmentUrl] = useState('');
  const [leaveType, setLeaveType] = useState<string>('ANNUAL_DAY');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [leaveHours, setLeaveHours] = useState('1');
  const [isEnterpriseAuto, setIsEnterpriseAuto] = useState<boolean>(true);
  const [processing, setProcessing] = useState(false);

  const setDocType = (type: string) => {
    setDocTypeState(type);
    approvalFormBridge.setDocType(type);
  };

  const setAccountCode = (code: string) => {
    setAccountCodeState(code);
    approvalFormBridge.setAccountCode(code);
  };

  useEffect(() => {
    approvalFormBridge.setDocType(docType);
  }, []);

  const resetForm = () => {
    setDocType('기안서'); setAccountCode(''); setTitle(''); setContent('');
    setAmount(''); setFileAttachmentUrl(''); setLeaveType('ANNUAL_DAY');
    setStartDate(''); setEndDate(''); setReason(''); setLeaveHours('1');
    approvalFormBridge.setSpendDate(''); approvalFormBridge.setDepartmentId('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setProcessing(true);

    const approvalLine: Record<string, unknown>[] = selectedApproverIds.map((step) => {
      if (typeof step === 'object' && step !== null && 'uids' in step) {
        const approvers = step.uids.map((uid) => {
          const s = availableStaff.find((x) => x.id === uid);
          return {
            uid,
            name: String(s?.user_name || '이름 없음'),
            rank: String(s?.rank || '사원'),
            status: 'PENDING',
          };
        });
        return {
          mode: step.mode || 'ALL',
          approvers,
          status: 'PENDING',
        };
      }

      const uid = typeof step === 'string' ? step : '';
      const s = availableStaff.find((x) => x.id === uid);
      return {
        uid,
        name: String(s?.user_name || '이름 없음'),
        rank: String(s?.rank || '사원'),
        status: 'PENDING',
      };
    });

    if (approvalLine.length === 0) {
      if (availableStaff.length > 0) {
        toast.error(t("최소 1명 이상의 결재권자를 지정해주세요.") || "최소 1명 이상의 결재권자를 지정해주세요.");
        setProcessing(false);
        return;
      } else {
        toast.info(t("지정 가능한 동료가 없어 대표님 단독 승인으로 상신됩니다.") || "지정 가능한 동료가 없어 대표님 단독 승인으로 상신됩니다.");
      }
    }

    try {
      if (docType === '휴가신청서') {
        if (!startDate) {
          toast.error(t("휴가 시작일을 입력해주세요.") || "휴가 시작일을 입력해주세요.");
          setProcessing(false);
          return;
        }
        const isAnnualHour = leaveType === 'ANNUAL_HOUR';
        const finalHours = isAnnualHour ? Number(leaveHours || 1) : (leaveType.startsWith('HALF') ? 4 : 8);
        const selectedLeaveLabel = LEAVE_TYPES.find(l => l.id === leaveType)?.label || '';
        const defaultTitle = `${String(appUser?.user_name || '기안자')} 휴가 신청 (${selectedLeaveLabel})`;

        const leavePayload = {
          idempotency_key: idempotencyKey,
          doc_type: '휴가신청서',
          title: title || defaultTitle,
          content: `기간: ${startDate} ~ ${endDate || startDate}\n사유: ${reason}`,
          amount: null,
          account_code: null,
          is_enterprise_auto: false,
          attached_file_url: fileAttachmentUrl || null,
          leave_type: leaveType,
          start_date: startDate,
          end_date: endDate || startDate,
          reason,
          use_days: isAnnualHour ? finalHours / 8 : (leaveType.startsWith('HALF') ? 0.5 : 1),
          requester_stamp_url: (appUser?.stamp_url as string) || null
        };
        await onSubmit(leavePayload, approvalLine as unknown as ApprovalStep[]);
      } else {
        if (!title.trim()) {
          toast.error(t("제목을 입력해주세요.") || "제목을 입력해주세요.");
          setProcessing(false);
          return;
        }
        const generalPayload = buildGeneralApprovalPayload({
          idempotencyKey, docType, title, content, amount,
          accountCode, isEnterpriseAuto, fileAttachmentUrl, appUser
        });
        if (docType === '지출결의서') {
          const bridgeSpendDate = approvalFormBridge.getSpendDate();
          const bridgeDeptId = approvalFormBridge.getDepartmentId();
          if (bridgeSpendDate) (generalPayload as Record<string, unknown>).spend_date = bridgeSpendDate;
          if (bridgeDeptId) (generalPayload as Record<string, unknown>).department_id = bridgeDeptId;
        }
        await onSubmit(generalPayload, approvalLine as unknown as ApprovalStep[]);
      }
      resetForm();
      onClose();
    } catch (err: unknown) {
      console.error("Submission failed", err);
      toast.error((err as { message?: string })?.message || t("상신 처리에 실패했습니다."));
    } finally {
      setProcessing(false);
    }
  };

  return {
    docType, setDocType, accountCode, setAccountCode, title, setTitle,
    content, setContent, amount, setAmount, leaveType, setLeaveType,
    startDate, setStartDate, endDate, setEndDate, reason, setReason,
    leaveHours, setLeaveHours, isEnterpriseAuto, setIsEnterpriseAuto,
    fileAttachmentUrl, setFileAttachmentUrl, processing, handleSubmit
  };
}
