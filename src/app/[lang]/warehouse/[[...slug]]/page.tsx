'use client';

import { redirect } from 'next/navigation';
import React, { useState, use } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, ArrowRightLeft } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from 'sonner';
import ClientsContent from '@/components/warehouse/ClientsContent';
import BranchTransferContent from '@/components/warehouse/BranchTransferContent';
import TransactionsContent from '@/components/warehouse/TransactionsContent';

interface WarehouseBin {
  id: string;
  binCode: string;
  itemName: string;
  currentQty: number;
  maxCapacity: number;
}

const INITIAL_BINS: WarehouseBin[] = [
  { id: 'BIN-01', binCode: 'A-01 (자재 1렉)', itemName: '알루미늄 프레임', currentQty: 450, maxCapacity: 500 },
  { id: 'BIN-02', binCode: 'A-02 (자재 2렉)', itemName: '알루미늄 프레임', currentQty: 100, maxCapacity: 500 },
  { id: 'BIN-03', binCode: 'B-01 (완제품 랙)', itemName: '산업용 태블릿', currentQty: 200, maxCapacity: 300 },
];

interface DynamicWarehousePageProps {
  params: Promise<{
    lang: string;
    slug?: string[];
  }>;
}

export default function DynamicWarehousePage({ params }: DynamicWarehousePageProps) {
  const resolvedParams = use(params);
  const slug = resolvedParams.slug || [];
  const activeSubRoute = slug[0] || '';

  // 0. 재고 대시보드 리다이렉트 (/warehouse 또는 /warehouse/dashboard)
  if (!activeSubRoute || activeSubRoute === 'dashboard') {
    redirect(`/${resolvedParams.lang || 'ko'}/dashboard?tab=inventory`);
  }

  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [bins, setBins] = useState<WarehouseBin[]>(INITIAL_BINS);
  const [transferModal, setTransferModal] = useState<{ sourceBin: WarehouseBin; targetBinId: string; qty: number } | null>(null);

  // 1. 거래처 관리 동적 라우팅 연동 (/warehouse/clients)
  if (activeSubRoute === 'clients') {
    return (
      <SubscriptionGuard moduleId="scm">
        <ClientsContent />
      </SubscriptionGuard>
    );
  }

  // 2. 지점 간 재고이동 동적 라우팅 연동 (/warehouse/branch-transfer)
  if (activeSubRoute === 'branch-transfer') {
    return (
      <SubscriptionGuard moduleId="scm">
        <BranchTransferContent />
      </SubscriptionGuard>
    );
  }

  // 3. 입출고 및 거래 내역 동적 라우팅 연동 (/warehouse/transactions)
  if (activeSubRoute === 'transactions') {
    return (
      <SubscriptionGuard moduleId="scm">
        <TransactionsContent />
      </SubscriptionGuard>
    );
  }

  // 4. 기본: 동적 창고 구역(Bin) 및 재고 이동 뷰
  const handleExecuteAtomicTransfer = () => {
    if (!transferModal) return;
    const { sourceBin, targetBinId, qty } = transferModal;
    const targetBin = bins.find(b => b.id === targetBinId);

    if (!targetBin) return toast.error(t('대상 창고 구역이 존재하지 않습니다.'));

    if (targetBin.currentQty + qty > targetBin.maxCapacity) {
      return toast.error(t(`[수용한도 초과 경고] 대상 구역 ${targetBin.binCode}의 최대 수용량(${targetBin.maxCapacity}개)을 초과합니다.`));
    }

    setBins(prev => prev.map(b => {
      if (b.id === sourceBin.id) return { ...b, currentQty: b.currentQty - qty };
      if (b.id === targetBin.id) return { ...b, currentQty: b.currentQty + qty };
      return b;
    }));

    toast.success(t(`[${sourceBin.binCode} ➔ ${targetBin.binCode}] ${qty}개 재고가 원자적 트랜잭션으로 이동되었습니다.`));
    setTransferModal(null);
  };

  return (
    <SubscriptionGuard moduleId="scm">
      <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-6 font-jakarta">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href={`/${appUser?.company_code || 'ko'}/dashboard`} prefetch={false} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div>
              <h1 className="text-xl font-bold">{t('동적 창고 구역(Bin) & 원자적 재고 이동')}</h1>
              <p className="text-xs text-neutral-400">{t('창고 구역별 수용한도 가드 및 원자적 재고 이동 트랜잭션')}</p>
            </div>
          </div>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs font-bold">
          {bins.map(b => {
            const pct = Math.round((b.currentQty / b.maxCapacity) * 100);
            return (
              <div key={b.id} className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-3 shadow-sm">
                <div className="flex justify-between items-center">
                  <span className="px-2 py-0.5 bg-blue-500/10 text-blue-500 rounded text-[10px]">{b.binCode}</span>
                  <span className={`text-[11px] ${pct >= 90 ? 'text-red-500' : 'text-neutral-400'}`}>{t('적재율')}: {pct}%</span>
                </div>
                <div>
                  <div className="text-sm font-bold">{b.itemName}</div>
                  <div className="text-neutral-400 text-[11px] mt-0.5">{b.currentQty} / {b.maxCapacity} {t('개')}</div>
                </div>
                <div className="w-full h-2 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                  <div className={`h-full transition-all duration-500 ${pct >= 90 ? 'bg-red-500' : 'bg-blue-500'}`} style={{ width: `${pct}%` }} />
                </div>
                <button onClick={() => setTransferModal({ sourceBin: b, targetBinId: bins.find(x => x.id !== b.id)?.id || '', qty: 50 })} className="w-full py-2 bg-neutral-100 dark:bg-neutral-800 hover:bg-blue-600 hover:text-white rounded-xl text-center transition-all flex items-center justify-center gap-1">
                  <ArrowRightLeft className="w-3.5 h-3.5" />{t('구역 간 재고 이동')}
                </button>
              </div>
            );
          })}
        </div>

        {transferModal && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-sm bg-[#121318] text-white rounded-3xl border border-white/10 p-6 space-y-4 text-xs shadow-2xl">
              <h3 className="font-bold text-sm">{transferModal.sourceBin.binCode} ➔ {t('재고 이동')}</h3>
              <div>
                <label className="text-neutral-400 block mb-1">{t('이동 수량')}</label>
                <input type="number" value={transferModal.qty} onChange={e => setTransferModal({ ...transferModal, qty: Number(e.target.value) || 0 })} className="w-full p-3 bg-neutral-900 border border-white/10 rounded-xl outline-none text-white font-bold" />
              </div>
              <div className="flex gap-2">
                <button onClick={() => setTransferModal(null)} className="flex-1 py-2.5 bg-neutral-800 rounded-xl font-bold">{t('취소')}</button>
                <button onClick={handleExecuteAtomicTransfer} className="flex-1 py-2.5 bg-blue-600 rounded-xl font-bold">{t('확인')}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </SubscriptionGuard>
  );
}
