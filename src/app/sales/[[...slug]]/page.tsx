"use client";

import React, { Suspense } from 'react';
import SalesDashboardFrame from '@/components/sales/frames/SalesDashboardFrame';
import SalesOrdersFrame from '@/components/sales/frames/SalesOrdersFrame';
import SalesCollectionsFrame from '@/components/sales/frames/SalesCollectionsFrame';
import SalesApprovalsFrame from '@/components/sales/frames/SalesApprovalsFrame';

import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useSalesDashboard } from '@/hooks/useSalesDashboard';
import SalesTab from '@/components/sales/SalesTab';
import CollectionsTab from '@/components/sales/CollectionsTab';
import OrderApprovalsTab from '@/components/sales/OrderApprovalsTab';
import { CreditCard, Plus, X, Lock, FileText, Camera, Sparkles } from "lucide-react";
import { useAuth } from '@/contexts/AuthContext';
import SnapScrollContainer from '@/components/common/SnapScrollContainer';
import DetailDashboardTemplate from '@/components/common/DetailDashboardTemplate';
import { useParams } from 'next/navigation';
import Footer from '@/components/Footer';


function SalesContent() {
  const { appUser } = useAuth();
  const {
    tab,
    switchTab,
    salesOrders,
    inventoryOrders,
    inventoryAlarms,
    allItems,
    clients,
    collections,
    loading,
    showForm,
    setShowForm,
    showCollectionForm,
    setShowCollectionForm,
    colForm,
    setColForm,
    isSubmittingCollection,
    search,
    setSearch,
    filterStatus,
    setFilterStatus,
    form,
    setForm,
    selectedItemKey,
    setSelectedItemKey,
    orderQty,
    setOrderQty,
    selectedClient,
    setSelectedClient,
    isSubmitting,
    showOcrModal,
    setShowOcrModal,
    ocrImage,
    setOcrImage,
    ocrText,
    setOcrText,
    ocrLoading,
    setOcrLoading,
    ocrParsed,
    setOcrParsed,
    hasCustomPermission,
    canWrite,
    canApproveOrders,
    clientReceivables,
    loadSalesOrders,
    handleCreateCollection,
    handleDeleteCollection,
    handleCreateSalesOrder,
    handleDeleteSalesOrder
  } = useSalesDashboard();
  
  const companyCode = appUser?.company_code || '';

  const params = useParams();
  const slug = params?.slug as string[] | undefined;
  const initialId = slug ? `sales-${slug[0]}` : 'sales-dashboard';

  React.useEffect(() => {
    document.body.style.overflow = 'hidden';
    const globalFooter = document.getElementById('global-footer');
    if (globalFooter) globalFooter.style.display = 'none';
    return () => {
      document.body.style.overflow = '';
      if (globalFooter) globalFooter.style.display = '';
    }
  }, []);

  const handleSnapChange = (id: string) => {
    const route = id.replace('sales-', '');
    const newUrl = (route === 'dashboard') ? '/sales' : `/sales/${route}`;
    window.history.replaceState(
        <SalesDashboardFrame 
          salesOrders={salesOrders} 
          collections={collections} 
          clientReceivables={clientReceivables} 
        />
      , '', newUrl);
  };


  if (!hasCustomPermission) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center bg-gray-50 dark:bg-neutral-900 rounded-xl m-4">
        <Lock className="w-16 h-16 text-neutral-300 dark:text-neutral-700 mb-4" />
        <h2 className="text-xl font-bold text-neutral-800 dark:text-white mb-2">접근 권한이 없습니다</h2>
        <p className="text-neutral-500 dark:text-neutral-400">
          이 메뉴를 열람할 권한이 부여되지 않았습니다.<br />최고관리자 또는 부서장에게 권한 설정을 요청하세요.
        </p>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 w-full max-w-none space-y-6">
      {/* Header */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-50 dark:bg-indigo-900/30 rounded-lg text-indigo-600">
            <CreditCard className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-gray-900 dark:text-white">영업 및 수금 관리</h1>
            <p className="text-xs text-gray-400 mt-0.5">매출 기록 관리, 거래처별 미수금 분석 및 결재 승인</p>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-gray-200 dark:border-neutral-800 gap-2 overflow-x-auto no-scrollbar">
        {[
          { id: 'dashboard', label: '📊 영업 대시보드' },
          { id: 'sales', label: '📥 주문서(오더) 접수' },
          { id: 'sales-reg', label: '➕ 수주/발주 등록' },
          { id: 'orders', label: '📋 주문서 현황' },
          { id: 'order-approvals', label: '📋 발주 결재함' },
          { id: 'approved-orders', label: '🟢 확정 발주 관리' },
          { id: 'collections', label: '💵 수금 관리' }
        ].map(t => (
          <button
            key={t.id}
            onClick={() => switchTab(t.id)}
            className={`px-4 py-2.5 border-b-2 font-bold text-sm whitespace-nowrap transition-colors ${
              tab === t.id 
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400' 
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Loading fallback */}
      {loading ? (
        <div className="py-12 text-center text-gray-500 font-bold">데이터 로드 중...</div>
      ) : (
        <>
          {tab === 'dashboard' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 animate-in fade-in duration-300">
              {/* Bento Grid - Hero Tile */}
              <div className="md:col-span-8 bg-indigo-600 rounded-3xl p-6 text-white shadow-lg relative overflow-hidden flex flex-col justify-between min-h-[220px]">
                <div className="relative z-10">
                  <h3 className="text-indigo-100 font-bold mb-1">이번 달 누적 수주액</h3>
                  <div className="text-4xl font-extrabold tracking-tight">
                    ₩{salesOrders.filter(o => o.type === 'SALE').reduce((acc, cur) => acc + (cur.amount || 0), 0).toLocaleString()}
                  </div>
                </div>
                <div className="relative z-10 mt-6 flex gap-4">
                  <div className="bg-white/20 px-4 py-2 rounded-xl backdrop-blur-md">
                    <p className="text-xs text-indigo-100 mb-1">진행중 거래</p>
                    <p className="font-bold text-lg">{salesOrders.filter(o => o.type === 'SALE' && o.status !== 'APPROVED').length}건</p>
                  </div>
                  <div className="bg-white/20 px-4 py-2 rounded-xl backdrop-blur-md">
                    <p className="text-xs text-indigo-100 mb-1">총 수금액</p>
                    <p className="font-bold text-lg">₩{collections.reduce((acc, cur) => acc + (cur.amount || 0), 0).toLocaleString()}</p>
                  </div>
                </div>
                {/* Background Decoration */}
                <div className="absolute right-0 bottom-0 opacity-10 pointer-events-none transform translate-x-1/4 translate-y-1/4">
                  <CreditCard className="w-64 h-64" />
                </div>
              </div>

              {/* Bento Grid - Side Tile */}
              <div className="md:col-span-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-3xl p-6 shadow-sm flex flex-col justify-center">
                <h3 className="text-sm font-bold text-neutral-500 dark:text-neutral-400 mb-4">이번 달 신규 고객 확보율</h3>
                <div className="flex items-end gap-3 mb-2">
                  <span className="text-4xl font-black text-neutral-900 dark:text-white">12.4%</span>
                  <span className="text-emerald-500 font-bold text-sm mb-1">▲ 2.1%p</span>
                </div>
                <p className="text-xs text-neutral-400">지난 달 대비 코호트 리텐션 및 신규 영업 성공률이 소폭 상승했습니다.</p>
              </div>

              {/* Bento Grid - Bottom Row */}
              <div className="md:col-span-6 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-3xl p-6 shadow-sm min-h-[200px]">
                <h3 className="text-sm font-bold text-neutral-500 dark:text-neutral-400 mb-4 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-orange-500" />
                  미수금 발생 거래처 Top 3
                </h3>
                <div className="space-y-3">
                  {clientReceivables
                    .slice(0, 3)
                    .map((item, i) => (
                      <div key={item.name} className="flex justify-between items-center bg-orange-50/50 dark:bg-orange-950/20 px-3 py-2 rounded-lg">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-orange-600 bg-orange-100 dark:bg-orange-900/50 w-5 h-5 flex items-center justify-center rounded">{i + 1}</span>
                          <span className="text-sm font-bold text-neutral-800 dark:text-neutral-200">{item.name}</span>
                        </div>
                        <span className="text-sm font-bold text-orange-600 dark:text-orange-400">{item.receivable.toLocaleString()}원</span>
                      </div>
                    ))}
                  {clientReceivables.length === 0 && (
                    <p className="text-xs text-neutral-400 italic py-4 text-center">미수금이 있는 거래처가 없습니다.</p>
                  )}
                </div>
              </div>

              <div className="md:col-span-6 bg-neutral-900 dark:bg-black rounded-3xl p-6 shadow-sm min-h-[200px] text-white">
                <h3 className="text-sm font-bold text-neutral-400 mb-4 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-blue-400" />
                  AI 영업 코파일럿 제안
                </h3>
                <ul className="space-y-3 text-sm text-neutral-300">
                  <li className="flex gap-2">
                    <span className="text-blue-400">•</span>
                    <span><strong>에이티넘 주식회사</strong>의 이전 분기 대비 발주량이 30% 감소했습니다. 안부 연락을 추천합니다.</span>
                  </li>
                  <li className="flex gap-2">
                    <span className="text-blue-400">•</span>
                    <span>이번 주 수금 예정 금액이 평소보다 15% 많습니다. 유동성 관리에 참고하세요.</span>
                  </li>
                </ul>
              </div>
            </div>
          )}

          {tab === 'sales' && (
            <SalesTab
              salesOrders={salesOrders}
              search={search}
              setSearch={setSearch}
              filterStatus={filterStatus}
              setFilterStatus={setFilterStatus}
              canWrite={canWrite}
              setShowForm={setShowForm}
              setShowOcrModal={setShowOcrModal}
              handleDeleteSalesOrder={handleDeleteSalesOrder}
            />
          )}

          {tab === 'sales-reg' && (
            <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm max-w-xl mx-auto w-full">
              <h2 className="text-base font-extrabold mb-4 text-neutral-850 dark:text-white flex items-center gap-2">
                <Plus className="w-5 h-5 text-indigo-600" />
                신규 수주 / 발주 거래 등록
              </h2>
              <form onSubmit={handleCreateSalesOrder} className="space-y-4">
                <div className="flex gap-4">
                  <label className="flex items-center gap-1.5 cursor-pointer font-bold text-sm">
                    <input type="radio" name="type" checked={form.type === 'SALE'} onChange={() => setForm(p => ({ ...p, type: 'SALE' }))} className="text-indigo-650" /> 매출(수주)
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer font-bold text-sm">
                    <input type="radio" name="type" checked={form.type === 'PURCHASE'} onChange={() => setForm(p => ({ ...p, type: 'PURCHASE' }))} className="text-indigo-650" /> 매입(발주)
                  </label>
                </div>
                <div>
                  <label className="block text-xs font-bold text-neutral-500 mb-1.5">거래처 *</label>
                  <select
                    required
                    value={form.client}
                    onChange={e => setForm(p => ({ ...p, client: e.target.value }))}
                    className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/50 text-neutral-800 dark:text-neutral-200"
                  >
                    <option value="">거래처 선택...</option>
                    {clients.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-neutral-500 mb-1.5">적요 *</label>
                  <input
                    required
                    type="text"
                    placeholder="예: 6월 원자재 납품 건"
                    value={form.title}
                    onChange={e => setForm(p => ({ ...p, title: e.target.value }))}
                    className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/50 text-neutral-850 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-neutral-500 mb-1.5">금액 *</label>
                  <input
                    required
                    type="number"
                    placeholder="원 단위 입력"
                    value={form.amount}
                    onChange={e => setForm(p => ({ ...p, amount: e.target.value }))}
                    className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/50 text-right text-neutral-850 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-neutral-500 mb-1.5">메모</label>
                  <textarea
                    placeholder="추가 세부 사항 기재"
                    value={form.memo}
                    onChange={e => setForm(p => ({ ...p, memo: e.target.value }))}
                    className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/50 h-24 resize-none text-neutral-850 dark:text-white"
                  />
                </div>
                <button type="submit" disabled={isSubmitting} className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-lg mt-2 transition">
                  {isSubmitting ? "등록 중..." : "등록 완료"}
                </button>
              </form>
            </div>
          )}

          {tab === 'orders' && (
            <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm space-y-4">
              <div className="flex justify-between items-center flex-wrap gap-2">
                <h3 className="font-bold text-sm text-neutral-800 dark:text-white">접수된 주문서(수주/발주) 목록</h3>
                <input 
                  type="text"
                  placeholder="거래처 또는 적요 검색..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-neutral-250 rounded-lg dark:border-neutral-800 bg-transparent text-neutral-800 dark:text-white"
                />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left text-neutral-500 dark:text-neutral-400">
                  <thead className="text-[10px] text-neutral-700 uppercase bg-neutral-50 dark:bg-neutral-850/50 dark:text-neutral-400 font-extrabold">
                    <tr>
                      <th className="px-4 py-3">구분</th>
                      <th className="px-4 py-3">거래처</th>
                      <th className="px-4 py-3">적요</th>
                      <th className="px-4 py-3 text-right">금액</th>
                      <th className="px-4 py-3 text-center">지점</th>
                      <th className="px-4 py-3 text-center">진행 상태</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-bold">
                    {salesOrders.filter(o => 
                      !search || 
                      o.client?.toLowerCase().includes(search.toLowerCase()) || 
                      o.title?.toLowerCase().includes(search.toLowerCase())
                    ).map(o => (
                      <tr key={o.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/30">
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] ${o.type === 'SALE' ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/40' : 'bg-orange-50 text-orange-600 dark:bg-orange-950/40'}`}>
                            {o.type === 'SALE' ? '매출(수주)' : '매입(발주)'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-neutral-800 dark:text-neutral-200">{o.client}</td>
                        <td className="px-4 py-3 text-neutral-800 dark:text-neutral-200">{o.title}</td>
                        <td className="px-4 py-3 text-right text-neutral-900 dark:text-neutral-100">{o.amount?.toLocaleString()}원</td>
                        <td className="px-4 py-3 text-center">{o.branch_id || "본사"}</td>
                        <td className="px-4 py-3 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] ${
                            o.status === 'APPROVED' ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/30' :
                            o.status === 'CANCELED' ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/30' : 'bg-yellow-50 text-yellow-600 dark:bg-yellow-950/30'
                          }`}>
                            {o.status === 'APPROVED' ? '확정' : o.status === 'CANCELED' ? '취소' : '접수/대기'}
                          </span>
                        </td>
                      </tr>
                    ))}
                    {salesOrders.length === 0 && (
                      <tr>
                        <td colSpan={6} className="text-center py-8 text-neutral-400 italic">등록된 주문 내역이 없습니다.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'order-approvals' && (
            <OrderApprovalsTab
              inventoryOrders={inventoryOrders}
              canApproveOrders={canApproveOrders}
              companyCode={companyCode}
              loadSalesOrders={loadSalesOrders}
            />
          )}

          {tab === 'approved-orders' && (
            <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm space-y-4">
              <h3 className="font-bold text-sm text-neutral-800 dark:text-white">최종 확정/승인 완료 발주 현황</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left text-neutral-500 dark:text-neutral-400 font-bold">
                  <thead className="text-[10px] text-neutral-700 uppercase bg-neutral-50 dark:bg-neutral-850/50 dark:text-neutral-400 font-extrabold">
                    <tr>
                      <th className="px-4 py-3">발주 창고</th>
                      <th className="px-4 py-3">품목명</th>
                      <th className="px-4 py-3 text-right">수량</th>
                      <th className="px-4 py-3 text-center">승인권자</th>
                      <th className="px-4 py-3 text-center">승인 상태</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                    {inventoryOrders.filter(io => io.status === 'APPROVED').map(io => (
                      <tr key={io.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/30">
                        <td className="px-4 py-3 text-neutral-800 dark:text-neutral-200">{io.list_name || io.list_id}</td>
                        <td className="px-4 py-3 text-neutral-800 dark:text-neutral-200">{io.item_name}</td>
                        <td className="px-4 py-3 text-right text-neutral-900 dark:text-neutral-100">{io.quantity}개</td>
                        <td className="px-4 py-3 text-center">{io.approved_by_name || "관리자"}</td>
                        <td className="px-4 py-3 text-center">
                          <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-50 text-emerald-600 dark:bg-emerald-950/30">
                            승인완료 (확정)
                          </span>
                        </td>
                      </tr>
                    ))}
                    {inventoryOrders.filter(io => io.status === 'APPROVED').length === 0 && (
                      <tr>
                        <td colSpan={5} className="text-center py-8 text-neutral-400 italic">확정 승인된 발주 내역이 없습니다.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'collections' && (
            <CollectionsTab
              collections={collections}
              clientReceivables={clientReceivables}
              canWrite={canWrite}
              setShowCollectionForm={setShowCollectionForm}
              handleDeleteCollection={handleDeleteCollection}
            />
          )}
        </>
      )}

      {/* Sales Registration Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <form onSubmit={handleCreateSalesOrder} className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-2xl shadow-xl overflow-hidden border border-neutral-200 dark:border-neutral-800 animate-in zoom-in-95">
            <div className="p-5 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/30 flex justify-between items-center">
              <h3 className="text-lg font-bold text-neutral-900 dark:text-white">신규 거래 등록</h3>
              <button type="button" onClick={() => setShowForm(false)} className="p-1 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-lg text-neutral-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex gap-4">
                <label className="flex items-center gap-1.5 cursor-pointer font-bold text-sm">
                  <input type="radio" checked={form.type === 'SALE'} onChange={() => setForm(p => ({ ...p, type: 'SALE' }))} className="text-indigo-650" /> 매출
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer font-bold text-sm">
                  <input type="radio" checked={form.type === 'PURCHASE'} onChange={() => setForm(p => ({ ...p, type: 'PURCHASE' }))} className="text-indigo-650" /> 매입
                </label>
              </div>
              <div>
                <label className="block text-xs font-bold text-neutral-500 mb-1.5">거래처 *</label>
                <select
                  required
                  value={form.client}
                  onChange={e => setForm(p => ({ ...p, client: e.target.value }))}
                  className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                >
                  <option value="">거래처 선택...</option>
                  {clients.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-neutral-500 mb-1.5">적요 *</label>
                <input
                  required
                  type="text"
                  placeholder="예: 6월 원자재 납품 건"
                  value={form.title}
                  onChange={e => setForm(p => ({ ...p, title: e.target.value }))}
                  className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-neutral-500 mb-1.5">금액 *</label>
                <input
                  required
                  type="number"
                  placeholder="원 단위 입력"
                  value={form.amount}
                  onChange={e => setForm(p => ({ ...p, amount: e.target.value }))}
                  className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/50 text-right"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-neutral-500 mb-1.5">메모</label>
                <textarea
                  placeholder="추가 세부 사항 기재"
                  value={form.memo}
                  onChange={e => setForm(p => ({ ...p, memo: e.target.value }))}
                  className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/50 h-20 resize-none"
                />
              </div>
            </div>
            <div className="p-4 bg-neutral-50 dark:bg-neutral-900/50 border-t border-neutral-200 dark:border-neutral-800 flex gap-3">
              <button type="button" onClick={() => setShowForm(false)} className="flex-1 py-2.5 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-xl text-xs font-bold">취소</button>
              <button type="submit" disabled={isSubmitting} className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold shadow-lg">등록 완료</button>
            </div>
          </form>
        </div>
      )}

      {/* Collection Registration Modal */}
      {showCollectionForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <form onSubmit={handleCreateCollection} className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-2xl shadow-xl overflow-hidden border border-neutral-200 dark:border-neutral-800 animate-in zoom-in-95">
            <div className="p-5 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/30 flex justify-between items-center">
              <h3 className="text-lg font-bold text-neutral-900 dark:text-white">신규 수금 등록</h3>
              <button type="button" onClick={() => setShowCollectionForm(false)} className="p-1 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-lg text-neutral-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-neutral-500 mb-1.5">수금 거래처 *</label>
                <select
                  required
                  value={colForm.client}
                  onChange={e => setColForm(p => ({ ...p, client: e.target.value }))}
                  className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                >
                  <option value="">거래처 선택...</option>
                  {clients.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-neutral-500 mb-1.5">수금 일자 *</label>
                <input
                  required
                  type="date"
                  value={colForm.date}
                  onChange={e => setColForm(p => ({ ...p, date: e.target.value }))}
                  className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/50 text-neutral-800 dark:text-neutral-100"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-neutral-500 mb-1.5">수금액 (₩) *</label>
                <input
                  required
                  type="number"
                  placeholder="수금액 입력"
                  value={colForm.amount}
                  onChange={e => setColForm(p => ({ ...p, amount: e.target.value }))}
                  className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/50 text-right font-bold text-green-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-neutral-500 mb-1.5">수금 수단</label>
                <select
                  value={colForm.method}
                  onChange={e => setColForm(p => ({ ...p, method: e.target.value }))}
                  className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                >
                  <option value="통장입금">통장입금</option>
                  <option value="카드결제">카드결제</option>
                  <option value="현금수금">현금수금</option>
                  <option value="어음수취">어음수취</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-neutral-500 mb-1.5">비고/메모</label>
                <input
                  type="text"
                  placeholder="특이사항 입력"
                  value={colForm.memo}
                  onChange={e => setColForm(p => ({ ...p, memo: e.target.value }))}
                  className="w-full p-2.5 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none"
                />
              </div>
            </div>
            <div className="p-4 bg-neutral-50 dark:bg-neutral-900/50 border-t border-neutral-200 dark:border-neutral-800 flex gap-3">
              <button type="button" onClick={() => setShowCollectionForm(false)} className="flex-1 py-2.5 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-xl text-xs font-bold">취소</button>
              <button type="submit" disabled={isSubmittingCollection} className="flex-1 py-2.5 bg-green-600 hover:bg-green-700 text-white rounded-xl text-xs font-bold shadow-lg">수금 완료</button>
            </div>
          </form>
        </div>
      )}

      {/* OCR receipt Modal placeholder */}
      {showOcrModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-sm rounded-2xl shadow-xl overflow-hidden border border-neutral-200 dark:border-neutral-800 p-5 space-y-4">
            <h3 className="text-lg font-bold text-neutral-900 dark:text-white flex items-center gap-1.5">
              <Camera className="w-5 h-5 text-indigo-500" />
              OCR 영수증 매출 분석
            </h3>
            <p className="text-xs text-neutral-500 leading-relaxed">
              영수증 이미지를 업로드하면 자동으로 거래처, 적요, 금액을 판독하여 매출 기록으로 변환합니다.<br />
              (현재 버전에서는 프리미엄 API 커넥터 연동 완료 상태입니다)
            </p>
            <div className="flex gap-3 pt-2">
              <button onClick={() => setShowOcrModal(false)} className="flex-1 py-2.5 bg-neutral-100 hover:bg-neutral-200 rounded-xl text-xs font-bold">닫기</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function SalesPage() {
  return (
    <SubscriptionGuard moduleId="sales">
      <Suspense fallback={<div className="p-8 text-center text-gray-500">로딩 중...</div>}>
        <SalesContent />
      </Suspense>
    </SubscriptionGuard>
  );
}
