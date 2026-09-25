import { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { ApprovalStep } from '@/hooks/usePurchaseOrders';
import { LEAVE_TYPES } from './constants';
import { approvalFormBridge } from './ExpenseAccountSelect';

interface UseApprovalFormSubmitProps {
  appUser: any;
  onSubmit: (data: any, approvalLine: ApprovalStep[]) => Promise<void>;
  onClose: () => void;
  availableStaff: any[];
  selectedApproverIds: string[];
  idempotencyKey: string;
}

export function buildGeneralApprovalPayload(params: {
  idempotencyKey?: string; docType: string; title: string; content: string;
  amount: string; accountCode: string; isEnterpriseAuto: boolean;
  fileAttachmentUrl?: string; appUser?: any;
}) {
  return {
    idempotency_key: params.idempotencyKey || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : 'temp-id'),
    doc_type: params.docType, title: params.title, content: params.content,
    amount: params.amount ? Number(params.amount) : null,
    account_code: params.docType === '지출결의서' ? (params.accountCode || null) : null,
    is_enterprise_auto: params.docType === '지출결의서' ? false : params.isEnterpriseAuto,
    attached_file_url: params.fileAttachmentUrl || null, leave_type: null,
    start_date: '', end_date: '', reason: '',
    requester_stamp_url: params.appUser?.stamp_url || null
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
  const [docType, setDocTypeState] = useState('기안서');
  const [accountCode, setAccountCodeState] = useState('');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [amount, setAmount] = useState('');
  const [leaveType, setLeaveType] = useState('ANNUAL_DAY');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [leaveHours, setLeaveHours] = useState('1'); 
  const [isEnterpriseAuto, setIsEnterpriseAuto] = useState(false);
  const [fileAttachmentUrl, setFileAttachmentUrl] = useState<string>('');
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

    const approvalLine: ApprovalStep[] = selectedApproverIds.map(uid => {
      const s = availableStaff.find(x => x.id === uid);
      return {
        uid: s.id,
        name: s.user_name || '이름 없음',
        rank: s.rank || '사원',
        status: "PENDING"
      };
    });

    if (approvalLine.length === 0) {
      if (availableStaff.length > 0) {
        toast.error("최소 1명 이상의 결재권자를 지정해주세요.");
        setProcessing(false);
        return;
      } else {
        toast.info("지정 가능한 동료가 없어 대표님 단독 승인으로 상신됩니다.");
      }
    }

    try {
      if (docType === '휴가신청서') {
        if (!startDate) {
          toast.error("휴가 시작일을 입력해주세요.");
          setProcessing(false);
          return;
        }
        const isAnnualHour = leaveType === 'ANNUAL_HOUR';
        const finalHours = isAnnualHour ? Number(leaveHours || 1) : (leaveType.startsWith('HALF') ? 4 : 8);
        const selectedLeaveLabel = LEAVE_TYPES.find(l => l.id === leaveType)?.label || '';
        
        await onSubmit({
          idempotency_key: idempotencyKey || crypto.randomUUID(),
          doc_type: '휴가신청서',
          leave_type: selectedLeaveLabel,
          start_date: startDate,
          end_date: isAnnualHour ? startDate : (endDate || startDate),
          reason: reason || '',
          leave_hours: finalHours,
          title: `${appUser?.user_name || '기안자'} 휴가 신청 (${selectedLeaveLabel})`,
          content: `유형: ${selectedLeaveLabel}\n기간: ${startDate} ~ ${isAnnualHour ? startDate : (endDate || startDate)}\n사용 시간: ${finalHours}시간\n사유: ${reason}`,
          amount: null,
          requester_stamp_url: appUser?.stamp_url || null
        }, approvalLine);
      } else {
        if (!title.trim()) {
          toast.error("제목을 기입해주세요.");
          setProcessing(false);
          return;
        }

        if (docType === '지출결의서') {
          const numAmount = Number(amount);
          if (!amount || isNaN(numAmount) || numAmount <= 0) {
            toast.error("지출결의서는 1원 이상의 금액 입력이 필수입니다.");
            setProcessing(false);
            return;
          }
        }

        const bridgeSpendDate = approvalFormBridge.getSpendDate();
        const bridgeDeptId = approvalFormBridge.getDepartmentId();
        let isCancelled = false;
        const payload = {
          ...buildGeneralApprovalPayload({
            idempotencyKey, docType, title, content, amount, accountCode, isEnterpriseAuto, fileAttachmentUrl, appUser
          }),
          ...(bridgeSpendDate ? { date: bridgeSpendDate } : (docType === '지출결의서' ? { date: new Date().toISOString().slice(0, 10) } : {})),
          ...(bridgeDeptId ? { department_id: bridgeDeptId } : {}),
          t,
          onCancelled: () => { isCancelled = true; },
        };

        await onSubmit(payload, approvalLine);
        if (isCancelled) return;
      }
      onClose();
      resetForm();
    } catch {
      toast.error("결재 기안 제출에 실패했습니다.");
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
