'use client';

import React, { useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, FileText, CheckCircle2, Clock, Plus, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from 'sonner';

interface ContractItem {
  id: string;
  workerName: string;
  contractType: '정규직' | '계약직' | '수습';
  monthlySalary: number;
  weeklyHours: number;
  weeklyHoliday: string;
  status: 'SIGNED' | 'PENDING';
  signedAt?: string;
  auditIp?: string;
}

const INITIAL_CONTRACTS: ContractItem[] = [
  { id: 'CTR-2026-001', workerName: '김철수', contractType: '정규직', monthlySalary: 3500000, weeklyHours: 40, weeklyHoliday: '일요일 (주휴수당 포함)', status: 'SIGNED', signedAt: '2026-01-02 09:15', auditIp: '211.184.192.1' },
  { id: 'CTR-2026-002', workerName: '이영희', contractType: '계약직', monthlySalary: 3000000, weeklyHours: 40, weeklyHoliday: '일요일 (주휴수당 포함)', status: 'PENDING' },
];

export default function HrContractsPage() {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const [contracts, setContracts] = useState<ContractItem[]>(INITIAL_CONTRACTS);
  const [showModal, setShowModal] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [salaryInput, setSalaryInput] = useState('3200000');

  const handleCreateContract = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim()) return toast.error(t('사원명을 입력하세요.'));

    const newCtr: ContractItem = {
      id: `CTR-${Date.now().toString().slice(-6)}`,
      workerName: nameInput,
      contractType: '정규직',
      monthlySalary: Number(salaryInput) || 3000000,
      weeklyHours: 40,
      weeklyHoliday: '일요일 (주휴수당 포함)',
      status: 'PENDING'
    };

    setContracts(prev => [newCtr, ...prev]);
    toast.success(t(`[${nameInput}] 사원의 표준 근로계약서가 서명 대기 상태로 등록되었습니다.`));
    setShowModal(false);
    setNameInput('');
  };

  const handleSign = (id: string) => {
    setContracts(prev => prev.map(c => c.id === id ? {
      ...c,
      status: 'SIGNED',
      signedAt: new Date().toLocaleString(),
      auditIp: '127.0.0.1 (전자서명 인증)'
    } : c));
    toast.success(t('전자서명 및 감사 이력(Audit Log) 기록이 완료되었습니다.'));
  };

  return (
    <SubscriptionGuard moduleId="hr">
      <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-6 font-jakarta">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href={`/${appUser?.company_code || 'ko'}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div>
              <h1 className="text-xl font-bold">{t('전자 근로계약서 관리')}</h1>
              <p className="text-xs text-neutral-400">{t('근로기준법 필수 항목 및 전자서명 감사 이력 트랙')}</p>
            </div>
          </div>
          <button onClick={() => setShowModal(true)} className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl shadow-md flex items-center gap-1.5">
            <Plus className="w-4 h-4" />{t('신규 계약서 작성')}
          </button>
        </header>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden divide-y divide-neutral-100 dark:divide-neutral-800 text-xs">
          {contracts.map(c => (
            <div key={c.id} className="p-4 flex items-center justify-between gap-4">
              <div>
                <div className="font-bold flex items-center gap-2">
                  <span className="px-2 py-0.5 bg-blue-500/10 text-blue-500 rounded text-[10px]">{c.contractType}</span>
                  {c.workerName} 사원 ({formatCurrency(c.monthlySalary)}/월)
                </div>
                <div className="text-[11px] text-neutral-400 mt-1">
                  {c.id} | {t('소정근로시간')}: {c.weeklyHours}{t('시간/주')} | {c.weeklyHoliday}
                  {c.signedAt && <span className="text-emerald-500 ml-2 font-medium">| {t('서명일시')}: {c.signedAt} ({c.auditIp})</span>}
                </div>
              </div>

              <div>
                {c.status === 'SIGNED' ? (
                  <span className="px-3 py-1 bg-emerald-500/10 text-emerald-500 font-bold rounded-lg flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" />{t('서명 완료')}</span>
                ) : (
                  <button onClick={() => handleSign(c.id)} className="px-3 py-1.5 bg-amber-500/10 text-amber-500 border border-amber-500/30 hover:bg-amber-500/20 font-bold rounded-lg flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />{t('전자서명 실행')}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {showModal && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <form onSubmit={handleCreateContract} className="w-full max-w-sm bg-[#121318] text-white rounded-3xl border border-white/10 p-6 space-y-4 text-xs shadow-2xl">
              <h3 className="font-bold text-sm">{t('표준 근로계약서 작성')}</h3>
              <div>
                <label htmlFor="page-input-1" className="text-neutral-400 block mb-1">{t('사원명')}</label>
                <input id="page-input-1" type="text" value={nameInput} onChange={e => setNameInput(e.target.value)} placeholder={t('예: 홍길동')} className="w-full p-3 bg-neutral-900 border border-white/10 rounded-xl outline-none text-white font-bold" required />
              </div>
              <div>
                <label htmlFor="page-input-2" className="text-neutral-400 block mb-1">{t('월 기본급 (원)')}</label>
                <input id="page-input-2" type="number" value={salaryInput} onChange={e => setSalaryInput(e.target.value)} className="w-full p-3 bg-neutral-900 border border-white/10 rounded-xl outline-none text-white font-bold" required />
              </div>
              <div className="p-3 bg-neutral-900 rounded-xl border border-white/5 text-[11px] text-neutral-400 space-y-1">
                <div>• {t('소정근로시간: 주 40시간 (1일 8시간)')}</div>
                <div>• {t('주휴일: 일요일 (주휴수당 법정 반영)')}</div>
              </div>
              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="flex-1 py-3 bg-neutral-800 text-neutral-300 font-bold rounded-xl">{t('취소')}</button>
                <button type="submit" className="flex-1 py-3 bg-blue-600 text-white font-bold rounded-xl shadow-lg">{t('계약서 생성')}</button>
              </div>
            </form>
          </div>
        )}
      </div>
    </SubscriptionGuard>
  );
}
