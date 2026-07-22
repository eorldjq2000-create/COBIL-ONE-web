import { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { auth } from '@/lib/firebase';
import { AccountModel } from '@/lib/defaultAccounts';
import { toast } from 'sonner';
import { useOcrProcessor } from '@/hooks/useOcrProcessor';

interface ClientModel {
  id: string;
  client_name: string;
}

interface ProjectModel {
  id: string;
  project_name: string;
}

export function useJournalEntryForm(onSuccess: () => void) {
  const { appUser } = useAuth();
  
  const [isInitializing, setIsInitializing] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  
  const [accounts, setAccounts] = useState<AccountModel[]>([]);
  const [clients, setClients] = useState<ClientModel[]>([]);
  const [projects, setProjects] = useState<ProjectModel[]>([]);

  // 폼 상태 (단식부기)
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [type, setType] = useState<'IN' | 'OUT'>('OUT');
  const [amount, setAmount] = useState<number | ''>('');
  const [paymentMethod, setPaymentMethod] = useState('101'); // 101: 현금, 102: 보통예금
  const [accountCode, setAccountCode] = useState('');
  const [clientId, setClientId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [description, setDescription] = useState('');

  // OCR 상태
  const [isOcrFilled, setIsOcrFilled] = useState(false);
  const { processImage, isProcessing, ocrProgress } = useOcrProcessor();
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (appUser?.company_code) {
      loadInitialData();
    }
  }, [appUser]);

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

  const handleOcrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const extractedText = await processImage(file, {
        onProgress: (p) => console.log(`OCR Progress: ${p}%`)
      });

      console.log('Extracted OCR Text:', extractedText);
      parseOcrText(extractedText);
      setIsOcrFilled(true);
      toast.success('영수증 스캔 완료! 인식된 항목을 노란색으로 표시했습니다. 반드시 금액을 확인해주세요.');

    } catch (err) {
      toast.error('OCR 처리에 실패했습니다. 수동으로 입력해주세요.');
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const parseOcrText = (text: string) => {
    const amountMatch = text.match(/(?:합계|결제금액|받을금액|총결제금액|합계금액)[\s:]*([0-9,]+)/);
    if (amountMatch && amountMatch[1]) {
      const parsedAmount = parseInt(amountMatch[1].replace(/,/g, ''), 10);
      if (!isNaN(parsedAmount)) setAmount(parsedAmount);
    }

    const dateMatch = text.match(/20\d{2}[-\/.]\d{1,2}[-\/.]\d{1,2}/);
    if (dateMatch) {
      const parsedDate = dateMatch[0].replace(/[\/.]/g, '-');
      const parts = parsedDate.split('-');
      if (parts.length === 3) {
        setDate(`${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`);
      }
    }

    const storeMatch = text.match(/(?:상호|가맹점명|상호명)[\s:]*([가-힣a-zA-Z0-9\s]+)/);
    if (storeMatch && storeMatch[1]) {
      setDescription(storeMatch[1].trim());
    } else {
      const lines = text.split('\n').filter(l => l.trim().length > 0);
      if (lines.length > 0) {
        setDescription(lines[0].substring(0, 20)); 
      }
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
      const res = await fetch('/api/finance/journal-entries', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (!res.ok) throw new Error('Failed to save journal entry');
      
      toast.success('전표가 성공적으로 저장되었습니다.');
      setIsOcrFilled(false);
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
      isOcrFilled,
      isProcessing,
      ocrProgress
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
      setIsOcrFilled,
      handleOcrUpload,
      handleSubmit
    },
    refs: {
      fileInputRef
    }
  };
}
