'use client';

import React, { useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, UserPlus, Database, AlertOctagon, Euro, FileText, BrainCircuit, Eye, Download, Search } from "lucide-react";
import Link from "next/link";

import { Candidate } from './types';
import { JobCreationModal } from './components/JobCreationModal';
import { SarExtractionModal } from './components/SarExtractionModal';

const INITIAL_CANDIDATES: Candidate[] = [
  { id: 'CAN-001', name: '이프론트', position: '시니어 프론트엔드', stage: 'INTERVIEW', dataRetentionDaysLeft: 365, aiScore: 92, aiDecisionLog: 'React/Next.js 생태계 경험 7년(가중치 40%), 아키텍처 설계 역량 우수(가중치 30%) 기반 긍정적 편향 없는 순수 역량 평가 도출.' },
  { id: 'CAN-002', name: '김백엔드', position: '백엔드 엔지니어', stage: 'SCREENING', dataRetentionDaysLeft: 360, aiScore: 88, aiDecisionLog: 'Spring Boot 5년(가중치 35%), MSA 전환 경험 보유. 단, 대규모 트래픽 튜닝 경험 부족으로 88점 산정.' },
  { id: 'CAN-003', name: '박기획', position: '프로덕트 매니저', stage: 'REJECTED', dataRetentionDaysLeft: 2, aiScore: 65, aiDecisionLog: 'JD(직무기술서) 상의 B2B SaaS 기획 경험 불일치. AI 편향성 심사 결과 성별/연령에 따른 감점 없음 검증 완료.' },
];

export default function RecruitingAtsPage() {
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
          {list.length === 0 && <p className="text-center text-sm text-gray-400 py-4">지원자 없음</p>}
          {list.map(cand => (
            <div key={cand.id} className="bg-white dark:bg-neutral-900 rounded-xl p-4 border border-gray-200 dark:border-neutral-800 shadow-sm cursor-pointer hover:border-indigo-300 transition-all">
              <div className="flex justify-between items-start mb-2">
                <span className="font-bold text-gray-900 dark:text-white">{cand.name}</span>
                {cand.aiScore && (
                  <span className={`text-xs font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${cand.aiScore >= 90 ? 'bg-indigo-50 text-indigo-700' : 'bg-gray-100 text-gray-600'}`}>
                    <BrainCircuit className="w-3 h-3" /> AI: {cand.aiScore}점
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-500 mb-3">{cand.position}</p>
              
              {/* GDPR 타이머 */}
              <div className="flex items-center justify-between border-t border-gray-100 dark:border-neutral-800 pt-3">
                <div className={`text-[10px] font-bold flex items-center gap-1 ${cand.dataRetentionDaysLeft <= 30 ? 'text-rose-500 animate-pulse' : 'text-emerald-600'}`}>
                  <Database className="w-3 h-3" />
                  파기까지 D-{cand.dataRetentionDaysLeft}
                </div>
                <button 
                  onClick={() => setShowSarModal(cand)}
                  className="text-[10px] bg-gray-100 hover:bg-gray-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-gray-600 dark:text-gray-300 px-2 py-1 rounded font-bold transition-colors"
                >
                  SAR 추출
                </button>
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
              <h1 className="text-3xl font-bold text-gray-900 dark:text-white">채용 칸반 & ATS</h1>
              <p className="text-sm text-gray-500 mt-1">GDPR 보존 타이머 및 EU 임금 투명성, Explainable AI 규제 완벽 대응</p>
            </div>
          </div>
          <button 
            onClick={() => setShowJobModal(true)}
            className="flex items-center gap-2 px-5 py-2.5 bg-indigo-600 text-white hover:bg-indigo-700 rounded-xl font-bold shadow-md transition-all"
          >
            <UserPlus className="w-5 h-5" /> 신규 채용 공고 개설
          </button>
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
            <h4 className="font-bold text-rose-800 dark:text-rose-400 mb-1">컴플라이언스 데몬(Daemon) 작동 중</h4>
            <p className="text-sm text-rose-600 dark:text-rose-500">
              불합격자 보존 만료일(D-0) 도달 시, 글로벌 GDPR 규정에 의거하여 <strong>인사팀의 확인 절차 없이 즉시 시스템에서 해당 이력서와 포트폴리오를 영구 암호화 파기(Shred)</strong> 합니다. (위반 시 최대 매출의 4% 과징금 리스크 차단)
            </p>
          </div>
        </div>

        {showJobModal && (
          <JobCreationModal 
            onClose={() => setShowJobModal(false)} 
            onCreate={handleCreateJob} 
          />
        )}

        {/* SAR 및 Explainable AI 검증 모달 */}
        {showSarModal && (
          <SarExtractionModal 
            candidate={showSarModal} 
            onClose={() => setShowSarModal(null)} 
            onExtract={extractSarData} 
          />
        )}

      </div>
    </SubscriptionGuard>
  );
}
