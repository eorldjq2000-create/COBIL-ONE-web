"use client";

import React from 'react';
import { Cpu, Play, Calendar } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

/** MRP 실행 조건(제품·납기·수량) 입력 카드 */
interface Props {
  selectedProductId: string;
  setSelectedProductId: (v: string) => void;
  targetDueDate: string;
  setTargetDueDate: (v: string) => void;
  targetQty: number;
  setTargetQty: (v: number) => void;
  loading: boolean;
  onRun: () => void;
}

export default function MrpTargetForm({ selectedProductId, setSelectedProductId, targetDueDate, setTargetDueDate, targetQty, setTargetQty, loading, onRun }: Props) {
  const { t } = useLanguage();
  return (
      <div className="p-6 bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-800 rounded-2xl space-y-4 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-indigo-500/10 text-indigo-500 rounded-xl"><Cpu className="w-6 h-6" /></div>
            <div>
              <h3 className="font-bold text-sm">{t('목표 생산 수량 및 최종 납기일 설정')}</h3>
              <p className="text-xs text-slate-400">{t('지정된 납기일에 맞춰 자재별 조달 리드타임을 역산하여 발주일자를 자동 추천합니다.')}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 bg-slate-50 dark:bg-neutral-800 border border-slate-200 dark:border-neutral-700 px-3 py-1.5 rounded-xl text-xs font-semibold">
              <span>{t('제품 코드')}:</span>
              <input type="text" value={selectedProductId} onChange={(e) => setSelectedProductId(e.target.value)} placeholder={t('제품명 / 코드 검색...')} className="w-28 font-mono outline-none bg-transparent" />
            </div>
            <div className="flex items-center gap-2 bg-slate-50 dark:bg-neutral-800 border border-slate-200 dark:border-neutral-700 px-3 py-1.5 rounded-xl text-xs font-semibold">
              <Calendar className="w-4 h-4 text-neutral-400" />
              <span>{t('완제품 목표일')}:</span>
              <input type="date" value={targetDueDate} onChange={(e) => setTargetDueDate(e.target.value)} className="bg-transparent font-mono outline-none" />
            </div>
            <div className="flex items-center gap-2 bg-slate-50 dark:bg-neutral-800 border border-slate-200 dark:border-neutral-700 px-3 py-1.5 rounded-xl text-xs font-semibold">
              <span>{t('수량')}:</span>
              <input type="number" value={targetQty} onChange={(e) => setTargetQty(Number(e.target.value))} className="w-20 text-center font-bold font-mono outline-none bg-transparent" />
            </div>
            <button onClick={onRun} disabled={loading} className="py-2.5 px-5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow transition flex items-center gap-2 disabled:opacity-50">
              <Play className="w-4 h-4 fill-white" />
              {loading ? t('BOM 전개 연산 중...') : t('MRP II 전개 실행')}
            </button>
          </div>
        </div>
      </div>
  );
}
