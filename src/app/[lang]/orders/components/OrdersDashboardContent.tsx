"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Package, TrendingUp, Users, Calendar, ArrowRight, Building2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { v2Fetch } from "@/lib/v2/client";
import { toast } from "sonner";
import BranchMultiSelect from "@/components/common/BranchMultiSelect";

interface TopClient { clientName: string; amount: number; }
interface OrderStats {
  totalAmount: number | null; newCount: number; newClients: number;
  pending: number; topClients: TopClient[] | null; salesHidden?: boolean;
}
interface DashboardAnalyticsResponse {
  sales?: { month_total: string; month_count: number; new_count: number };
  top_parties?: Array<{ party_id: string; party_name: string; amount: string }>;
  production?: { in_progress: number; total: number; pct: number };
  approvals?: { pending: number }; parties?: { new_this_month: number };
  sales_hidden?: boolean;
}

export default function OrdersDashboardContent({ lang }: { lang: string }) {
  const { t, formatCurrency } = useLanguage();
  const { appUser, currentViewBranchId } = useAuth();
  const [loading, setLoading] = useState(true);
  const [selectedBranches, setSelectedBranches] = useState<string[]>([]);
  const [stats, setStats] = useState<OrderStats>({
    totalAmount: 0, newCount: 0, newClients: 0, pending: 0, topClients: [],
  });

  useEffect(() => {
    let isMounted = true;
    const fetchStats = async () => {
      setLoading(true);
      try {
        const companyId = appUser?.company_code || undefined;
        const branchId = selectedBranches.length === 1 ? selectedBranches[0] : (currentViewBranchId || undefined);
        const data = await v2Fetch<DashboardAnalyticsResponse>('/api/v2/analytics/dashboard', { companyId, branchId });
        if (isMounted) {
          const isSalesHidden = Boolean(data.sales_hidden);
          setStats({
            totalAmount: isSalesHidden ? null : (data.sales?.month_total ? Number(data.sales.month_total) : 0),
            newCount: data.sales?.month_count ?? data.sales?.new_count ?? 0,
            newClients: data.parties?.new_this_month ?? 0,
            pending: data.approvals?.pending ?? 0,
            topClients: isSalesHidden ? null : (data.top_parties ?? []).map(p => ({ clientName: p.party_name, amount: Number(p.amount || 0) })),
            salesHidden: isSalesHidden,
          });
        }
      } catch {
        if (isMounted) toast.error(t("수주 대시보드 통계를 불러오지 못했습니다."));
      } finally {
        if (isMounted) setLoading(false);
      }
    };
    fetchStats();
    return () => { isMounted = false; };
  }, [appUser?.company_code, currentViewBranchId, selectedBranches]);

  const formatCount = (n: number) => new Intl.NumberFormat().format(n);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-blue-500/20 via-indigo-500/10 to-transparent p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 bg-white dark:bg-neutral-900 rounded-2xl flex items-center justify-center shadow-sm">
            <Package className="w-8 h-8 text-blue-600 dark:text-blue-400" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">{t("orders.title")}</h1>
            <p className="text-neutral-500">{t("orders.subtitle")}</p>
          </div>
        </div>
        <BranchMultiSelect value={selectedBranches} onChange={setSelectedBranches} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-4">
            <div className="w-10 h-10 bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400 rounded-xl flex items-center justify-center">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>
          <h3 className="text-sm font-medium text-neutral-500 dark:text-neutral-400 mb-1">{t("orders.totalAmount")}</h3>
          <div className="text-2xl font-bold text-neutral-900 dark:text-white">
            {loading ? "-" : (stats.salesHidden || stats.totalAmount === null ? "-" : formatCurrency(stats.totalAmount))}
          </div>
        </div>

        <div className="bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-4">
            <div className="w-10 h-10 bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400 rounded-xl flex items-center justify-center">
              <Package className="w-5 h-5" />
            </div>
          </div>
          <h3 className="text-sm font-medium text-neutral-500 dark:text-neutral-400 mb-1">{t("orders.newCount")}</h3>
          <div className="text-2xl font-bold text-neutral-900 dark:text-white">
            {loading ? "-" : `${formatCount(stats.newCount)}${t("건")}`}
          </div>
        </div>

        <div className="bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-4">
            <div className="w-10 h-10 bg-emerald-100 dark:bg-emerald-900/50 text-emerald-600 dark:text-emerald-400 rounded-xl flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
          </div>
          <h3 className="text-sm font-medium text-neutral-500 dark:text-neutral-400 mb-1">{t("orders.newClients")}</h3>
          <div className="text-2xl font-bold text-neutral-900 dark:text-white">
            {loading ? "-" : `${formatCount(stats.newClients)}${t("곳")}`}
          </div>
        </div>

        <div className="bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between mb-4">
            <div className="w-10 h-10 bg-amber-100 dark:bg-amber-900/50 text-amber-600 dark:text-amber-400 rounded-xl flex items-center justify-center">
              <Calendar className="w-5 h-5" />
            </div>
          </div>
          <h3 className="text-sm font-medium text-neutral-500 dark:text-neutral-400 mb-1">{t("orders.pending")}</h3>
          <div className="text-2xl font-bold text-neutral-900 dark:text-white">
            {loading ? "-" : `${formatCount(stats.pending)}${t("건")}`}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm p-6 flex flex-col items-center justify-center min-h-[300px]">
          {stats.newCount > 0 ? (
            <div className="w-full space-y-4 text-center">
              <div className="w-16 h-16 bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 rounded-full flex items-center justify-center mx-auto">
                <Package className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-bold text-neutral-900 dark:text-white">{t("이번 달 신규 수주 현황")}</h3>
              <p className="text-sm text-neutral-500 max-w-sm mx-auto">
                {t("총 {count}건의 수주가 성공적으로 접수되어 진행 중입니다.").replace("{count}", formatCount(stats.newCount))}
              </p>
              <Link href={`/${lang}/orders/sales-orders`} className="inline-block mt-2 px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-xl transition-colors shadow-sm shadow-indigo-600/20">
                {t("수주 전표 관리 바로가기")}
              </Link>
            </div>
          ) : (
            <>
              <div className="w-16 h-16 bg-neutral-100 dark:bg-neutral-800 rounded-full flex items-center justify-center mb-4">
                <Package className="w-8 h-8 text-neutral-400" />
              </div>
              <p className="text-neutral-500 font-medium">{t("orders.noData")}</p>
              <p className="text-neutral-400 text-sm mt-1 mb-6">{t("orders.noDataDesc")}</p>
              <Link href={`/${lang}/orders/sales-orders`} className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-medium rounded-xl transition-colors shadow-sm shadow-indigo-600/20">
                {t("orders.create")}
              </Link>
            </>
          )}
        </div>

        <div className="bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm p-6">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-lg font-bold text-neutral-900 dark:text-white">{t("orders.clientTrend")}</h3>
            <Link href={`/${lang}/orders/sales-orders`} className="text-sm font-medium text-indigo-600 hover:text-indigo-700 flex items-center gap-1">
              {t("orders.viewAll")} <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          {stats.salesHidden ? (
            <div className="flex flex-col items-center justify-center py-10">
              <p className="text-neutral-500 text-sm">{t("영업 권한이 없어 수주 금액 및 거래처 통계를 조회할 수 없습니다.")}</p>
            </div>
          ) : stats.topClients && stats.topClients.length > 0 ? (
            <div className="space-y-3">
              {stats.topClients.map((client, idx) => (
                <div key={client.clientName} className="flex items-center justify-between p-3 rounded-xl bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-100 dark:border-neutral-800">
                  <div className="flex items-center gap-3">
                    <span className="w-6 h-6 rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 text-xs font-bold flex items-center justify-center">
                      {idx + 1}
                    </span>
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200 text-sm flex items-center gap-1.5">
                      <Building2 className="w-4 h-4 text-neutral-400" />
                      {client.clientName}
                    </span>
                  </div>
                  <span className="font-bold text-sm text-neutral-900 dark:text-white">
                    {formatCurrency(client.amount)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-10">
              <p className="text-neutral-500 text-sm">{t("orders.noActivity")}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
