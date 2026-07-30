'use client';

import React, { useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, CheckCircle2, XCircle, AlertTriangle, FileText, Download, ShieldBan, History, Play } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";

type QCStage = 'IQC' | 'LQC' | 'OQC'; // 수입검사, 공정검사, 출하검사
type QCStatus = 'PENDING' | 'PASS' | 'NG' | 'CANCELED_NG';

interface QCLot {
  id: string;
  item: string;
  quantity: number;
  stage: QCStage;
  status: QCStatus;
  inspector?: string;
  ngReason?: string;
  history: string[]; // WORM 감사 로그용
}

const INITIAL_LOTS: QCLot[] = [
  { id: 'LOT-2607-001', item: '원자재: 알루미늄 코일', quantity: 500, stage: 'IQC', status: 'PENDING', history: ['[IQC] 대기열 등록'] },
  { id: 'LOT-2607-002', item: '반제품: 하우징 프레임', quantity: 1200, stage: 'LQC', status: 'PENDING', history: ['[LQC] 공정 검사 대기'] },
  { id: 'LOT-2607-003', item: '완제품: 산업용 태블릿', quantity: 300, stage: 'OQC', status: 'PENDING', history: ['[OQC] 출하 전 검사 대기'] },
  { id: 'LOT-2607-004', item: '완제품: 메인보드 어셈블리', quantity: 150, stage: 'OQC', status: 'NG', inspector: '김품질', ngReason: '납땜 불량 12건 발견', history: ['[OQC] 대기열 등록', '[OQC] NG 판정 (납땜 불량)'] },
];

export default function QualityControlPage() {
    const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const [lots, setLots] = useState<QCLot[]>(INITIAL_LOTS);
  const [showCoaModal, setShowCoaModal] = useState<string | null>(null);

  // WORM(Write Once Read Many) 원칙: 기존 NG 기록을 지우지 않고 취소 전표를 추가함
  const cancelNgVerdict = (id: string) => {
    const reason = prompt("불량(NG) 판정을 취소하려는 사유를 입력하세요 (WORM 감사로그에 영구 기록됩니다):");
    if (!reason) return;

    setLots(prev => prev.map(lot => {
      if (lot.id === id) {
        return {
          ...lot,
          status: 'CANCELED_NG',
          history: [...lot.history, `[WORM 로그] NG 판정 강제 취소됨. 사유: ${reason} (작업자: ${appUser?.user_name || '관리자'})`]
        };
      }
      return lot;
    }));
    
    alert("불량 조작 방지 WORM 규정에 따라, 기존 NG 기록은 삭제되지 않고 '취소 이력'으로 덧씌워집니다.");
  };

  const passLot = (id: string) => {
    setLots(prev => prev.map(lot => {
      if (lot.id === id) {
        return {
          ...lot,
          status: 'PASS',
          inspector: appUser?.user_name || '검사자',
          history: [...lot.history, `[${lot.stage}] 합격(PASS) 판정`]
        };
      }
      return lot;
    }));
  };

  const failLot = (id: string) => {
    const reason = prompt("불량(NG) 사유를 입력하세요:");
    if (!reason) return;

    setLots(prev => prev.map(lot => {
      if (lot.id === id) {
        return {
          ...lot,
          status: 'NG',
          inspector: appUser?.user_name || '검사자',
          ngReason: reason,
          history: [...lot.history, `[${lot.stage}] 불량(NG) 판정 - 사유: ${reason}`]
        };
      }
      return lot;
    }));
  };

  const renderColumn = (stage: QCStage, title: string) => {
    const columnLots = lots.filter(l => l.stage === stage);
    
    return (
      <div className="bg-gray-50 dark:bg-neutral-800/50 rounded-2xl p-4 min-h-[600px] border border-gray-200 dark:border-neutral-800 flex flex-col">
        <h3 className="font-bold text-gray-800 dark:text-gray-200 mb-4 px-2 flex items-center justify-between">
          <span>{title}</span>
          <span className="bg-white dark:bg-neutral-800 text-xs px-2 py-1 rounded-full border border-gray-200 dark:border-neutral-700">
            {columnLots.length}{t('건')}</span>
        </h3>
        
        <div className="space-y-4 flex-1">
          {columnLots.length === 0 ? (
            <div className="text-center text-gray-400 dark:text-neutral-500 py-8 text-sm">{t('대기 중인 검사가 없습니다')}</div>
          ) : (
            columnLots.map(lot => (
              <div key={lot.id} className={`bg-white dark:bg-neutral-900 rounded-xl p-4 border shadow-sm ${
                lot.status === 'NG' ? 'border-rose-300 dark:border-rose-800/50' :
                lot.status === 'CANCELED_NG' ? 'border-amber-300 dark:border-amber-800/50' :
                lot.status === 'PASS' ? 'border-emerald-200 dark:border-emerald-900/50' :
                'border-gray-200 dark:border-neutral-800'
              }`}>
                <div className="flex justify-between items-start mb-2">
                  <span className="text-xs font-mono font-bold text-gray-500">{lot.id}</span>
                  {lot.status === 'PASS' && <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">PASS</span>}
                  {lot.status === 'NG' && <span className="text-xs font-bold text-rose-600 bg-rose-50 px-2 py-0.5 rounded-full animate-pulse">{t('NG (불량)')}</span>}
                  {lot.status === 'CANCELED_NG' && <span className="text-xs font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full">{t('NG 취소됨')}</span>}
                  {lot.status === 'PENDING' && <span className="text-xs font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-full">{t('검사 대기')}</span>}
                </div>
                
                <p className="font-bold text-gray-900 dark:text-white mb-1">{lot.item}</p>
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">{t('수량:')}{lot.quantity.toLocaleString()} {t('개')}</p>

                {lot.status === 'NG' && (
                  <div className="mb-4 p-3 bg-rose-50 dark:bg-rose-900/10 rounded-lg text-sm border border-rose-100 dark:border-rose-900/30">
                    <p className="text-rose-800 dark:text-rose-400 font-bold mb-1 flex items-center gap-1">
                      <AlertTriangle className="w-4 h-4" /> {t('사유:')}{lot.ngReason}
                    </p>
                    <button 
                      onClick={() => cancelNgVerdict(lot.id)}
                      className="mt-2 text-xs font-bold text-rose-600 hover:text-rose-800 underline flex items-center gap-1"
                    >
                      <ShieldBan className="w-3 h-3" /> {t('불량 판정 임의 취소 (WORM 경고)')}</button>
                  </div>
                )}

                {/* Audit History (WORM) */}
                <div className="mb-4">
                  <p className="text-xs font-bold text-gray-400 mb-1 flex items-center gap-1"><History className="w-3 h-3" /> {t('WORM 감사 로그')}</p>
                  <div className="max-h-24 overflow-y-auto custom-scrollbar text-[11px] text-gray-500 bg-gray-50 dark:bg-neutral-900/50 p-2 rounded border border-gray-100 dark:border-neutral-800 space-y-1">
                    {lot.history.map((log, idx) => (
                      <p key={idx} className={log.includes('WORM') || log.includes('NG') ? 'text-rose-500 font-semibold' : ''}>• {log}</p>
                    ))}
                  </div>
                </div>

                <div className="flex gap-2">
                  {(lot.status === 'PENDING' || lot.status === 'CANCELED_NG') && (
                    <>
                      <button onClick={() => passLot(lot.id)} className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-bold flex items-center justify-center gap-1 transition-colors">
                        <CheckCircle2 className="w-4 h-4" /> {t('합격')}</button>
                      <button onClick={() => failLot(lot.id)} className="flex-1 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-sm font-bold flex items-center justify-center gap-1 transition-colors">
                        <XCircle className="w-4 h-4" /> {t('불량')}</button>
                    </>
                  )}
                  {lot.status === 'PASS' && lot.stage === 'OQC' && (
                    <button onClick={() => setShowCoaModal(lot.id)} className="w-full py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-bold flex items-center justify-center gap-1 transition-colors">
                      <FileText className="w-4 h-4" /> {t('COA (성적서) 발행')}</button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  };

  return (
    <SubscriptionGuard moduleId="production">
      <div className="p-8 max-w-7xl mx-auto">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div className="flex items-center gap-4">
            <Link href="/production" className="p-2 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-full transition">
              <ArrowLeft className="w-6 h-6 text-gray-500" />
            </Link>
            <div>
              <h1 className="text-3xl font-bold text-gray-900 dark:text-white">{t('품질 검사 (Quality Control)')}</h1>
              <p className="text-sm text-gray-500 mt-1">{t('불량률 조작 방지 WORM 아키텍처 및 다단계 칸반 보드')}</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {renderColumn('IQC', '수입 검사 (IQC)')}
          {renderColumn('LQC', '공정 검사 (LQC)')}
          {renderColumn('OQC', '출하 검사 (OQC)')}
        </div>

        {/* COA Modal */}
        {showCoaModal && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in">
            <div className="bg-white dark:bg-neutral-900 rounded-2xl p-8 max-w-2xl w-full shadow-2xl relative">
              <button onClick={() => setShowCoaModal(null)} className="absolute top-4 right-4 text-gray-400 hover:text-gray-600">
                <XCircle className="w-6 h-6" />
              </button>
              
              <div className="text-center mb-8 border-b-2 border-gray-900 dark:border-white pb-6">
                <h2 className="text-3xl font-serif font-black tracking-widest text-gray-900 dark:text-white">CERTIFICATE OF ANALYSIS</h2>
                <p className="text-gray-500 mt-2 font-mono">{t('품질 검사 성적서 (COA)')}</p>
              </div>

              <div className="space-y-4 font-mono text-sm text-gray-800 dark:text-gray-200 mb-8">
                <div className="flex justify-between border-b border-gray-200 dark:border-neutral-800 py-2">
                  <span className="font-bold">Lot Number:</span>
                  <span>{showCoaModal}</span>
                </div>
                <div className="flex justify-between border-b border-gray-200 dark:border-neutral-800 py-2">
                  <span className="font-bold">Product Item:</span>
                  <span>{lots.find(l => l.id === showCoaModal)?.item}</span>
                </div>
                <div className="flex justify-between border-b border-gray-200 dark:border-neutral-800 py-2">
                  <span className="font-bold">Inspection Date:</span>
                  <span>{new Date().toLocaleDateString()}</span>
                </div>
                <div className="flex justify-between border-b border-gray-200 dark:border-neutral-800 py-2">
                  <span className="font-bold">Final Verdict:</span>
                  <span className="text-emerald-600 font-bold text-lg">{t('PASSED (합격)')}</span>
                </div>
              </div>

              <div className="flex justify-end pt-4 border-t border-gray-100 dark:border-neutral-800">
                <button onClick={() => { alert('PDF 다운로드가 시작되었습니다.'); setShowCoaModal(null); }} className="flex items-center gap-2 px-6 py-3 bg-gray-900 dark:bg-white text-white dark:text-gray-900 rounded-xl font-bold hover:scale-105 transition-transform shadow-lg">
                  <Download className="w-5 h-5" /> {t('PDF 성적서 다운로드')}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </SubscriptionGuard>
  );
}
