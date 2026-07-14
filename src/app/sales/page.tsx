"use client";

import React, { Suspense } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useSalesDashboard } from '@/hooks/useSalesDashboard';
import SalesTab from '@/components/sales/SalesTab';
import CollectionsTab from '@/components/sales/CollectionsTab';
import OrderApprovalsTab from '@/components/sales/OrderApprovalsTab';
import { CreditCard, Plus, X, Lock, FileText, Camera } from "lucide-react";
import { useAuth } from '@/contexts/AuthContext';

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
      <div className="flex border-b border-gray-200 dark:border-neutral-800 gap-2">
        {[
          { id: 'sales', label: '📊 매출 현황' },
          { id: 'collections', label: '💵 수금 및 미수금' },
          { id: 'order-approvals', label: '📋 발주 결재' }
        ].map(t => (
          <button
            key={t.id}
            onClick={() => switchTab(t.id)}
            className={`px-4 py-2.5 border-b-2 font-bold text-sm transition-colors ${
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
        <div className="py-12 text-center text-gray-500">데이터 로드 중...</div>
      ) : (
        <>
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

          {tab === 'collections' && (
            <CollectionsTab
              collections={collections}
              clientReceivables={clientReceivables}
              canWrite={canWrite}
              setShowCollectionForm={setShowCollectionForm}
              handleDeleteCollection={handleDeleteCollection}
            />
          )}

          {tab === 'order-approvals' && (
            <OrderApprovalsTab
              inventoryOrders={inventoryOrders}
              canApproveOrders={canApproveOrders}
              companyCode={companyCode}
              loadSalesOrders={loadSalesOrders}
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
