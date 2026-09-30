'use client';

import React, { useState } from 'react';
import { ArrowLeft, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from 'sonner';
import { useRecruitingAts, CandidateExtended } from '@/hooks/useRecruitingAts';
import ModalPortal from '@/components/common/ModalPortal';

export default function RecruitingContent() {
  const params = useParams();
  const lang = (params?.lang as string) || 'ko';
  const { t } = useLanguage();

  const {
    postings, selectedPostingId, setSelectedPostingId,
    candidates, loading, updateCandidateStage, purgeExpiredApplications
  } = useRecruitingAts();

  const [selectedCandidate, setSelectedCandidate] = useState<CandidateExtended | null>(null);
  const selectedPosting = postings.find(p => p.id === selectedPostingId) || postings[0];

  const handlePurgeExpired = async () => {
    const expiredList = candidates.filter(c => c.isExpired);
    if (expiredList.length === 0) return toast.info(t('3년 파기 만료 대상자가 없습니다.'));

    const res = await purgeExpiredApplications(expiredList.map(c => c.id));
    if (res.status === 403) return toast.error(res.error || t('인사 관리자 권한이 없습니다.'));
    if (!res.success) return toast.error(res.error || t('지원서 파기 요청에 실패했습니다.'));

    toast.success(t('개인정보보호법 제21조 규정에 따라 3년 만료 지원자의 레코드가 영구 파기(Hard Purge)되었습니다.'));
  };

  const handleAdvanceStage = async (nextStage: string) => {
    if (!selectedCandidate) return;
    const ok = await updateCandidateStage(selectedCandidate.id, nextStage);
    if (!ok) return toast.error(t('심사 단계 변경에 실패했습니다.'));

    toast.success(
      nextStage === 'REJECTED'
        ? t('불합격 처리 및 3년 개인정보 파기 일정이 적재되었습니다.')
        : t('다음 심사 단계로 합격 이동되었습니다.')
    );
    setSelectedCandidate(null);
  };

  const formatAppliedDate = (appliedAt: any) => {
    if (!appliedAt) return '-';
    if (typeof appliedAt === 'string') return appliedAt.split('T')[0];
    if (appliedAt.toDate) return appliedAt.toDate().toISOString().split('T')[0];
    if (appliedAt instanceof Date) return appliedAt.toISOString().split('T')[0];
    return '-';
  };

  const getStageLabel = (stage: string) => {
    if (stage === 'APPLIED') return t('서류접수');
    if (stage === 'DOCUMENT' || stage === 'SCREENING') return t('서류심사');
    if (stage === 'INTERVIEW' || stage === 'INTERVIEW_1') return t('1차면접');
    if (stage === 'INTERVIEW_2') return t('2차면접');
    if (stage === 'PASSED' || stage === 'HIRED') return t('최종합격');
    if (stage === 'REJECTED') return t('불합격');
    return stage;
  };

  const getStageBadgeClass = (stage: string) => {
    if (stage === 'PASSED' || stage === 'HIRED') return 'bg-emerald-500/10 text-emerald-500';
    if (stage === 'REJECTED') return 'bg-red-500/10 text-red-500';
    return 'bg-blue-500/10 text-blue-500';
  };

  const canAdvance = (stage: string) => stage !== 'PASSED' && stage !== 'HIRED' && stage !== 'REJECTED';

  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-6 font-jakarta">
      <header className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href={`/${lang}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-xl font-bold">{t('채용 공고 & ATS 서류 심사')}</h1>
            <p className="text-xs text-neutral-400">{t('지원자 단계별 심사 및 개인정보 3년 만료 영구 파기(Hard Purge)')}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {postings.length > 0 && (
            <select
              value={selectedPostingId || ''}
              onChange={(e) => setSelectedPostingId(e.target.value)}
              className="text-xs px-3 py-1.5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl font-bold text-neutral-700 dark:text-neutral-300"
            >
              {postings.map(p => (
                <option key={p.id} value={p.id}>
                  {p.title || p.position || p.id} ({p.status === 'ACTIVE' ? t('모집중') : t('마감')})
                </option>
              ))}
            </select>
          )}
          <button onClick={handlePurgeExpired} className="px-3 py-1.5 bg-red-500/10 text-red-500 border border-red-500/20 font-bold text-xs rounded-xl flex items-center gap-1 hover:bg-red-500/20 transition-colors">
            <Trash2 className="w-3.5 h-3.5" />{t('3년 만료자 일괄 영구 파기')}
          </button>
        </div>
      </header>

      {loading ? (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-12 text-center text-neutral-400">
          <p className="text-sm font-bold">{t('로딩 중...')}</p>
        </div>
      ) : postings.length === 0 ? (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-12 text-center text-neutral-400">
          <p className="text-sm font-bold">{t('등록된 채용 공고가 없습니다.')}</p>
        </div>
      ) : (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden divide-y divide-neutral-100 dark:divide-neutral-800 text-xs">
          {candidates.length === 0 ? (
            <div className="p-12 text-center text-neutral-400">
              <p className="text-sm font-bold">{t('접수된 지원자가 없습니다.')}</p>
            </div>
          ) : (
            candidates.map(cand => (
              <div key={cand.id} className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="font-bold flex items-center gap-2">
                    <span className="px-2 py-0.5 bg-neutral-100 dark:bg-neutral-800 text-neutral-500 rounded text-[10px]">
                      {cand.position || selectedPosting?.position || selectedPosting?.title || t('포지션 미정')}
                    </span>
                    {cand.name} {cand.experienceYears !== undefined && `(${t('경력')} ${cand.experienceYears}${t('년')})`}
                  </div>
                  <div className="text-[11px] text-neutral-400 mt-1">
                    {cand.id} | {t('지원일')}: {formatAppliedDate(cand.appliedAt)}
                    {cand.isExpired && (
                      <span className="text-red-400 ml-2 font-medium">| {cand.privacyPurgeDate || t('3년 경과 만료')}</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className={`px-3 py-1 font-bold rounded-lg ${getStageBadgeClass(cand.stage)}`}>
                    {getStageLabel(cand.stage)}
                  </span>
                  {canAdvance(cand.stage) && (
                    <button
                      onClick={() => setSelectedCandidate(cand)}
                      className="px-3 py-1.5 bg-blue-600 text-white font-bold rounded-lg hover:bg-blue-500 transition-colors"
                    >
                      {t('서류 심사')}
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {selectedCandidate && (
        <ModalPortal>
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#121318] text-white rounded-3xl border border-white/10 p-6 space-y-4 text-xs shadow-2xl">
            <h3 className="font-bold text-sm">
              {selectedCandidate.name} ({selectedCandidate.position || selectedPosting?.position || selectedPosting?.title || t('지원자')}) - {t('지원자 심사')}
            </h3>
            <p className="text-neutral-400">{t('합격 시 다음 단계로 이동하며, 불합격 시 개인정보 3년 파기 예정일이 적재됩니다.')}</p>
            <div className="flex gap-2 pt-2">
              <button
                onClick={() => handleAdvanceStage(selectedCandidate.stage === 'APPLIED' || selectedCandidate.stage === 'SCREENING' || (selectedCandidate.stage as string) === 'DOCUMENT' ? 'INTERVIEW' : 'HIRED')}
                className="flex-1 py-3 bg-emerald-600 font-bold rounded-xl hover:bg-emerald-500 transition-colors"
              >
                {t('다음단계 합격')}
              </button>
              <button
                onClick={() => handleAdvanceStage('REJECTED')}
                className="flex-1 py-3 bg-red-600 font-bold rounded-xl hover:bg-red-500 transition-colors"
              >
                {t('불합격 처리')}
              </button>
            </div>
            <button onClick={() => setSelectedCandidate(null)} className="w-full py-2 text-neutral-400 font-bold hover:text-white transition-colors">
              {t('취소')}
            </button>
          </div>
        </div>
        </ModalPortal>
      )}
    </div>
  );
}
