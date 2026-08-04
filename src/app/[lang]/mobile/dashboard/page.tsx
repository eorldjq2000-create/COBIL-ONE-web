"use client";

import React, { useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Menu, Search, Bell, Settings, Home, Factory, Briefcase, Package, LayoutDashboard, FileSignature, ChevronDown } from 'lucide-react';
import Link from 'next/link';
import Image from 'next/image';
import { useParams, useRouter } from 'next/navigation';
import { useMobileDashboardStats } from '@/hooks/useMobileDashboardStats';
import KstClockWidget from '@/components/dashboard/KstClockWidget';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { doc, getDoc, collection, query, where, getDocs, limit, orderBy } from 'firebase/firestore';

export default function MobileDashboard() {
  const { t, formatCurrency } = useLanguage();
  const params = useParams();
  const lang = params?.lang || 'ko';
  
  const { value: financeVal, isLoading: finLoading } = useMobileDashboardStats('finance');
  const { value: salesVal, isLoading: salesLoading } = useMobileDashboardStats('sales');
  const { value: warehouseVal, isLoading: whLoading } = useMobileDashboardStats('warehouse');
  const { value: productionVal, isLoading: prodLoading } = useMobileDashboardStats('production');
  const { value: approvalVal, isLoading: appLoading } = useMobileDashboardStats('approval');

  const { appUser } = useAuth();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [visibleWidgets, setVisibleWidgets] = useState({
    finance: true,
    sales: true,
    warehouse: true,
    mes: true,
    approval: true,
  });
  
  const [activeProduction, setActiveProduction] = useState<{ name: string, progress: number } | null>(null);

  useEffect(() => {
    setMounted(true);
    
    const fetchDashboardData = async () => {
      if (!appUser?.uid || !appUser?.company_code) return;
      
      // Fetch widget settings
      const userRef = doc(db, "Users", appUser.uid);
      const userSnap = await getDoc(userRef);
      if (userSnap.exists() && userSnap.data().dashboard_widgets) {
        setVisibleWidgets(prev => ({ ...prev, ...userSnap.data().dashboard_widgets }));
      }
      
      // Fetch active production order
      const prodRef = collection(db, "Companies", appUser.company_code, "ProductionOrders");
      const q = query(prodRef, where("status", "==", "생산중"), orderBy("start_date", "desc"), limit(1));
      const prodSnap = await getDocs(q);
      
      if (!prodSnap.empty) {
        const pData = prodSnap.docs[0].data();
        const planned = Number(pData.planned_quantity || 1);
        const actual = Number(pData.actual_quantity || 0);
        const progress = Math.min(100, Math.round((actual / planned) * 100));
        setActiveProduction({ name: pData.order_name || pData.product_name || "생산 라인", progress });
      }
    };
    
    fetchDashboardData();
  }, [appUser?.uid, appUser?.company_code]);

  if (!mounted) return null;

  return (
    <div className="min-h-screen bg-[#F8F9FB] text-neutral-900 pb-24 font-jakarta selection:bg-blue-200">
      
      {/* Top Bar */}
      <header className="sticky top-0 z-40 bg-[#F8F9FB]/80 backdrop-blur-xl px-5 py-3 flex items-center justify-between border-b border-neutral-200/50">
        <div className="flex items-center gap-2">
          {appUser?.company_logo ? (
            <img 
              src={appUser.company_logo} 
              alt="Company Logo" 
              className="h-7 w-auto object-contain max-w-[100px]"
              onError={(e) => {
                // Fallback 1: Default logo, then Fallback 2: Text Badge
                (e.target as HTMLElement).style.display = 'none';
                const parent = (e.target as HTMLElement).parentElement;
                if (parent && !parent.querySelector('.company-text-avatar')) {
                  const avatar = document.createElement('span');
                  avatar.className = 'company-text-avatar px-2 py-1 bg-blue-100 text-blue-800 text-xs font-black rounded-lg';
                  avatar.innerText = appUser?.company_name || 'COBIL-ONE';
                  parent.appendChild(avatar);
                }
              }}
            />
          ) : (
            <span className="px-2.5 py-1 bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-xs font-black rounded-lg shadow-sm">
              {appUser?.company_name || 'COBIL-ONE'}
            </span>
          )}
        </div>

        <h1 className="text-lg font-black tracking-tight text-neutral-900">COBIL-ONE</h1>
        <div className="w-8" />
      </header>

      <main className="p-5 space-y-6">
        
        {/* Header Area */}
        <section className="flex justify-between items-end">
          <div>
            <div className="text-xs font-bold text-neutral-400 tracking-widest mb-1">DASHBOARD</div>
            <h2 className="text-2xl font-black text-neutral-900">{t('경영자 리포트')}</h2>
          </div>
          <button className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-neutral-200 shadow-sm rounded-full text-xs font-bold text-neutral-700 hover:bg-neutral-50 transition-colors">
            {t('본사 (Headquarters)')} <ChevronDown className="w-3.5 h-3.5" />
          </button>
        </section>

        {/* KST Clock Widget */}
        <section>
          <KstClockWidget />
        </section>

        {/* Hero Card: 스마트 회계 & 세무 */}
        <section>
          <div className="relative overflow-hidden rounded-3xl p-6 border border-white/60 shadow-[0_8px_30px_rgb(0,0,0,0.04)] bg-white/70 backdrop-blur-2xl">
            <div className="absolute top-0 right-0 p-6 opacity-10">
              <Briefcase className="w-24 h-24 text-blue-600" />
            </div>
            <div className="relative z-10 flex flex-col gap-1">
              <div className="flex items-center gap-2 mb-2">
                <div className="p-1.5 bg-blue-50 rounded-xl">
                  <Briefcase className="w-5 h-5 text-blue-600" />
                </div>
                <span className="font-bold text-sm text-neutral-600">{t('스마트 회계 & 세무')}</span>
              </div>
              <div className="text-neutral-500 text-xs font-medium">{t('당월 누적 매출액')}</div>
              <div className="font-black text-3xl text-neutral-900 tracking-tight mt-1">
                {finLoading ? '...' : financeVal}
              </div>
            </div>
          </div>
        </section>

        {/* Grid Cards */}
        <section className="grid grid-cols-2 gap-4">
          {/* 1. 스마트 영업 & 수주 */}
          {visibleWidgets.sales && (
            <div className="rounded-3xl p-5 border border-white/60 shadow-[0_4px_20px_rgb(0,0,0,0.03)] bg-white/60 backdrop-blur-xl flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-emerald-50 rounded-xl">
                  <LayoutDashboard className="w-4 h-4 text-emerald-600" />
                </div>
                <span className="font-bold text-xs text-neutral-600">{t('스마트 영업 & 수주')}</span>
              </div>
              <div>
                <div className="text-[10px] text-neutral-400 font-medium mb-0.5">{t('신규 수주 (당월)')}</div>
                <div className="font-extrabold text-lg text-neutral-900">{salesLoading ? '...' : salesVal}{salesVal !== '—' && !salesLoading && t('건')}</div>
              </div>
            </div>
          )}

          {/* 2. 스마트 창고 & 재고 */}
          {visibleWidgets.warehouse && (
            <div className="rounded-3xl p-5 border border-white/60 shadow-[0_4px_20px_rgb(0,0,0,0.03)] bg-white/60 backdrop-blur-xl flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-orange-50 rounded-xl">
                  <Package className="w-4 h-4 text-orange-600" />
                </div>
                <span className="font-bold text-xs text-neutral-600">{t('스마트 창고 & 재고')}</span>
              </div>
              <div>
                <div className="text-[10px] text-neutral-400 font-medium mb-0.5">{t('부족 자재 알림')}</div>
                <div className="font-extrabold text-lg text-red-500">{whLoading ? '...' : warehouseVal}{warehouseVal !== '—' && !whLoading && t('건')}</div>
              </div>
            </div>
          )}

          {/* 3. MES 생산 & BOM */}
          {visibleWidgets.mes && (
            <div className="rounded-3xl p-5 border border-white/60 shadow-[0_4px_20px_rgb(0,0,0,0.03)] bg-white/60 backdrop-blur-xl flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-purple-50 rounded-xl">
                  <Factory className="w-4 h-4 text-purple-600" />
                </div>
                <span className="font-bold text-xs text-neutral-600">{t('MES 생산 & BOM')}</span>
              </div>
              <div>
                <div className="text-[10px] text-neutral-400 font-medium mb-0.5">{t('금일 목표 달성률')}</div>
                <div className="font-extrabold text-lg text-neutral-900">{prodLoading ? '...' : productionVal}</div>
              </div>
            </div>
          )}

          {/* 4. 스마트 결재 라인 */}
          {visibleWidgets.approval && (
            <div className="rounded-3xl p-5 border border-white/60 shadow-[0_4px_20px_rgb(0,0,0,0.03)] bg-white/60 backdrop-blur-xl flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-indigo-50 rounded-xl">
                  <FileSignature className="w-4 h-4 text-indigo-600" />
                </div>
                <span className="font-bold text-xs text-neutral-600">{t('스마트 결재 라인')}</span>
              </div>
              <div>
                <div className="text-[10px] text-neutral-400 font-medium mb-0.5">{t('승인 대기 문서')}</div>
                <div className="font-extrabold text-lg text-indigo-600">{appLoading ? '...' : approvalVal}{approvalVal !== '—' && !appLoading && t('건')}</div>
              </div>
            </div>
          )}
        </section>

        {/* Real-time Production Status */}
        {activeProduction && visibleWidgets.mes && (
          <section className="rounded-3xl overflow-hidden border border-white/60 shadow-[0_8px_30px_rgb(0,0,0,0.04)] bg-white/70 backdrop-blur-2xl">
            <div className="p-5 border-b border-neutral-100">
              <div className="flex justify-between items-center mb-1">
                <h3 className="font-bold text-sm text-neutral-800">{t('실시간 생산 현황')}</h3>
                <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">Operating</span>
              </div>
              <div className="text-xs text-neutral-400">{activeProduction.name}</div>
            </div>
            <div className="relative h-32 w-full bg-neutral-100">
              <div className="absolute inset-0 opacity-20 bg-[radial-gradient(#e5e7eb_1px,transparent_1px)] [background-size:16px_16px]"></div>
              <div className="absolute inset-0 flex items-center justify-center">
                 <Factory className="w-12 h-12 text-neutral-300" />
              </div>
            </div>
            <div className="p-5">
              <div className="flex justify-between text-xs font-bold mb-2">
                <span className="text-neutral-500">{t('진행률')}</span>
                <span className="text-neutral-900">{activeProduction.progress}%</span>
              </div>
              <div className="h-2 w-full bg-neutral-100 rounded-full overflow-hidden">
                <div className="h-full bg-neutral-900 rounded-full transition-all duration-1000" style={{ width: `${activeProduction.progress}%` }}></div>
              </div>
            </div>
          </section>
        )}

        {/* Bottom Content Section (Customize) */}
        <section className="rounded-3xl p-6 border border-white/60 shadow-[0_8px_30px_rgb(0,0,0,0.03)] bg-white/50 backdrop-blur-2xl flex flex-col items-center justify-center text-center gap-3">
          <p className="text-sm font-bold text-neutral-600">
            {t('설정에서 넣고싶은 경영자리포트를 세팅해보세요')}
          </p>
          <button 
            onClick={() => {
              router.push(`/${lang}/mobile/settings`);
            }}
            className="text-blue-600 hover:text-blue-700 font-bold text-xs underline underline-offset-4 decoration-blue-200 transition-colors"
          >
            {t('상세 설정 바로가기')}
          </button>
        </section>

      </main>

    </div>
  );
}
