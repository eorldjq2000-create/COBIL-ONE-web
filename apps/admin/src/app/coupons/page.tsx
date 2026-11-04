'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Ticket, History, RefreshCw } from 'lucide-react';
import { CouponListTable, CouponItem } from './CouponListTable';
import { RedemptionListTable, RedemptionItem } from './RedemptionListTable';
import { CouponCreateModal } from './CouponCreateModal';

export default function AdminCouponsPage() {
  const [activeTab, setActiveTab] = useState<'coupons' | 'redemptions'>('coupons');
  const [coupons, setCoupons] = useState<CouponItem[]>([]);
  const [redemptions, setRedemptions] = useState<RedemptionItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const fetchCoupons = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const token = localStorage.getItem('admin_token') || '';
      const res = await fetch('/api/admin/coupons', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('FETCH_FAILED');
      const data = await res.json();
      setCoupons(data.coupons || []);
    } catch {
      setErrorMsg('쿠폰 목록을 불러오는 중 오류가 발생했습니다.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  const fetchRedemptions = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const token = localStorage.getItem('admin_token') || '';
      const res = await fetch('/api/admin/coupons/redemptions', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('FETCH_FAILED');
      const data = await res.json();
      setRedemptions(data.redemptions || []);
    } catch {
      setErrorMsg('쿠폰 사용 내역을 불러오는 중 오류가 발생했습니다.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'coupons') fetchCoupons();
    else fetchRedemptions();
  }, [activeTab, fetchCoupons, fetchRedemptions]);

  const handleToggleActive = async (code: string, currentActive: boolean) => {
    setIsProcessing(true);
    try {
      const token = localStorage.getItem('admin_token') || '';
      const res = await fetch(`/api/admin/coupons/${code}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ active: !currentActive }),
      });
      if (!res.ok) throw new Error('UPDATE_FAILED');
      await fetchCoupons();
    } catch {
      alert('쿠폰 상태 변경에 실패했습니다.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-black text-slate-900">쿠폰 및 프로모션 관리</h1>
          <p className="text-xs text-slate-500 mt-1">
            영업용 정률·정액 할인 쿠폰을 발급하고 사용 내역을 모니터링합니다.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => (activeTab === 'coupons' ? fetchCoupons() : fetchRedemptions())}
            className="p-2 border border-slate-200 rounded-xl hover:bg-slate-50 text-slate-600 transition-all"
            title="새로고침"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all"
          >
            <Plus className="w-4 h-4" />
            새 쿠폰 생성
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-600 text-xs font-bold rounded-xl">
          {errorMsg}
        </div>
      )}

      <div className="flex items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('coupons')}
          className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold border-b-2 transition-all ${
            activeTab === 'coupons'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          <Ticket className="w-4 h-4" />
          쿠폰 목록 ({coupons.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('redemptions')}
          className={`flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold border-b-2 transition-all ${
            activeTab === 'redemptions'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          <History className="w-4 h-4" />
          쿠폰 사용 내역 ({redemptions.length})
        </button>
      </div>

      {isLoading ? (
        <div className="p-12 text-center text-xs font-bold text-slate-400">데이터를 불러오는 중...</div>
      ) : activeTab === 'coupons' ? (
        <CouponListTable
          coupons={coupons}
          onToggleActive={handleToggleActive}
          isProcessing={isProcessing}
        />
      ) : (
        <RedemptionListTable redemptions={redemptions} />
      )}

      <CouponCreateModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={fetchCoupons}
      />
    </div>
  );
}
