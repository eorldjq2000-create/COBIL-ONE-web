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

export function useJournalEntryForm(onSuccess: () => void, ocrFile?: File | null, initialData?: any) {
  const { appUser } = useAuth();
  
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
        setPaymentMethod('204'); // 誘몄?湲됯툑 (?좎슜移대뱶)
      }

      if (initialData.account_code) { setAccountCode(initialData.account_code); } else if (initialData.recommended_account_category) {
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

    // 1?④퀎: ?꾩쟾 ?쇱튂 (Exact Match)
    const exactMatch = categoryList.find(c => c.name.trim().toLowerCase() === cleanTarget);
    if (exactMatch) return exactMatch;

    // 2?④퀎: 遺遺??ы븿 ?쇱튂 (Partial Match - ?묒륫 ?뚮Ц??諛?怨듬갚 ?쒓굅 鍮꾧탳)
    const partialMatch = categoryList.find(c => {
      const cleanName = c.name.trim().toLowerCase();
      return cleanName.includes(cleanTarget) || cleanTarget.includes(cleanName);
    });
    if (partialMatch) return partialMatch;

    // 3?④퀎: Fallback ?덉쟾?μ튂 ('?〓퉬', '湲고?', '誘몃텇瑜? 寃??
    return getFallbackCategory(categoryList);
  };

  const getFallbackCategory = (categoryList: AccountModel[]) => {
    const fallback = categoryList.find(c => 
      c.name.includes('?〓퉬') || c.name.includes('湲고?') || c.name.includes('誘몃텇瑜?)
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
      toast.error('湲곗큹 ?곗씠?곕? 遺덈윭?ㅻ뒗 以??ㅻ쪟媛 諛쒖깮?덉뒿?덈떎.');
    } finally {
      setIsInitializing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || amount <= 0) {
      toast.error('湲덉븸???낅젰?댁＜?몄슂.');
      return;
    }
    if (!accountCode) {
      toast.error('遺꾨쪟(怨꾩젙怨쇰ぉ)瑜??좏깮?댁＜?몄슂.');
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
      
      if (ocrFile) {
        // OCR 理쒖쥌 ?쒕툕諛?濡쒖쭅 (?대?吏 + ?곗씠??
        const formData = new FormData();
        formData.append('file', ocrFile);
        formData.append('companyCode', appUser?.company_code || '');
        formData.append('journalData', JSON.stringify(payload));

        const res = await fetch('/api/finance/journal/ocr-submit', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${token}`
          },
          body: formData
        });

        if (!res.ok) throw new Error('Failed to save journal entry with image');
      } else {
        // ?쇰컲 ?꾪몴 濡쒖쭅
        const res = await fetch('/api/finance/journal-entries', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify(payload)
        });

        if (!res.ok) throw new Error('Failed to save journal entry');
      }
      
      toast.success('?꾪몴媛 ?깃났?곸쑝濡???λ릺?덉뒿?덈떎.');
      onSuccess();
    } catch (error) {
      console.error(error);
      toast.error('?꾪몴 ??μ뿉 ?ㅽ뙣?덉뒿?덈떎.');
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


