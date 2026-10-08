"use client";

import React, { Suspense, useState, useMemo } from "react";
import { useParams } from "next/navigation";
import { CheckCircle2, AlertCircle } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import SnapScrollContainer from "@/components/common/SnapScrollContainer";
import DetailDashboardTemplate from "@/components/common/DetailDashboardTemplate";
import { HeaderWidget, ProgressWidget, RelationWidget, AuditLogWidget } from "@/components/common/DetailWidgets";
import { toKstDateString } from "@/lib/kst";
import { useShortsItems } from "./useShortsItems";
import { useCreateShortagePr } from "./useCreateShortagePr";
import { canCreatePr } from "./shorts.logic";

function ShortsDashboardContent() {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const params = useParams();
  const lang = typeof params?.lang === "string" ? params.lang : "ko";

  const { items, loading, totalMonitoredCount } = useShortsItems({
    company_code: appUser?.company_code,
    userName: appUser?.user_name,
    formatCurrency,
    t,
  });

  const { createPr, submitting } = useCreateShortagePr({ lang });
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const selectedRows = useMemo(() => items.filter((it) => selectedIds.has(it.id)), [items, selectedIds]);
  const canCreate = canCreatePr(selectedRows);

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    setSelectedIds(selectedIds.size === items.length ? new Set() : new Set(items.map((it) => it.id)));
  };

  const handleCreatePr = async () => {
    if (!canCreate || submitting) return;
    const ok = await createPr(selectedRows, toKstDateString());
    if (ok) setSelectedIds(new Set());
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full p-8">
        <div className="p-8 bg-white dark:bg-neutral-900 rounded-2xl shadow border border-neutral-200 dark:border-neutral-800 animate-pulse text-center w-full max-w-lg">
          <div className="h-6 bg-neutral-200 dark:bg-neutral-800 rounded w-1/2 mx-auto mb-4" />
          <div className="h-4 bg-neutral-200 dark:bg-neutral-800 rounded w-3/4 mx-auto mb-2" />
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex items-center justify-center h-full p-8">
        <div className="p-8 text-center bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm max-w-md w-full space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-neutral-900 dark:text-white">{t('전체 재고 안전')}</h2>
            <p className="text-sm font-medium text-neutral-600 dark:text-neutral-300">{t('재고 부족 또는 품절 품목이 없습니다.')}</p>
            <p className="text-xs text-neutral-400 dark:text-neutral-500">{t('현재 모든 자재 및 상품의 수량이 안전 재고 이상으로 유지되고 있습니다.')}</p>
          </div>
          {totalMonitoredCount > 0 && (
            <div className="pt-2">
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                {t('총')} {new Intl.NumberFormat('ko-KR').format(totalMonitoredCount)}{t('개 품목 실시간 모니터링 중')}
              </span>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="shrink-0 flex items-center justify-between px-6 py-3 bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md border-b border-neutral-200 dark:border-neutral-800 z-30">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={toggleAll}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 transition-colors"
          >
            {selectedIds.size === items.length ? t('선택 해제') : t('전체 선택')}
          </button>
          {selectedIds.size > 0 && (
            <span className="text-xs font-bold text-blue-600 dark:text-blue-400">
              {selectedIds.size} {t('개 선택됨')}
            </span>
          )}
        </div>
        <button
          type="button"
          disabled={!canCreate || submitting}
          onClick={handleCreatePr}
          className={`px-4 py-2 text-xs font-bold rounded-xl shadow transition-all ${
            canCreate && !submitting
              ? "bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
              : "bg-neutral-200 dark:bg-neutral-800 text-neutral-400 dark:text-neutral-500 cursor-not-allowed"
          }`}
        >
          {selectedIds.size > 50 ? t('한 번에 50개까지') : t('구매요청 만들기')}
        </button>
      </div>

      <div className="flex-1 min-h-0">
        <SnapScrollContainer onSnapChange={(id: string) => console.log("Snapped to:", id)}>
          {items.map((item) => (
            <DetailDashboardTemplate key={item.id} id={item.id}>
              <div className="flex items-center justify-between p-3.5 bg-white/70 dark:bg-neutral-900/70 backdrop-blur-xl border border-neutral-200/80 dark:border-neutral-800 rounded-2xl shadow-sm mb-4">
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={selectedIds.has(item.id)}
                    onChange={() => toggleItem(item.id)}
                    className="w-5 h-5 rounded border-neutral-300 text-blue-600 focus:ring-blue-500 dark:border-neutral-700 dark:bg-neutral-800 cursor-pointer"
                  />
                  <span className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">
                    {selectedIds.has(item.id) ? t('선택됨') : t('품목 선택')}
                  </span>
                </label>
                {item.safety === null ? (
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs font-bold text-amber-700 dark:text-amber-400">
                    {t('안전재고 미설정')}
                  </span>
                ) : item.shortage !== null && item.shortage > 0 ? (
                  <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-xs font-bold text-rose-700 dark:text-rose-400">
                    {t('부족 수량')}: {item.shortage} EA
                  </span>
                ) : null}
              </div>

              <HeaderWidget title={item.title} status={item.status} assignee={item.assignee} date={item.date} />

              {item.safety === null ? (
                <div className="bg-white/60 dark:bg-neutral-900/60 backdrop-blur-xl border border-white/40 dark:border-white/5 rounded-3xl p-6 flex items-center justify-between shadow-lg shadow-neutral-200/20 dark:shadow-none">
                  <div className="flex items-center gap-2">
                    <div className="p-2 bg-amber-500/10 rounded-xl">
                      <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                    </div>
                    <span className="text-base font-bold text-neutral-800 dark:text-neutral-200 tracking-tight">
                      {t('전체 진행 상황')}
                    </span>
                  </div>
                  <span className="inline-flex items-center px-3 py-1 rounded-full bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs font-bold text-amber-700 dark:text-amber-400">
                    {t('안전재고 미설정')}
                  </span>
                </div>
              ) : (
                <ProgressWidget progress={item.progress} />
              )}

              <div className="flex flex-col md:flex-row gap-4 flex-1 min-h-0 mt-4">
                <RelationWidget items={item.relations} />
                <AuditLogWidget logs={item.logs} />
              </div>
            </DetailDashboardTemplate>
          ))}
        </SnapScrollContainer>
      </div>
    </div>
  );
}

export default function ShortsContent() {
  const { t } = useLanguage();
  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-neutral-50 dark:bg-black">
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-blue-500/20 dark:bg-blue-600/10 rounded-full blur-[100px] pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-purple-500/20 dark:bg-purple-600/10 rounded-full blur-[120px] pointer-events-none" />
      <Suspense fallback={<div className="p-8 text-center text-gray-400">{t('로딩 중...')}</div>}>
        <ShortsDashboardContent />
      </Suspense>
    </div>
  );
}
