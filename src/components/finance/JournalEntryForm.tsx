"use client";
import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { auth } from '@/lib/firebase';
import { AccountModel } from '@/lib/defaultAccounts';
import { AlertCircle, CheckCircle2, ScanText, UploadCloud, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from "@/contexts/LanguageContext";
import { useOcrProcessor } from '@/hooks/useOcrProcessor';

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
  const { t } = useLanguage();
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
    // 1. 합계 금액 추출 (보통 '합계', '받을금액', '결제금액' 뒤에 옴)
    const amountMatch = text.match(/(?:합계|결제금액|받을금액|총결제금액|합계금액)[\s:]*([0-9,]+)/);
    if (amountMatch && amountMatch[1]) {
      const parsedAmount = parseInt(amountMatch[1].replace(/,/g, ''), 10);
      if (!isNaN(parsedAmount)) setAmount(parsedAmount);
    }

    // 2. 날짜 추출 (YYYY-MM-DD 또는 YYYY/MM/DD)
    const dateMatch = text.match(/20\d{2}[-\/.]\d{1,2}[-\/.]\d{1,2}/);
    if (dateMatch) {
      const parsedDate = dateMatch[0].replace(/[\/.]/g, '-');
      // YYYY-MM-DD 포맷 맞추기 (월,일 2자리 패딩)
      const parts = parsedDate.split('-');
      if (parts.length === 3) {
        setDate(`${parts[0]}-${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`);
      }
    }

    // 3. 가맹점/내용 추출 (간단한 휴리스틱)
    const storeMatch = text.match(/(?:상호|가맹점명|상호명)[\s:]*([가-힣a-zA-Z0-9\s]+)/);
    if (storeMatch && storeMatch[1]) {
      setDescription(storeMatch[1].trim());
    } else {
      // 없으면 영수증 요약 문자열 임시 기입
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

  if (isInitializing) {
    return <div className="p-8 text-center text-gray-500">{t('회계 기초 정보를 불러오는 중입니다...')}</div>;
  }

  return (
    <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-xl border border-gray-200 dark:border-neutral-800 p-6 max-w-4xl mx-auto">
      <div className="flex justify-between items-center mb-6 border-b border-gray-100 dark:border-neutral-800 pb-4">
        <h2 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
          {t('간편 전표 입력')}<span className="text-xs font-normal px-2 py-1 bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 rounded-full">{t('단식부기 지원')}</span>
        </h2>

        {/* OCR 스캔 버튼 구역 */}
        <div className="flex items-center gap-2">
          <input 
            type="file" 
            accept="image/*" 
            className="hidden" 
            ref={fileInputRef} 
            onChange={handleOcrUpload}
          />
          <button 
            type="button" 
            onClick={() => fileInputRef.current?.click()}
            disabled={isProcessing}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 font-medium rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors disabled:opacity-50"
          >
            {isProcessing ? <Loader2 className="w-5 h-5 animate-spin" /> : <ScanText className="w-5 h-5" />}
            {isProcessing ? \`\${Math.round(ocrProgress)}%\` : '영수증 스캔'}
          </button>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          
          <div className="col-span-1">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('발생일자')}</label>
            <input 
              type="date" required value={date} onChange={(e) => { setDate(e.target.value); setIsOcrFilled(false); }}
              className={\`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-indigo-500 bg-transparent transition-colors \${isOcrFilled ? 'border-yellow-400 bg-yellow-50 dark:bg-yellow-900/20 ring-1 ring-yellow-400' : 'border-gray-300 dark:border-neutral-700'}\`}
            />
          </div>

          <div className="col-span-1">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('거래유형')}</label>
            <div className="flex p-1 bg-gray-100 dark:bg-neutral-800 rounded-lg">
              <button
                type="button"
                onClick={() => setType('IN')}
                className={\`flex-1 py-1 text-sm font-medium rounded-md transition-colors \${type === 'IN' ? 'bg-white dark:bg-neutral-700 text-blue-600 dark:text-blue-400 shadow-sm' : 'text-gray-500'}\`}
              >{t('입금(+)')}</button>
              <button
                type="button"
                onClick={() => setType('OUT')}
                className={\`flex-1 py-1 text-sm font-medium rounded-md transition-colors \${type === 'OUT' ? 'bg-white dark:bg-neutral-700 text-red-600 dark:text-red-400 shadow-sm' : 'text-gray-500'}\`}
              >{t('출금(-)')}</button>
            </div>
          </div>

          <div className="col-span-2">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('결제수단 (계좌/카드 등)')}</label>
            <select
              value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-indigo-500 bg-transparent"
            >
              {accounts.filter(a => a.code.startsWith('10')).map(acc => (
                <option key={\`pay_\${acc.id}\`} value={acc.code}>{acc.name}</option>
              ))}
            </select>
          </div>

          <div className="col-span-1 lg:col-span-2">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('분류 (계정과목)')}</label>
            <select
              required value={accountCode} onChange={(e) => setAccountCode(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-indigo-500 bg-transparent"
            >
              <option value="">{t('분류 선택...')}</option>
              {accounts.filter(a => type === 'IN' ? (a.code.startsWith('4') || a.code.startsWith('2')) : (a.code.startsWith('5') || a.code.startsWith('8') || a.code.startsWith('2'))).map(acc => (
                <option key={acc.id} value={acc.code}>[{acc.code}] {acc.name}</option>
              ))}
              <option disabled>──────────</option>
              {accounts.map(acc => (
                <option key={\`all_\${acc.id}\`} value={acc.code}>[{acc.code}] {acc.name}</option>
              ))}
            </select>
          </div>

          <div className="col-span-1 lg:col-span-2">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('금액 (원)')}</label>
            <input 
              type="number" required min="1" placeholder="0"
              value={amount} onChange={(e) => { setAmount(Number(e.target.value)); setIsOcrFilled(false); }}
              className={\`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-indigo-500 font-bold text-right text-lg transition-colors \${isOcrFilled ? 'border-yellow-400 bg-yellow-50 dark:bg-yellow-900/20 text-yellow-700 ring-1 ring-yellow-400' : 'border-gray-300 dark:border-neutral-700 bg-transparent text-indigo-600 dark:text-indigo-400'}\`}
            />
          </div>

          <div className="col-span-1 lg:col-span-2">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('거래처 (Client)')}</label>
            <select
              value={clientId} onChange={(e) => setClientId(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-indigo-500 bg-transparent"
            >
              <option value="">{t('거래처 없음')}</option>
              {clients.map(c => (
                <option key={c.id} value={c.id}>{c.client_name}</option>
              ))}
            </select>
          </div>

          <div className="col-span-1 lg:col-span-2">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('프로젝트 (Project)')}</label>
            <select
              value={projectId} onChange={(e) => setProjectId(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg focus:ring-2 focus:ring-indigo-500 bg-transparent"
            >
              <option value="">{t('프로젝트 없음')}</option>
              {projects.map(p => (
                <option key={p.id} value={p.id}>{p.project_name}</option>
              ))}
            </select>
          </div>

          <div className="col-span-1 md:col-span-2 lg:col-span-4">
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{t('적요 / 상세 내용')}</label>
            <input 
              type="text" required placeholder={t('무엇에 대한 입출금인가요?')}
              value={description} onChange={(e) => { setDescription(e.target.value); setIsOcrFilled(false); }}
              className={\`w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-indigo-500 transition-colors \${isOcrFilled ? 'border-yellow-400 bg-yellow-50 dark:bg-yellow-900/20 ring-1 ring-yellow-400' : 'border-gray-300 dark:border-neutral-700 bg-transparent'}\`}
            />
          </div>
        </div>

        <div className="flex gap-3 justify-end pt-6 border-t border-gray-100 dark:border-neutral-800">
          <button type="button" onClick={onCancel} className="px-6 py-2 border border-gray-300 dark:border-neutral-700 text-gray-700 dark:text-gray-300 font-medium rounded-lg hover:bg-gray-50 dark:hover:bg-neutral-800">
            {t('취소')}</button>
          <button type="submit" disabled={isLoading} className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-lg disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2">
            {isLoading ? '저장 중...' : '전표 발행하기'}
          </button>
        </div>
      </form>
    </div>
  );
}
