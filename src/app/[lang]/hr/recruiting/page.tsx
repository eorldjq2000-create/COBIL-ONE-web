'use client';

import React, { useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, UserPlus, CheckCircle2, XCircle, Clock, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from 'sonner';

type Stage = 'DOCUMENT' | 'INTERVIEW_1' | 'INTERVIEW_2' | 'PASSED' | 'REJECTED';

interface Candidate {
  id: string;
  name: string;
  position: string;
  experienceYears: number;
  stage: Stage;
  appliedAt: string;
  privacyPurgeDate?: string;
}

const INITIAL_CANDIDATES: Candidate[] = [
  { id: 'APP-01', name: '강동원', position: '백엔드 엔지니어', experienceYears: 5, stage: 'DOCUMENT', appliedAt: '2026-08-01' },
  { id: 'APP-02', name: '김태리', position: 'UI/UX 디자이너', experienceYears: 3, stage: 'INTERVIEW_1', appliedAt: '2026-07-28' },
  { id: 'APP-03', name: '송중기', position: 'MES 공정 전문가', experienceYears: 7, stage: 'PASSED', appliedAt: '2026-07-20' },
];

export default function HrRecruitingPage() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [candidates, setCandidates] = useState<Candidate[]>(INITIAL_CANDIDATES);
  const [selectedCandidate, setSelectedCandidate] = useState<Candidate | null>(null);

  const handleAdvanceStage = (nextStage: Stage) => {
    if (!selectedCandidate) return;

    let purgeDate: string | undefined;
    if (nextStage === 'REJECTED') {
      const purge = new Date();
      purge.setDate(purge.getDate() + 180);
      purgeDate = purge.toISOString().split('T')[0] + ' (개인정보보호법 180일후 자동파기)';
    }

    setCandidates(prev => prev.map(c => c.id === selectedCandidate.id ? {
      ...c,
      stage: nextStage,
      privacyPurgeDate: purgeDate
    } : c));

    toast.success(nextStage === 'REJECTED' ? t('불합격 처리 및 180일 개인정보 파기 일정이 적재되었습니다.') : t('다음 심사 단계로 합격 이동되었습니다.'));
    setSelectedCandidate(null);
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
              <h1 className="text-xl font-bold">{t('채용 공고 & ATS 서류 심사')}</h1>
              <p className="text-xs text-neutral-400">{t('지원자 단계별 심사 파이프라인 및 개인정보 180일 파기 관리')}</p>
            </div>
          </div>
          <span className="px-3 py-1 bg-blue-500/10 text-blue-500 font-bold text-xs rounded-full border border-blue-500/20">{t('ATS 채용 파이프라인')}</span>
        </header>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden divide-y divide-neutral-100 dark:divide-neutral-800 text-xs">
          {candidates.map(cand => (
            <div key={cand.id} className="p-4 flex items-center justify-between gap-4">
              <div>
                <div className="font-bold flex items-center gap-2">
                  <span className="px-2 py-0.5 bg-neutral-100 dark:bg-neutral-800 text-neutral-500 rounded text-[10px]">{cand.position}</span>
                  {cand.name} ({t('경력')} {cand.experienceYears}{t('년')})
                </div>
                <div className="text-[11px] text-neutral-400 mt-1">
                  {cand.id} | {t('지원일')}: {cand.appliedAt}
                  {cand.privacyPurgeDate && <span className="text-red-400 ml-2 font-medium">| {cand.privacyPurgeDate}</span>}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className={`px-3 py-1 font-bold rounded-lg ${cand.stage === 'PASSED' ? 'bg-emerald-500/10 text-emerald-500' : cand.stage === 'REJECTED' ? 'bg-red-500/10 text-red-500' : 'bg-blue-500/10 text-blue-500'}`}>
                  {cand.stage === 'DOCUMENT' ? t('서류전형') : cand.stage === 'INTERVIEW_1' ? t('1차면접') : cand.stage === 'INTERVIEW_2' ? t('2차면접') : cand.stage === 'PASSED' ? t('최종합격') : t('불합격')}
                </span>
                {cand.stage !== 'PASSED' && cand.stage !== 'REJECTED' && (
                  <button onClick={() => setSelectedCandidate(cand)} className="px-3 py-1.5 bg-blue-600 text-white font-bold rounded-lg hover:bg-blue-500">
                    {t('서류 심사')}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {selectedCandidate && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-sm bg-[#121318] text-white rounded-3xl border border-white/10 p-6 space-y-4 text-xs shadow-2xl">
              <h3 className="font-bold text-sm">{selectedCandidate.name} ({selectedCandidate.position}) - {t('지원자 심사')}</h3>
              <p className="text-neutral-400">{t('합격 시 다음 단계로 이동하며, 불합격 시 개인정보 180일 파기 예정일이 적재됩니다.')}</p>
              <div className="flex gap-2 pt-2">
                <button onClick={() => handleAdvanceStage(selectedCandidate.stage === 'DOCUMENT' ? 'INTERVIEW_1' : 'PASSED')} className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-500 font-bold rounded-xl">{t('다음단계 합격')}</button>
                <button onClick={() => handleAdvanceStage('REJECTED')} className="flex-1 py-3 bg-red-600 hover:bg-red-500 font-bold rounded-xl">{t('불합격 처리')}</button>
              </div>
              <button onClick={() => setSelectedCandidate(null)} className="w-full py-2 text-neutral-400 hover:text-white font-bold">{t('취소')}</button>
            </div>
          </div>
        )}
      </div>
    </SubscriptionGuard>
  );
}
