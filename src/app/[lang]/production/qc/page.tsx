'use client';

import React, { useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { CheckCircle2, XCircle, AlertTriangle, FileText, ArrowLeft, Plus } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from 'sonner';

type QCStage = 'IQC' | 'LQC' | 'OQC';
type QCStatus = 'PENDING' | 'PASS' | 'NG';

interface QCLot {
  id: string;
  item: string;
  quantity: number;
  stage: QCStage;
  status: QCStatus;
  inspector?: string;
  ngReason?: string;
}

const INITIAL_LOTS: QCLot[] = [
  { id: 'LOT-2607-001', item: '원자재: 알루미늄 코일', quantity: 500, stage: 'IQC', status: 'PENDING' },
  { id: 'LOT-2607-002', item: '반제품: 하우징 프레임', quantity: 1200, stage: 'LQC', status: 'PASS', inspector: '김품질' },
  { id: 'LOT-2607-003', item: '완제품: 산업용 태블릿', quantity: 300, stage: 'OQC', status: 'PENDING' },
  { id: 'LOT-2607-004', item: '완제품: 메인보드 어셈블리', quantity: 150, stage: 'OQC', status: 'NG', inspector: '박검사', ngReason: '납땜 오차 12건' },
];

export default function QualityControlPage() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [lots, setLots] = useState<QCLot[]>(INITIAL_LOTS);
  const [selectedLot, setSelectedLot] = useState<QCLot | null>(null);
  const [ngInput, setNgInput] = useState('');

  const totalLots = lots.length;
  const passCount = lots.filter(l => l.status === 'PASS').length;
  const ngCount = lots.filter(l => l.status === 'NG').length;
  const defectRate = totalLots > 0 ? ((ngCount / totalLots) * 100).toFixed(1) : '0.0';

  const handleVerdict = (status: QCStatus) => {
    if (!selectedLot) return;
    if (status === 'NG' && !ngInput.trim()) return toast.error(t('불량 사유를 입력하세요.'));

    setLots(prev => prev.map(l => l.id === selectedLot.id ? {
      ...l,
      status,
      inspector: appUser?.user_name || '검사자',
      ngReason: status === 'NG' ? ngInput : undefined
    } : l));

    toast.success(status === 'PASS' ? t('합격(PASS) 처리되었습니다.') : t('불량(NG) 판정이 기록되었습니다.'));
    setSelectedLot(null);
    setNgInput('');
  };

  return (
    <SubscriptionGuard moduleId="production">
      <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-6 font-jakarta">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href={`/${appUser?.company_code || 'ko'}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div>
              <h1 className="text-xl font-bold">{t('생산 품질 검사 (QC)')}</h1>
              <p className="text-xs text-neutral-400">{t('수입, 공정, 출하 품질 검사 및 불량률 통계')}</p>
            </div>
          </div>
          <span className="px-3 py-1 bg-red-500/10 text-red-500 font-bold text-xs rounded-full border border-red-500/20">{t('불량률')}: {defectRate}%</span>
        </header>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs font-bold">
          <div className="p-4 bg-white dark:bg-neutral-900 border rounded-2xl flex justify-between items-center">
            <span>{t('총 검사 로트')}</span><span className="text-base text-blue-500">{totalLots}{t('건')}</span>
          </div>
          <div className="p-4 bg-white dark:bg-neutral-900 border rounded-2xl flex justify-between items-center">
            <span>{t('합격 (PASS)')}</span><span className="text-base text-emerald-500">{passCount}{t('건')}</span>
          </div>
          <div className="p-4 bg-white dark:bg-neutral-900 border rounded-2xl flex justify-between items-center">
            <span>{t('불량 (NG)')}</span><span className="text-base text-red-500">{ngCount}{t('건')}</span>
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden divide-y divide-neutral-100 dark:divide-neutral-800 text-xs">
          {lots.map(lot => (
            <div key={lot.id} className="p-4 flex items-center justify-between gap-4">
              <div>
                <div className="font-bold flex items-center gap-2">
                  <span className="px-2 py-0.5 bg-neutral-100 dark:bg-neutral-800 rounded text-[10px] text-neutral-500">{lot.stage}</span>
                  {lot.item} ({lot.quantity}{t('개')})
                </div>
                <div className="text-[11px] text-neutral-400 mt-1">{lot.id} {lot.inspector && `| 검사자: ${lot.inspector}`} {lot.ngReason && `| 불량사유: ${lot.ngReason}`}</div>
              </div>

              <div className="flex items-center gap-2">
                {lot.status === 'PASS' && <span className="px-3 py-1 bg-emerald-500/10 text-emerald-500 font-bold rounded-lg flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" />{t('합격')}</span>}
                {lot.status === 'NG' && <span className="px-3 py-1 bg-red-500/10 text-red-500 font-bold rounded-lg flex items-center gap-1"><XCircle className="w-3.5 h-3.5" />{t('불량')}</span>}
                {lot.status === 'PENDING' && (
                  <button onClick={() => setSelectedLot(lot)} className="px-3 py-1.5 bg-blue-600 text-white font-bold rounded-lg hover:bg-blue-500">{t('판정하기')}</button>
                )}
              </div>
            </div>
          ))}
        </div>

        {selectedLot && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-sm bg-[#121318] text-white rounded-3xl border border-white/10 p-6 space-y-4 text-xs">
              <h3 className="font-bold text-sm">{t('QC 판정 입력')} - {selectedLot.id}</h3>
              <p className="text-neutral-400">{selectedLot.item} ({selectedLot.quantity}{t('개')})</p>

              <div>
                <label className="block text-neutral-400 mb-1">{t('불량 발생 시 사유 입력')}</label>
                <input type="text" value={ngInput} onChange={e => setNgInput(e.target.value)} placeholder={t('예: 치수 오차, 도장 스크래치')} className="w-full p-3 bg-neutral-900 border border-white/10 rounded-xl outline-none text-white" />
              </div>

              <div className="flex gap-2 pt-2">
                <button onClick={() => handleVerdict('PASS')} className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-500 font-bold rounded-xl">{t('합격 (PASS)')}</button>
                <button onClick={() => handleVerdict('NG')} className="flex-1 py-3 bg-red-600 hover:bg-red-500 font-bold rounded-xl">{t('불량 (NG)')}</button>
              </div>
              <button onClick={() => setSelectedLot(null)} className="w-full py-2 text-neutral-400 hover:text-white font-bold">{t('취소')}</button>
            </div>
          </div>
        )}
      </div>
    </SubscriptionGuard>
  );
}
