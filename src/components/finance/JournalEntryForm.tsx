"use client";
import React, { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { collection, addDoc, getDocs, writeBatch, serverTimestamp, doc } from 'firebase/firestore';
import { DEFAULT_ACCOUNTS, AccountModel } from '@/lib/defaultAccounts';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';

interface JournalEntryFormProps {
  onSuccess: () => void;
  onCancel: () => void;
}

interface ClientModel {
  id: string;
  client_name: string;
}

interface ProjectModel {
  id: string;
  project_name: string;
}

export default function JournalEntryForm({ onSuccess, onCancel }: JournalEntryFormProps) {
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

  useEffect(() => {
    if (appUser?.company_code) {
      loadInitialData();
    }
  }, [appUser]);

  const loadInitialData = async () => {
    if (!appUser?.company_code) return;
    const cc = appUser.company_code;
    try {
      // 1. 계정과목
      const snapshot = await getDocs(collection(db, 'Companies', cc, 'Accounts'));
      if (snapshot.empty) {
        toast.info('최초 접속 감지: 기본 계정과목을 세팅합니다.', { duration: 3000 });
        const batch = writeBatch(db);
        const newAccounts: AccountModel[] = [];
        DEFAULT_ACCOUNTS.forEach(acc => {
          const newDocRef = doc(collection(db, 'Companies', cc, 'Accounts'));
          const accData = { ...acc, created_at: serverTimestamp(), is_default: true };
          batch.set(newDocRef, accData);
          newAccounts.push({ ...acc, id: newDocRef.id });
        });
        await batch.commit();
        setAccounts(newAccounts);
      } else {
        const loadedAccounts = snapshot.docs.map(d => ({ id: d.id, ...d.data() })) as AccountModel[];
        const uniqueAccounts = Array.from(new Map(loadedAccounts.map(item => [item.code, item])).values());
        setAccounts(uniqueAccounts.sort((a, b) => a.code.localeCompare(b.code)));
      }

      // 2. 거래처 & 프로젝트
      const [clientsSnap, projectsSnap] = await Promise.all([
        getDocs(collection(db, 'Companies', cc, 'Clients')),
        getDocs(collection(db, 'Companies', cc, 'Projects'))
      ]);
      setClients(clientsSnap.docs.map(d => ({ id: d.id, ...d.data() })) as ClientModel[]);
      setProjects(projectsSnap.docs.map(d => ({ id: d.id, ...d.data() })) as ProjectModel[]);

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
      const cc = appUser?.company_code!;
      const selectedAccount = accounts.find(a => a.code === accountCode);
      const paymentAccount = accounts.find(a => a.code === paymentMethod);

      // 복식부기로 변환
      let lines = [];
      const numericAmount = Number(amount);
      
      if (type === 'OUT') { // 지출
        lines.push({ account_code: accountCode, account_name: selectedAccount?.name, debit: numericAmount, credit: 0, memo: description });
        lines.push({ account_code: paymentMethod, account_name: paymentAccount?.name, debit: 0, credit: numericAmount, memo: description });
      } else { // 수입
        lines.push({ account_code: paymentMethod, account_name: paymentAccount?.name, debit: numericAmount, credit: 0, memo: description });
        lines.push({ account_code: accountCode, account_name: selectedAccount?.name, debit: 0, credit: numericAmount, memo: description });
      }

      const clientName = clients.find(c => c.id === clientId)?.client_name || '';
      const projectName = projects.find(p => p.id === projectId)?.project_name || '';

      await addDoc(collection(db, 'Companies', cc, 'JournalEntries'), {
        date,
        description,
        type: 'MANUAL',
        status: 'POSTED',
        lines,
        total_amount: numericAmount,
        client_id: clientId || null,
        client_name: clientName,
        project_id: projectId || null,
        project_name: projectName,
        created_at: serverTimestamp(),
        created_by: appUser?.uid,
        creator_name: appUser?.name || (appUser as any)?.user_name || '관리자'
      });
      
      toast.success('전표가 성공적으로 저장되었습니다.');
      onSuccess();
    } catch (error) {
      console.error(error);
      toast.error('전표 저장에 실패했습니다.');
    } finally {
      setIsLoading(false);
    }
  };

  if (isInitializing) {
    return <div className="p-8 text-center text-gray-500">회계 기초 정보를 불러오는 중입니다...</div>;
  }

  return (
    <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-xl border border-gray-200 dark:border-neutral-800 p-6 max-w-4xl mx-auto">
      <div className="flex justify-between items-center mb-6 border-b border-gray-100 dark:border-neutral-800 pb-4">
        <h2 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
          간편 전표 입력
          <span className="text-xs font-normal px-2 py-1 bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 rounded-full">단식부기 지원</span>
        </h2>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          
          <div className="col-span-1">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">발생일자</label>
            <input 
              type="date" required value={date} onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-indigo-500 bg-transparent"
            />
          </div>

          <div className="col-span-1">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">거래유형</label>
            <div className="flex p-1 bg-gray-100 dark:bg-neutral-800 rounded-lg">
              <button
                type="button"
                onClick={() => setType('IN')}
                className={`flex-1 py-1 text-sm font-medium rounded-md transition-colors ${type === 'IN' ? 'bg-white dark:bg-neutral-700 text-blue-600 dark:text-blue-400 shadow-sm' : 'text-gray-500'}`}
              >입금(+)</button>
              <button
                type="button"
                onClick={() => setType('OUT')}
                className={`flex-1 py-1 text-sm font-medium rounded-md transition-colors ${type === 'OUT' ? 'bg-white dark:bg-neutral-700 text-red-600 dark:text-red-400 shadow-sm' : 'text-gray-500'}`}
              >출금(-)</button>
            </div>
          </div>

          <div className="col-span-2">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">결제수단 (계좌/카드 등)</label>
            <select
              value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-indigo-500 bg-transparent"
            >
              {accounts.filter(a => a.code.startsWith('10')).map(acc => (
                <option key={`pay_${acc.id}`} value={acc.code}>{acc.name}</option>
              ))}
            </select>
          </div>

          <div className="col-span-1 lg:col-span-2">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">분류 (계정과목)</label>
            <select
              required value={accountCode} onChange={(e) => setAccountCode(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-indigo-500 bg-transparent"
            >
              <option value="">분류 선택...</option>
              {accounts.filter(a => type === 'IN' ? (a.code.startsWith('4') || a.code.startsWith('2')) : (a.code.startsWith('5') || a.code.startsWith('8') || a.code.startsWith('2'))).map(acc => (
                <option key={acc.id} value={acc.code}>[{acc.code}] {acc.name}</option>
              ))}
              <option disabled>──────────</option>
              {accounts.map(acc => (
                <option key={`all_${acc.id}`} value={acc.code}>[{acc.code}] {acc.name}</option>
              ))}
            </select>
          </div>

          <div className="col-span-1 lg:col-span-2">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">금액 (원)</label>
            <input 
              type="number" required min="1" placeholder="0"
              value={amount} onChange={(e) => setAmount(Number(e.target.value))}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-indigo-500 bg-transparent font-bold text-right text-lg text-indigo-600 dark:text-indigo-400"
            />
          </div>

          <div className="col-span-1 lg:col-span-2">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">거래처 (Client)</label>
            <select
              value={clientId} onChange={(e) => setClientId(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-indigo-500 bg-transparent"
            >
              <option value="">거래처 없음</option>
              {clients.map(c => (
                <option key={c.id} value={c.id}>{c.client_name}</option>
              ))}
            </select>
          </div>

          <div className="col-span-1 lg:col-span-2">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">프로젝트 (Project)</label>
            <select
              value={projectId} onChange={(e) => setProjectId(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-indigo-500 bg-transparent"
            >
              <option value="">프로젝트 없음</option>
              {projects.map(p => (
                <option key={p.id} value={p.id}>{p.project_name}</option>
              ))}
            </select>
          </div>

          <div className="col-span-1 md:col-span-2 lg:col-span-4">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">적요 / 상세 내용</label>
            <input 
              type="text" required placeholder="무엇에 대한 입출금인가요?"
              value={description} onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-indigo-500 bg-transparent"
            />
          </div>
        </div>

        <div className="flex gap-3 justify-end pt-6 border-t border-gray-100 dark:border-neutral-800">
          <button type="button" onClick={onCancel} className="px-6 py-2 border border-gray-300 dark:border-neutral-700 text-gray-700 dark:text-gray-300 font-medium rounded-lg hover:bg-gray-50 dark:hover:bg-neutral-800">
            취소
          </button>
          <button type="submit" disabled={isLoading} className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-lg disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2">
            {isLoading ? '저장 중...' : '전표 발행하기'}
          </button>
        </div>
      </form>
    </div>
  );
}
