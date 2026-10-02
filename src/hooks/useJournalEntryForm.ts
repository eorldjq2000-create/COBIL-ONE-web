import { useState, useEffect, useRef } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { useApiClient } from '@/lib/apiClient'
import { AccountModel } from '@/lib/defaultAccounts'
import { toast } from 'sonner'
import { toKstDateString } from '@/lib/kst'
import { useOfflineSyncQueueContext } from '@/contexts/OfflineSyncQueueContext'
import { ClientModel, ProjectModel } from './journal-form/types'
import { selectBestAccountCategory } from './journal-form/accountCategoryMatcher'
import { executeJournalSubmit } from './journal-form/submitJournalEntry'
import { resolvePaymentAccount } from './journal-form/paymentAccount'

export function useJournalEntryForm(onSuccess: () => void, ocrFile?: File | null, initialData?: any) {
  const { appUser } = useAuth()
  const apiFetch = useApiClient()
  const { enqueueAction } = useOfflineSyncQueueContext()
  
  const [isInitializing, setIsInitializing] = useState(true)
  const [isLoading, setIsLoading] = useState(false)
  
  const [accounts, setAccounts] = useState<AccountModel[]>([])
  const [clients, setClients] = useState<ClientModel[]>([])
  const [projects, setProjects] = useState<ProjectModel[]>([])

  const [date, setDate] = useState(toKstDateString())
  const [type, setType] = useState<'IN' | 'OUT'>('OUT')
  const [amount, setAmount] = useState<number | ''>('')
  const [paymentMethod, setPaymentMethod] = useState('101') 
  const [accountCode, setAccountCode] = useState('')
  const [clientId, setClientId] = useState('')
  const [projectId, setProjectId] = useState('')
  const [description, setDescription] = useState('')
  
  // [Phase 13.0] 영수증 원본 보관 여부 토글 (기본값 true: 옵션 B)
  const [isReceiptStored, setIsReceiptStored] = useState(true)

  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (appUser?.company_code) {
      loadInitialData()
    }
  }, [appUser])

  useEffect(() => {
    if (initialData && !isInitializing) {
      if (initialData.issue_date) setDate(initialData.issue_date.split(' ')[0]);
      if (initialData.total_amount) setAmount(Number(initialData.total_amount));
      setDescription(initialData.summary_report || initialData.company_name || '');
      setType(initialData.transaction_type === 'IN' ? 'IN' : 'OUT');
      if (['CASH', 'BANK', 'CARD'].includes(initialData.payment_method)) {
        setPaymentMethod(resolvePaymentAccount(initialData.payment_method, accounts));
      }
      if (initialData.account_code) {
        setAccountCode(initialData.account_code);
      } else if (initialData.recommended_account_category) {
        const best = selectBestAccountCategory(initialData.recommended_account_category, accounts);
        if (best) setAccountCode(best.code);
      }
    }
  }, [initialData, isInitializing, accounts]);

  const loadInitialData = async () => {
    if (!appUser?.company_code) return
    try {
      const res = await apiFetch('/api/finance/initial-data')
      if (!res.ok) throw new Error('Failed to load initial data')
      
      const data = await res.json()
      setAccounts(data.accounts || [])
      setClients(data.clients || [])
      setProjects(data.projects || [])
    } catch (error) {
      console.error(error)
      toast.error('기초 데이터를 불러오는 중 오류가 발생했습니다.')
    } finally {
      setIsInitializing(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!amount || amount <= 0) {
      toast.error('금액을 입력해주세요.')
      return
    }
    if (!accountCode) {
      toast.error('분류(계정과목)를 선택해주세요.')
      return
    }

    setIsLoading(true)
    try {
      await executeJournalSubmit({
        amount, accountCode, accounts, paymentMethod, type, description,
        clientId, clients, projectId, projects, date, isReceiptStored,
        ocrFile, company_code: appUser?.company_code ?? undefined,
        apiFetch, enqueueAction,
      });
      toast.success('전표가 성공적으로 저장되었습니다.');
      onSuccess();
    } catch (error: any) {
      console.error(error)
      toast.error(error.message || '전표 저장에 실패했습니다.')
    } finally {
      setIsLoading(false)
    }
  }

  const applyTemplate = (tmpl: {
    name?: string;
    description?: string;
    lines: Array<{ account_code: string; account_name?: string; side: 'debit' | 'credit'; memo?: string }>;
  }) => {
    if (!tmpl.lines || tmpl.lines.length === 0) return;
    const debitLine = tmpl.lines.find((l) => l.side === 'debit');
    const creditLine = tmpl.lines.find((l) => l.side === 'credit');

    if (debitLine?.account_code.startsWith('10')) {
      setType('IN');
      setPaymentMethod(debitLine.account_code);
      if (creditLine) setAccountCode(creditLine.account_code);
      setDescription(creditLine?.memo || debitLine.memo || tmpl.description || '');
    } else if (creditLine?.account_code.startsWith('10')) {
      setType('OUT');
      setPaymentMethod(creditLine.account_code);
      if (debitLine) setAccountCode(debitLine.account_code);
      setDescription(debitLine?.memo || creditLine.memo || tmpl.description || '');
    } else {
      if (debitLine) setAccountCode(debitLine.account_code);
      if (creditLine) setPaymentMethod(creditLine.account_code);
      setType('OUT');
      setDescription(debitLine?.memo || creditLine?.memo || tmpl.description || '');
    }
    setAmount('');
  };

  const getCurrentTemplateLines = () => {
    const sel = accounts.find((a) => a.code === accountCode);
    const pay = accounts.find((a) => a.code === paymentMethod);
    if (type === 'OUT') {
      return [
        { account_code: accountCode, account_name: sel?.name || '', side: 'debit' as const, memo: description },
        { account_code: paymentMethod, account_name: pay?.name || '', side: 'credit' as const, memo: description },
      ];
    } else {
      return [
        { account_code: paymentMethod, account_name: pay?.name || '', side: 'debit' as const, memo: description },
        { account_code: accountCode, account_name: sel?.name || '', side: 'credit' as const, memo: description },
      ];
    }
  };

  return {
    state: {
      isInitializing,
      isLoading,
      accounts,
      clients,
      projects,
      date,
      type,
      amount,
      paymentMethod,
      accountCode,
      clientId,
      projectId,
      description,
      isReceiptStored,
    },
    actions: {
      setDate,
      setType,
      setAmount,
      setPaymentMethod,
      setAccountCode,
      setClientId,
      setProjectId,
      setDescription,
      setIsReceiptStored,
      applyTemplate,
      getCurrentTemplateLines,
      handleSubmit,
    },
    refs: {
      fileInputRef,
    },
  };
}
