"use client";
import React, { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { collection, addDoc, getDocs, writeBatch, serverTimestamp, query, where, doc } from 'firebase/firestore';
import { DEFAULT_ACCOUNTS, AccountModel } from '@/lib/defaultAccounts';
import { Plus, Trash2, AlertCircle, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';

interface JournalEntryFormProps {
  onSuccess: () => void;
  onCancel: () => void;
}

interface LineItem {
  id: string;
  accountCode: string;
  accountName: string;
  debit: number; // 차변
  credit: number; // 대변
  memo: string;
}

export default function JournalEntryForm({ onSuccess, onCancel }: JournalEntryFormProps) {
  const { appUser } = useAuth();
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [description, setDescription] = useState('');
  const [lines, setLines] = useState<LineItem[]>([
    { id: '1', accountCode: '', accountName: '', debit: 0, credit: 0, memo: '' },
    { id: '2', accountCode: '', accountName: '', debit: 0, credit: 0, memo: '' }
  ]);
  const [accounts, setAccounts] = useState<AccountModel[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isInitializing, setIsInitializing] = useState(true);

  // 차변/대변 합계 계산
  const totalDebit = lines.reduce((sum, line) => sum + (line.debit || 0), 0);
  const totalCredit = lines.reduce((sum, line) => sum + (line.credit || 0), 0);
  const isBalanced = totalDebit === totalCredit && totalDebit > 0;

  useEffect(() => {
    if (appUser?.company_code) {
      fetchOrInitializeAccounts();
    }
  }, [appUser]);

  const fetchOrInitializeAccounts = async () => {
    if (!appUser?.company_code) return;
    const cc = appUser.company_code;
    try {
      const snapshot = await getDocs(collection(db, 'Companies', cc, 'Accounts'));
      
      if (snapshot.empty) {
        toast.info('최초 접속 감지: 기본 계정과목을 세팅합니다.', { duration: 3000 });
        
        const batch = writeBatch(db);
        const newAccounts: AccountModel[] = [];
        
        DEFAULT_ACCOUNTS.forEach(acc => {
          const newDocRef = doc(collection(db, 'Companies', cc, 'Accounts'));
          const accData = {
            ...acc,
            created_at: serverTimestamp(),
            is_default: true
          };
          batch.set(newDocRef, accData);
          newAccounts.push({ ...acc, id: newDocRef.id });
        });
        
        await batch.commit();
        setAccounts(newAccounts);
        
        toast.message('기본 세팅 완료', {
          description: '이것은 기본 계정과목 세팅값입니다. 회사 실정에 맞게 수정 및 추가하여 사용해주십시오.',
          duration: 6000,
          icon: <AlertCircle className="text-blue-500" />
        });
      } else {
        const loadedAccounts = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as AccountModel[];
        
        // 중복 계정 제거 (code 기준)
        const uniqueAccounts = Array.from(new Map(loadedAccounts.map(item => [item.code, item])).values());
        setAccounts(uniqueAccounts.sort((a, b) => a.code.localeCompare(b.code)));
      }
    } catch (error) {
      console.error("Failed to load accounts", error);
      toast.error('계정과목을 불러오는 중 오류가 발생했습니다.');
    } finally {
      setIsInitializing(false);
    }
  };

  const handleAddLine = () => {
    setLines([...lines, { id: Date.now().toString(), accountCode: '', accountName: '', debit: 0, credit: 0, memo: '' }]);
  };

  const handleRemoveLine = (id: string) => {
    if (lines.length <= 2) {
      toast.error('최소 2개(차변, 대변)의 라인이 필요합니다.');
      return;
    }
    setLines(lines.filter(l => l.id !== id));
  };

  const updateLine = (id: string, field: keyof LineItem, value: any) => {
    setLines(lines.map(line => {
      if (line.id !== id) return line;
      
      const newLine = { ...line, [field]: value };
      
      // 계정 코드 선택 시 계정명 자동 채우기
      if (field === 'accountCode') {
        const found = accounts.find(a => a.code === value);
        if (found) newLine.accountName = found.name;
      }
      
      // 차변 입력 시 대변 0으로 (반대도 동일)
      if (field === 'debit' && value > 0) newLine.credit = 0;
      if (field === 'credit' && value > 0) newLine.debit = 0;
      
      return newLine;
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isBalanced) {
      toast.error('차변과 대변의 합계가 일치해야 저장할 수 있습니다.');
      return;
    }
    
    // 유효성 검사
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].accountCode) {
        toast.error(`${i + 1}번째 라인의 계정과목을 선택해주세요.`);
        return;
      }
      if (lines[i].debit === 0 && lines[i].credit === 0) {
        toast.error(`${i + 1}번째 라인의 금액(차변 또는 대변)을 입력해주세요.`);
        return;
      }
    }

    setIsLoading(true);
    try {
      const cc = appUser?.company_code!;
      await addDoc(collection(db, 'Companies', cc, 'JournalEntries'), {
        date,
        description,
        type: 'MANUAL',
        status: 'POSTED',
        lines: lines.map(l => ({
          account_code: l.accountCode,
          account_name: l.accountName,
          debit: l.debit,
          credit: l.credit,
          memo: l.memo
        })),
        total_amount: totalDebit,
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
    return <div className="p-8 text-center text-gray-500">계정과목 및 회계 기초 정보를 불러오는 중입니다...</div>;
  }

  return (
    <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-xl border border-gray-200 dark:border-neutral-800 p-6">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-xl font-bold text-gray-900 dark:text-white">일반전표 입력</h2>
        <div className={`px-4 py-2 rounded-full text-sm font-medium flex items-center gap-2 ${isBalanced ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'}`}>
          {isBalanced ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          대차 차액: {(Math.abs(totalDebit - totalCredit)).toLocaleString()} 원
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">발생일자 (Date)</label>
            <input 
              type="date" 
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-indigo-500 bg-transparent"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">적요 / 거래 내용 (Description)</label>
            <input 
              type="text" 
              required
              placeholder="예: 사무용품 구매 대금 지급"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-indigo-500 bg-transparent"
            />
          </div>
        </div>

        <div className="border border-gray-200 dark:border-neutral-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-gray-700 uppercase bg-gray-50 dark:bg-neutral-800 dark:text-gray-300">
                <tr>
                  <th className="px-4 py-3 min-w-[200px]">계정과목</th>
                  <th className="px-4 py-3 min-w-[150px]">차변 (Debit)</th>
                  <th className="px-4 py-3 min-w-[150px]">대변 (Credit)</th>
                  <th className="px-4 py-3 min-w-[200px]">메모</th>
                  <th className="px-4 py-3 w-16 text-center">삭제</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 dark:divide-neutral-800">
                {lines.map((line, index) => (
                  <tr key={line.id} className="bg-white dark:bg-neutral-900">
                    <td className="px-4 py-2">
                      <select
                        required
                        value={line.accountCode}
                        onChange={(e) => updateLine(line.id, 'accountCode', e.target.value)}
                        className="w-full px-2 py-1.5 border border-gray-300 dark:border-neutral-700 rounded text-sm bg-transparent"
                      >
                        <option value="">계정 선택...</option>
                        {accounts.map(acc => (
                          <option key={acc.id} value={acc.code}>[{acc.code}] {acc.name}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-2">
                      <input 
                        type="number" 
                        min="0"
                        value={line.debit || ''}
                        onChange={(e) => updateLine(line.id, 'debit', Number(e.target.value))}
                        disabled={line.credit > 0}
                        className="w-full px-2 py-1.5 border border-gray-300 dark:border-neutral-700 rounded text-sm text-right bg-transparent disabled:bg-gray-100 disabled:opacity-50"
                        placeholder="0"
                      />
                    </td>
                    <td className="px-4 py-2">
                      <input 
                        type="number" 
                        min="0"
                        value={line.credit || ''}
                        onChange={(e) => updateLine(line.id, 'credit', Number(e.target.value))}
                        disabled={line.debit > 0}
                        className="w-full px-2 py-1.5 border border-gray-300 dark:border-neutral-700 rounded text-sm text-right bg-transparent disabled:bg-gray-100 disabled:opacity-50"
                        placeholder="0"
                      />
                    </td>
                    <td className="px-4 py-2">
                      <input 
                        type="text" 
                        value={line.memo}
                        onChange={(e) => updateLine(line.id, 'memo', e.target.value)}
                        className="w-full px-2 py-1.5 border border-gray-300 dark:border-neutral-700 rounded text-sm bg-transparent"
                        placeholder="세부 적요"
                      />
                    </td>
                    <td className="px-4 py-2 text-center">
                      <button 
                        type="button" 
                        onClick={() => handleRemoveLine(line.id)}
                        className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-gray-50 dark:bg-neutral-800 font-bold">
                <tr>
                  <td className="px-4 py-3 text-right">합계:</td>
                  <td className="px-4 py-3 text-right text-indigo-600 dark:text-indigo-400">{totalDebit.toLocaleString()}</td>
                  <td className="px-4 py-3 text-right text-indigo-600 dark:text-indigo-400">{totalCredit.toLocaleString()}</td>
                  <td colSpan={2}></td>
                </tr>
              </tfoot>
            </table>
          </div>
          
          <div className="p-3 bg-white dark:bg-neutral-900 border-t border-gray-200 dark:border-neutral-800">
            <button
              type="button"
              onClick={handleAddLine}
              className="flex items-center gap-2 text-sm text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300 font-medium"
            >
              <Plus className="w-4 h-4" />
              라인 추가
            </button>
          </div>
        </div>

        <div className="flex gap-3 justify-end pt-4">
          <button
            type="button"
            onClick={onCancel}
            className="px-6 py-2 border border-gray-300 dark:border-neutral-700 text-gray-700 dark:text-gray-300 font-medium rounded-lg hover:bg-gray-50 dark:hover:bg-neutral-800"
          >
            취소
          </button>
          <button
            type="submit"
            disabled={isLoading || !isBalanced}
            className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-lg disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
          >
            {isLoading ? '저장 중...' : '전표 발행'}
          </button>
        </div>
      </form>
    </div>
  );
}
