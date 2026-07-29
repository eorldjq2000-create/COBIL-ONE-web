import { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { auth } from '@/lib/firebase';
import { AccountModel } from '@/lib/defaultAccounts';
import { toast } from 'sonner';
import { useOfflineSyncQueue } from './useOfflineSyncQueue';
import { v4 as uuidv4 } from 'uuid';

interface ClientModel {
  id: string;
  client_name: string;
}

interface ProjectModel {
  id: string;
  project_name: string;
}

export function useJournalEntryForm(onSuccess: () => void, ocrFile?: File | null, initialData?: any) {
  const { appUser } = useAuth();
  const { enqueueAction } = useOfflineSyncQueue();
  
  const [isInitializing, setIsInitializing] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  
  const [accounts, setAccounts] = useState<AccountModel[]>([]);
  const [clients, setClients] = useState<ClientModel[]>([]);
  const [projects, setProjects] = useState<ProjectModel[]>([]);

  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [type, setType] = useState<'IN' | 'OUT'>('OUT');
  const [amount, setAmount] = useState<number | ''>('');
  const [paymentMethod, setPaymentMethod] = useState('101'); 
  const [accountCode, setAccountCode] = useState('');
  const [clientId, setClientId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [description, setDescription] = useState('');
  
  // [Phase 13.0] 영수증 원본 보관 여부 토글 (기본값 true: 옵션 B)
  const [isReceiptStored, setIsReceiptStored] = useState(true);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (appUser?.company_code) {
      loadInitialData();
    }
  }, [appUser]);

  useEffect(() => {
    if (initialData && !isInitializing) {
      if (initialData.issue_date) {
        setDate(initialData.issue_date.split(' ')[0]);
      }
      if (initialData.total_amount) {
        setAmount(Number(initialData.total_amount));
      }
      
      if (initialData.summary_report) {
        setDescription(initialData.summary_report);
      } else if (initialData.company_name) {
        setDescription(initialData.company_name);
      }

      if (initialData.transaction_type === 'IN') {
        setType('IN');
      } else {
        setType('OUT');
      }

      if (initialData.payment_method === 'CASH') {
        setPaymentMethod('101');
      } else if (initialData.payment_method === 'BANK') {
        setPaymentMethod('102');
      } else if (initialData.payment_method === 'CARD') {
        setPaymentMethod('204'); // 미지급금 (신용카드)
      }

      if (initialData.account_code) {
        setAccountCode(initialData.account_code);
      } else if (initialData.recommended_account_category) {
        const bestAccount = selectBestAccountCategory(initialData.recommended_account_category, accounts);
        if (bestAccount) {
          setAccountCode(bestAccount.code);
        }
      }
    }
  }, [initialData, isInitializing, accounts]);

  const selectBestAccountCategory = (recommendedName: string, categoryList: AccountModel[]) => {
    if (!recommendedName || !categoryList.length) return getFallbackCategory(categoryList);

    const cleanTarget = recommendedName.trim().toLowerCase();

    // 1단계: 완전 일치 (Exact Match)
    const exactMatch = categoryList.find(c => c.name.trim().toLowerCase() === cleanTarget);
    if (exactMatch) return exactMatch;

    // 2단계: 부분 포함 일치 (Partial Match - 양측 소문자 및 공백 제거 비교)
    const partialMatch = categoryList.find(c => {
      const cleanName = c.name.trim().toLowerCase();
      return cleanName.includes(cleanTarget) || cleanTarget.includes(cleanName);
    });
    if (partialMatch) return partialMatch;

    // 3단계: Fallback 안전장치 ('잡비', '기타', '미분류' 검색)
    return getFallbackCategory(categoryList);
  };

  const getFallbackCategory = (categoryList: AccountModel[]) => {
    const fallback = categoryList.find(c => 
      c.name.includes('잡비') || c.name.includes('기타') || c.name.includes('미분류')
    );
    return fallback || categoryList[0] || null;
  };

  const loadInitialData = async () => {
    if (!appUser?.company_code) return;
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/finance/initial-data', {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      if (!res.ok) throw new Error('Failed to load initial data');
      
      const data = await res.json();
      setAccounts(data.accounts || []);
      setClients(data.clients || []);
      setProjects(data.projects || []);

    } catch (error) {
      console.error(error);
      toast.error('기초 데이터를 불러오는 중 오류가 발생했습니다.');
    } finally {
      setIsInitializing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || amount <= 0) {
      toast.error('금액을 입력해주세요.');
      return;
    }
    if (!accountCode) {
      toast.error('분류(계정과목)를 선택해주세요.');
      return;
    }

    setIsLoading(true);
    try {
      const selectedAccount = accounts.find(a => a.code === accountCode);
      const paymentAccount = accounts.find(a => a.code === paymentMethod);

      let lines = [];
      const numericAmount = Number(amount);
      
      if (type === 'OUT') {
        lines.push({ account_code: accountCode, account_name: selectedAccount?.name, debit: numericAmount, credit: 0, memo: description });
        lines.push({ account_code: paymentMethod, account_name: paymentAccount?.name, debit: 0, credit: numericAmount, memo: description });
      } else {
        lines.push({ account_code: paymentMethod, account_name: paymentAccount?.name, debit: numericAmount, credit: 0, memo: description });
        lines.push({ account_code: accountCode, account_name: selectedAccount?.name, debit: 0, credit: numericAmount, memo: description });
      }

      const clientName = clients.find(c => c.id === clientId)?.client_name || '';
      const projectName = projects.find(p => p.id === projectId)?.project_name || '';

      const payload = {
        date,
        description,
        type: 'MANUAL',
        status: 'POSTED',
        lines,
        total_amount: numericAmount,
        client_id: clientId || null,
        client_name: clientName,
        project_id: projectId || null,
        project_name: projectName
      };

      const token = await auth.currentUser?.getIdToken();
      
      // 오프라인 상태일 때는 이미지를 버리고 Option A(텍스트 전표) 큐로 강제 전환
      const finalIsReceiptStored = navigator.onLine ? isReceiptStored : false;
      
      if (ocrFile && finalIsReceiptStored) {
        // [옵션 B] OCR 텍스트 + 영수증 원본 이미지 저장 (100코인 과금 API 호출)
        const formData = new FormData();
        formData.append('file', ocrFile);
        formData.append('companyCode', appUser?.company_code || '');
        formData.append('journalData', JSON.stringify(payload));

        const res = await fetch('/api/finance/journal/ocr-submit', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Idempotency-Key': uuidv4()
          },
          body: formData
        });

        if (!res.ok) {
          const errData = await res.json().catch(()=>({}));
          throw new Error(errData.error || 'Failed to save journal entry with image');
        }
      } else {
        // [옵션 A] 일반 전표 로직 (이미지 버림, 0코인)
        if (!navigator.onLine) {
           // 오프라인 큐 워커에 위임
           await enqueueAction({
             type: 'CREATE',
             collectionName: 'JournalEntries',
             data: payload
           });
        } else {
          const res = await fetch('/api/finance/journal-entries', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`,
              'Idempotency-Key': uuidv4()
            },
            body: JSON.stringify(payload)
          });

          if (!res.ok) {
            const errData = await res.json().catch(()=>({}));
            throw new Error(errData.error || 'Failed to save journal entry');
          }
        }
      }
      
      toast.success('전표가 성공적으로 저장되었습니다.');
      onSuccess();
    } catch (error) {
      console.error(error);
      toast.error('전표 저장에 실패했습니다.');
    } finally {
      setIsLoading(false);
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
      handleSubmit
    },
    refs: {
      fileInputRef
    }
  };
}
