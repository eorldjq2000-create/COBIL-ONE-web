import { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { auth } from '@/lib/firebase';
import { AccountModel } from '@/lib/defaultAccounts';
import { toast } from 'sonner';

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

  // OCR 기능은 useJournalEntries에서 중앙 처리됨 (여기서는 수동 입력만 지원)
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
                  handleSubmit
    },
    refs: {
      fileInputRef
    }
  };
}
