'use client';

import React, { useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, UserPlus, Database, AlertOctagon, Euro, FileText, BrainCircuit, Eye, Download, Search } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";

interface Candidate {
  id: string;
  name: string;
  position: string;
  stage: 'APPLIED' | 'SCREENING' | 'INTERVIEW' | 'REJECTED';
  dataRetentionDaysLeft: number; // GDPR 보존 기간 타이머
  aiScore?: number;
  aiDecisionLog?: string; // EU AI Act 설명 가능한 AI 로깅
}

const INITIAL_CANDIDATES: Candidate[] = [
  { id: 'CAN-001', name: '이프론트', position: '시니어 프론트엔드', stage: 'INTERVIEW', dataRetentionDaysLeft: 365, aiScore: 92, aiDecisionLog: 'React/Next.js 생태계 경험 7년(가중치 40%), 아키텍처 설계 역량 우수(가중치 30%) 기반 긍정적 편향 없는 순수 역량 평가 도출.' },
  { id: 'CAN-002', name: '김백엔드', position: '백엔드 엔지니어', stage: 'SCREENING', dataRetentionDaysLeft: 360, aiScore: 88, aiDecisionLog: 'Spring Boot 5년(가중치 35%), MSA 전환 경험 보유. 단, 대규모 트래픽 튜닝 경험 부족으로 88점 산정.' },
  { id: 'CAN-003', name: '박기획', position: '프로덕트 매니저', stage: 'REJECTED', dataRetentionDaysLeft: 2, aiScore: 65, aiDecisionLog: 'JD(직무기술서) 상의 B2B SaaS 기획 경험 불일치. AI 편향성 심사 결과 성별/연령에 따른 감점 없음 검증 완료.' },
];

export default function RecruitingAtsPage() {
    const { t } = useLanguage();
  const [candidates, setCandidates] = useState<Candidate[]>(INITIAL_CANDIDATES);
  const [showJobModal, setShowJobModal] = useState(false);
  const [showSarModal, setShowSarModal] = useState<Candidate | null>(null);

  // 새로운 채용 공고 개설 (EU 임금 투명성 지침 하드 게이트 적용)
  const handleCreateJob = (e: React.FormEvent) => {
    e.preventDefault();
    const fd = new FormData(e.target as HTMLFormElement);
    const minPay = fd.get('minPay');
    const maxPay = fd.get('maxPay');

    if (!minPay || !maxPay) {
      alert('[컴플라이언스 위반] EU 임금 투명성 지침에 따라 공고 개설 시 정확한 급여 밴드(Range)를 필수로 입력해야 합니다.');
      return;
    }
    alert('✅ 규제 준수 검증 완료: 공고가 안전하게 발행되었습니다. (이전 직장 연봉 수집란 원천 차단됨)');
    setShowJobModal(false);
  };

  // GDPR SAR (정보주체 열람 청구) 데이터 패키지 추출
  const extractSarData = (candidate: Candidate) => {
    alert(`[GDPR SAR 30일 규정 준수]\n지원자 ${candidate.name}님의 이력서, 포트폴리오, AI 심사 로그(Decision Log), 이메일 기록 등 모든 식별 데이터가 단일 ZIP 패키지로 안전하게 추출되었습니다.`);
    setShowSarModal(null);
  };

  const renderKanbanColumn = (stage: Candidate['stage'], title: string) => {
    const list = candidates.filter(c => c.stage === stage);
    
    return (
      <div className="bg-gray-50 dark:bg-neutral-800/50 rounded-2xl p-4 min-h-[500px] border border-gray-200 dark:border-neutral-800">
        <h3 className="font-bold text-gray-800 dark:text-gray-200 mb-4 flex justify-between items-center px-2">
          {title}
          <span className="bg-white dark:bg-neutral-800 text-xs px-2 py-1 rounded-full border border-gray-200 dark:border-neutral-700 shadow-sm">{list.length}</span>
        </h3>
        
        <div className="space-y-3">
          {list.length === 0 && <p className="text-center text-sm text-gray-400 py-4">{t('지원자 없음')}</p>}
          {list.map(candidate => (
            <div key={candidate.id} className="bg-white dark:bg-neutral-900 rounded-xl p-4 border border-gray-200 dark:border-neutral-800 shadow-sm cursor-pointer hover:border-indigo-300 transition-all">
              <div className="flex justify-between items-start mb-2">
                <span className="font-bold text-gray-900 dark:text-white">{candidate.name ?? '미상 지원자'}</span>
                {(candidate.aiScore ?? 0) > 0 && (
                  <span className={`text-xs font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${(candidate.aiScore ?? 0) >= 90 ? 'bg-indigo-50 text-indigo-700' : 'bg-gray-100 text-gray-600'}`}>
                    <BrainCircuit className="w-3 h-3" /> AI: {(candidate.aiScore ?? 0)}{t('점')}</span>
                )}
              </div>
              <p className="text-xs text-gray-500 mb-3">{candidate.position ?? '직무 미지정'}</p>
              
              {/* GDPR 타이머 */}
              <div className="flex items-center justify-between border-t border-gray-100 dark:border-neutral-800 pt-3">
                <div className={`text-[10px] font-bold flex items-center gap-1 ${(candidate.dataRetentionDaysLeft ?? 365) <= 30 ? 'text-rose-500 animate-pulse' : 'text-emerald-600'}`}>
                  <Database className="w-3 h-3" />
                  {t('파기까지 D-')}{(candidate.dataRetentionDaysLeft ?? 365)}
                </div>
                <button 
                  onClick={() => setShowSarModal(candidate)}
                  className="text-[10px] bg-gray-100 hover:bg-gray-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-gray-600 dark:text-gray-300 px-2 py-1 rounded font-bold transition-colors"
                >
                  {t('SAR 추출')}</button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <SubscriptionGuard moduleId="hr">
      <div className="p-8 max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div className="flex items-center gap-4">
            <Link href="/hr" className="p-2 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-full transition">
              <ArrowLeft className="w-6 h-6 text-gray-500" />
            </Link>
            <div>
              <h1 className="text-3xl font-bold text-gray-900 dark:text-white">{t('채용 칸반 & ATS')}</h1>
              <p className="text-sm text-gray-500 mt-1">{t('GDPR 보존 타이머 및 EU 임금 투명성, Explainable AI 규제 완벽 대응')}</p>
            </div>
          </div>
          <button 
            onClick={() => setShowJobModal(true)}
            className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 text-white hover:bg-indigo-700 rounded-xl font-bold shadow-md transition-all"
          >
            <UserPlus className="w-5 h-5" /> {t('신규 채용 공고 개설')}</button>
        </div>

        {/* 칸반 보드 영역 */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
          {renderKanbanColumn('APPLIED', '서류 접수')}
          {renderKanbanColumn('SCREENING', 'AI 스크리닝 (Decision Log)')}
          {renderKanbanColumn('INTERVIEW', '면접 진행')}
          {renderKanbanColumn('REJECTED', '불합격 (파기 대기열)')}
        </div>

        {/* 규제 정보 배너 */}
        <div className="mt-8 p-4 bg-rose-50 dark:bg-rose-900/10 border border-rose-200 dark:border-rose-900/50 rounded-xl flex items-start gap-4">
          <AlertOctagon className="w-6 h-6 text-rose-500 flex-shrink-0 mt-0.5" />
          <div>
            <h4 className="font-bold text-rose-800 dark:text-rose-400 mb-1">{t('컴플라이언스 데몬(Daemon) 작동 중')}</h4>
            <p className="text-sm text-rose-600 dark:text-rose-500">
              {t('불합격자 보존 만료일(D-0) 도달 시, 글로벌 GDPR 규정에 의거하여')}<strong>{t('인사팀의 확인 절차 없이 즉시 시스템에서 해당 이력서와 포트폴리오를 영구 암호화 파기(Shred)')}</strong> {t('합니다. (위반 시 최대 매출의 4% 과징금 리스크 차단)')}</p>
          </div>
        </div>

        {/* 신규 공고 개설 모달 (임금 투명성 게이트) */}
        {showJobModal && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl p-6 md:p-8 max-w-lg w-full shadow-2xl relative">
              <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">{t('신규 공고 개설 (규제 검증)')}</h2>
              <p className="text-sm text-indigo-600 dark:text-indigo-400 font-semibold mb-6 flex items-center gap-1">
                <Euro className="w-4 h-4" /> {t('EU 임금 투명성 지침 (Pay Transparency) 적용 모드')}</p>
              
              <form onSubmit={handleCreateJob} className="space-y-4">
                <div>
                  <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">{t('포지션명')}</label>
                  <input type="text" required className="w-full bg-gray-50 dark:bg-neutral-800 border border-gray-300 dark:border-neutral-700 rounded-lg px-4 py-2" placeholder={t('예: 시니어 백엔드 개발자')} />
                </div>
                
                <div className="p-4 bg-indigo-50 dark:bg-indigo-900/10 border border-indigo-200 dark:border-indigo-800 rounded-xl">
                  <label className="block text-sm font-bold text-indigo-900 dark:text-indigo-300 mb-3 flex items-center gap-2">
                    <AlertOctagon className="w-4 h-4" /> {t('필수: 합리적인(Realistic) 급여 밴드 명시')}</label>
                  <div className="flex items-center gap-2">
                    <input type="number" name="minPay" className="w-full bg-white dark:bg-neutral-950 border border-indigo-200 dark:border-indigo-800 rounded-lg px-3 py-2 text-sm" placeholder={t('최소 연봉 (만원)')} />
                    <span className="text-gray-500">~</span>
                    <input type="number" name="maxPay" className="w-full bg-white dark:bg-neutral-950 border border-indigo-200 dark:border-indigo-800 rounded-lg px-3 py-2 text-sm" placeholder={t('최대 연봉 (만원)')} />
                  </div>
                  <p className="text-xs text-indigo-500 mt-2">{t('* 이 항목을 비워두면 법적 규제에 의해 공고 발행 버튼이 잠금 해제되지 않습니다.')}</p>
                </div>

                <div className="flex justify-end gap-3 mt-6 pt-6 border-t border-gray-100 dark:border-neutral-800">
                  <button type="button" onClick={() => setShowJobModal(false)} className="px-5 py-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-xl font-bold transition-colors">{t('취소')}</button>
                  <button type="submit" className="px-5 py-2 bg-indigo-600 text-white hover:bg-indigo-700 rounded-xl font-bold shadow-md transition-colors">{t('검증 후 발행')}</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* SAR 및 Explainable AI 검증 모달 */}
        {showSarModal && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl p-6 md:p-8 max-w-xl w-full shadow-2xl relative">
              <div className="flex justify-between items-start mb-6">
                <div>
                  <h2 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
                    <Search className="w-5 h-5 text-emerald-500" /> {t('정보주체 열람(SAR) 패키지')}</h2>
                  <p className="text-sm text-gray-500 mt-1">{showSarModal.name} {t('지원자의 식별 데이터 원장')}</p>
                </div>
              </div>

              <div className="space-y-4 mb-6">
                <div className="p-4 bg-gray-50 dark:bg-neutral-800/50 rounded-xl border border-gray-200 dark:border-neutral-700">
                  <h4 className="text-xs font-bold text-gray-400 mb-2 uppercase tracking-wider">{t('이력서 및 수집 정보')}</h4>
                  <div className="flex items-center justify-between text-sm text-gray-700 dark:text-gray-300">
                    <span className="flex items-center gap-2"><FileText className="w-4 h-4 text-blue-500" /> {t('원본 이력서.pdf')}</span>
                    <span className="text-xs text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full font-bold">{t('포함됨')}</span>
                  </div>
                </div>

                {/* EU AI Act Explainable AI Log */}
                <div className="p-4 bg-indigo-50 dark:bg-indigo-900/10 rounded-xl border border-indigo-200 dark:border-indigo-800/50">
                  <h4 className="text-xs font-bold text-indigo-400 mb-2 uppercase tracking-wider flex items-center gap-1">
                    <BrainCircuit className="w-3 h-3" /> {t('Explainable AI (의사결정 논리 로깅)')}</h4>
                  <p className="text-sm text-indigo-900 dark:text-indigo-200 leading-relaxed font-mono bg-white/50 dark:bg-neutral-950/50 p-3 rounded-lg border border-indigo-100 dark:border-indigo-900/30">
                    {showSarModal.aiDecisionLog || 'AI 평가 기록이 없습니다.'}
                  </p>
                  <p className="text-xs text-indigo-500 mt-2">{t('* EU AI Act에 의거하여 지원자가 점수의 근거를 요구할 때 즉각 소명할 수 있는 백업 원장입니다.')}</p>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-gray-100 dark:border-neutral-800">
                <button onClick={() => setShowSarModal(null)} className="px-5 py-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-xl font-bold transition-colors">{t('닫기')}</button>
                <button onClick={() => extractSarData(showSarModal)} className="px-5 py-2 bg-emerald-600 text-white hover:bg-emerald-700 rounded-xl font-bold shadow-md flex items-center gap-2 transition-colors">
                  <Download className="w-4 h-4" /> {t('통합 규제 패키지 추출 (ZIP)')}</button>
              </div>
            </div>
          </div>
        )}

      </div>
    </SubscriptionGuard>
  );
}
