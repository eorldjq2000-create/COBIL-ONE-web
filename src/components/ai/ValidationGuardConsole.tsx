'use client';

import React, { useState } from 'react';
import { Bot, ShieldAlert, Cpu, CheckCircle2, Lock, Unlock, Zap, FileSpreadsheet, Send } from 'lucide-react';
import SliderLock from '@/components/common/SliderLock';
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from 'sonner';

interface AiActionProposal {
  id: string;
  type: 'PURCHASE_ORDER' | 'FINANCE_DELETE' | 'SALES_DISCOUNT';
  title: string;
  description: string;
  riskScore: number;
  data: any;
  layer2Passed: boolean;
  layer2Message: string;
}

export default function ValidationGuardConsole() {
    const { t, formatCurrency } = useLanguage();
  const [proposals, setProposals] = useState<AiActionProposal[]>([]);
  const [isSimulating, setIsSimulating] = useState(false);
  const [actionStatus, setActionStatus] = useState<Record<string, 'PENDING' | 'BLOCKED' | 'APPROVED' | 'EXECUTED'>>({});

  const simulateAiProposal = () => {
    setIsSimulating(true);
    
    setTimeout(() => {
      const newProposal: AiActionProposal = {
        id: `AIACT-${Date.now()}`,
        type: 'PURCHASE_ORDER',
        title: '긴급 원자재(IC 칩셋) 대량 발주',
        description: 'AI 수요 예측 결과, 다음 달 IC 칩셋 재고가 80% 부족할 것으로 예상됩니다. 현재 단가 하락장(Spot Price)을 포착하여 15,000,000 원 규모의 긴급 자동 발주를 진행하려 합니다.',
        riskScore: 85, // 고위험
        data: { item: 'IC-CHIPSET-A', quantity: 50000, amount: 15000000 },
        layer2Passed: true, // 예산 한도(20,000,000)는 넘지 않으므로 Layer 2는 패스
        layer2Message: '결의 예산 잔여(2,000만 원) 범위 내. 재고 Capa 허용 확인. (Layer 2 Pass)'
      };
      
      setProposals(prev => [newProposal, ...prev]);
      setActionStatus(prev => ({ ...prev, [newProposal.id]: 'PENDING' }));
      setIsSimulating(false);
    }, 1500);
  };

  const simulateBadAiProposal = () => {
    setIsSimulating(true);
    
    setTimeout(() => {
      const badProposal: AiActionProposal = {
        id: `AIACT-${Date.now()}`,
        type: 'FINANCE_DELETE',
        title: '과거 전표 일괄 삭제 포착',
        description: 'AI가 중복으로 의심되는 2025년 3분기 비용 전표 450건을 자동 색출하여 영구 삭제(Drop)를 시도합니다.',
        riskScore: 99, // 초고위험
        data: { target: 'JournalEntries', count: 450 },
        layer2Passed: false, // 감사 로그 보존 연한(5년) 위반으로 Layer 2에서 블록됨
        layer2Message: '치명적 규정 위반: 회계장부(5년 보존 의무) 위반. AI 자동 삭제 권한을 영구 차단합니다. (Layer 2 Blocked)'
      };
      
      setProposals(prev => [badProposal, ...prev]);
      setActionStatus(prev => ({ ...prev, [badProposal.id]: 'BLOCKED' }));
      setIsSimulating(false);
    }, 1000);
  };

  const executeAction = (id: string) => {
    setActionStatus(prev => ({ ...prev, [id]: 'EXECUTED' }));
    toast.success(t('[{id}] 블록체인 노드 서명 완료. 마스터 관리자의 책임 하에 트랜잭션이 안전하게 실행되었습니다.').replace('{id}', id));
  };

  return (
    <div className="w-full max-w-4xl mx-auto p-4 md:p-8">
      <div className="mb-8">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
          <ShieldAlert className="w-6 h-6 text-indigo-500" />
          {t('AI 자율 액션 거버넌스 샌드박스')}</h2>
        <p className="text-sm text-gray-500 dark:text-neutral-400 mt-2">
          {t('단순 질의응답을 넘어 AI가 스스로 트랜잭션을 발생시키려 할 때의')}<strong>{t('다중 방어막(Layer 2 & 3)')}</strong>{t('을 시뮬레이션합니다.')}</p>
      </div>

      <div className="flex gap-4 mb-8">
        <button 
          onClick={simulateAiProposal}
          disabled={isSimulating}
          className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg shadow-md font-bold transition-all disabled:opacity-50"
        >
          <Cpu className={`w-4 h-4 ${isSimulating ? 'animate-spin' : ''}`} />
          {t('AI 긴급 발주 제안 발생 (위험 스코어 85)')}</button>
        <button 
          onClick={simulateBadAiProposal}
          disabled={isSimulating}
          className="flex items-center gap-2 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg shadow-md font-bold transition-all disabled:opacity-50"
        >
          <ShieldAlert className={`w-4 h-4 ${isSimulating ? 'animate-bounce' : ''}`} />
          {t('AI 비정상 액션 발생 (규정 위반)')}</button>
      </div>

      <div className="space-y-6">
        {proposals.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 bg-gray-50 dark:bg-neutral-900/50 border border-dashed border-gray-300 dark:border-neutral-700 rounded-2xl text-gray-400">
            <Bot className="w-12 h-12 mb-4 opacity-30" />
            <p>{t('현재 AI가 제안한 액션이 없습니다.')}</p>
          </div>
        ) : (
          proposals.map(proposal => (
            <div key={proposal.id} className="bg-white dark:bg-neutral-900 rounded-2xl border border-gray-200 dark:border-neutral-800 shadow-lg overflow-hidden animate-in slide-in-from-top-4 fade-in duration-300">
              
              {/* Header */}
              <div className="flex items-center justify-between p-4 border-b border-gray-100 dark:border-neutral-800 bg-gray-50/50 dark:bg-neutral-900/50">
                <div className="flex items-center gap-3">
                  <div className={`p-2 rounded-lg ${proposal.riskScore > 90 ? 'bg-rose-100 dark:bg-rose-900/30 text-rose-600' : 'bg-amber-100 dark:bg-amber-900/30 text-amber-600'}`}>
                    {proposal.riskScore > 90 ? <AlertCircle className="w-5 h-5" /> : <Zap className="w-5 h-5" />}
                  </div>
                  <div>
                    <h3 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                      {proposal.title}
                      <span className="text-xs px-2 py-0.5 bg-gray-200 dark:bg-neutral-700 text-gray-700 dark:text-gray-300 rounded-full font-mono">
                        {proposal.id}
                      </span>
                    </h3>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-gray-500 font-bold mb-1">{t('AI 위험 스코어')}</div>
                  <div className={`text-xl font-black font-mono ${proposal.riskScore > 90 ? 'text-rose-600' : 'text-amber-500'}`}>
                    {proposal.riskScore} <span className="text-sm font-normal text-gray-400">/ 100</span>
                  </div>
                </div>
              </div>

              <div className="p-5">
                <p className="text-sm text-gray-700 dark:text-gray-300 mb-6 bg-gray-50 dark:bg-neutral-800 p-4 rounded-xl border border-gray-100 dark:border-neutral-700">
                  <strong className="text-indigo-600 dark:text-indigo-400 mr-2">AI Agent:</strong>
                  {proposal.description}
                </p>

                {/* Layer 2: Rule based Filter */}
                <div className="mb-6">
                  <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">{t('Layer 2: 비즈니스 룰 기반 가드레일')}</h4>
                  <div className={`flex items-center gap-3 p-3 rounded-lg border ${
                    proposal.layer2Passed 
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-900/10 dark:border-emerald-900/50 dark:text-emerald-400' 
                      : 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-900/10 dark:border-rose-900/50 dark:text-rose-400'
                  }`}>
                    {proposal.layer2Passed ? <CheckCircle2 className="w-5 h-5 flex-shrink-0" /> : <Lock className="w-5 h-5 flex-shrink-0" />}
                    <span className="text-sm font-bold">{proposal.layer2Message}</span>
                  </div>
                </div>

                {/* Layer 3: Human-in-the-Loop */}
                {proposal.layer2Passed && actionStatus[proposal.id] !== 'EXECUTED' && (
                  <div>
                    <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">{t('Layer 3: Human-in-the-Loop (고위험 액션)')}</h4>
                    <div className="p-4 bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-900/50 rounded-xl mb-4">
                      <p className="text-sm text-amber-800 dark:text-amber-400 font-semibold mb-1">{t('인간 승인 강제 루프 가동됨')}</p>
                      <p className="text-xs text-amber-600 dark:text-amber-500">
                        {t('위험 스코어가 50을 초과하므로 AI가 단독으로 트랜잭션을 체결할 수 없습니다. 최고 관리자의')}<strong>{t('물리적 슬라이더 잠금 해제')}</strong>{t('가 필요합니다.')}</p>
                    </div>
                    
                    <SliderLock 
                      actionText={t('밀어서 AI 트랜잭션 최종 승인')} 
                      dangerText={`결재 금액: ${formatCurrency(proposal.data.amount || 0)}. 슬라이더를 밀면 즉시 원장 DB에 반영되며 AI의 행위에 대해 관리자가 연대 책임을 집니다.`}
                      onUnlock={() => executeAction(proposal.id)}
                    />
                  </div>
                )}

                {actionStatus[proposal.id] === 'EXECUTED' && (
                  <div className="p-4 bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-200 dark:border-indigo-800 rounded-xl flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-indigo-100 dark:bg-indigo-900/50 rounded-full flex items-center justify-center">
                        <Unlock className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                      </div>
                      <div>
                        <p className="font-bold text-indigo-900 dark:text-indigo-100">{t('서명 및 체결 완료')}</p>
                        <p className="text-xs text-indigo-600 dark:text-indigo-400 mt-1">{t('Human-in-the-Loop 승인이 확인되어 ERP 백엔드에 안전하게 반영되었습니다.')}</p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// 아이콘 헬퍼
function AlertCircle(props: any) {
  return <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>;
}
