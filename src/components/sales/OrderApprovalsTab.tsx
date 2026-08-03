"use client";

import React from 'react';
import { Package, ClipboardList, CheckCircle2, XCircle } from 'lucide-react';
import { doc } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import { toast } from 'sonner';
import { usePagination } from "@/hooks/usePagination"
import Pagination from "@/components/common/Pagination"
import { useLanguage } from "@/contexts/LanguageContext";

interface OrderApprovalsTabProps {
  inventoryOrders: any[];
  canApproveOrders: boolean;
  companyCode: string;
  loadSalesOrders: () => void;
}

export default function OrderApprovalsTab({
  inventoryOrders,
  canApproveOrders,
  companyCode,
  loadSalesOrders,
}: OrderApprovalsTabProps) {
    const { t, formatCurrency } = useLanguage();

  const handleApprove = async (id: string, approve: boolean) => {
    if (!canApproveOrders) {
      toast.error('결재 권한이 없습니다.');
      return;
    }
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch("/api/sales/orders/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ orderId: id, approve })
      });
      if (!res.ok) throw new Error("API failed");
      toast.success(approve ? '발주 요청이 승인되었습니다.' : '발주 요청이 반려되었습니다.');
    } catch (e) {
      console.error(e);
      toast.error('결재 처리 실패');
    }
  };

  const pendingOrders = inventoryOrders.filter(o => o.status === 'PENDING');
  const completedOrders = inventoryOrders.filter(o => o.status === 'APPROVED' || o.status === 'REJECTED');

  const { paginatedData: paginatedPending, currentPage: currentPendingPage, totalPages: totalPendingPages, totalCount: totalPendingCount, itemsPerPage: pendingItemsPerPage, setCurrentPage: setPendingPage } = usePagination(pendingOrders, 20);
  const { paginatedData: paginatedCompleted, currentPage: currentCompletedPage, totalPages: totalCompletedPages, totalCount: totalCompletedCount, itemsPerPage: completedItemsPerPage, setCurrentPage: setCompletedPage } = usePagination(completedOrders, 20);

  return (
    <div className="space-y-6">
      {/* Pending Approvals */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-xl shadow-sm space-y-4">
        <h3 className="font-extrabold text-gray-800 dark:text-gray-100 flex items-center gap-2">
          <ClipboardList className="w-5 h-5 text-indigo-500" />
          {t('결재 대기 발주 요청 (')}{pendingOrders.length}{t('건)')}</h3>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-medium">
            <thead className="bg-gray-50 dark:bg-neutral-800 text-gray-500 font-bold uppercase border-b dark:border-neutral-800">
              <tr>
                <th className="px-4 py-2.5">{t('신청일시')}</th>
                <th className="px-4 py-2.5">{t('자재명')}</th>
                <th className="px-4 py-2.5">{t('바코드/SKU')}</th>
                <th className="px-4 py-2.5 text-right">{t('수량')}</th>
                <th className="px-4 py-2.5">{t('신청 거래처')}</th>
                <th className="px-4 py-2.5 text-center">{t('신청자')}</th>
                {canApproveOrders && <th className="px-4 py-2.5 text-center w-28">{t('결재 액션')}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-neutral-850">
              {pendingOrders.length === 0 ? (
                <tr>
                  <td colSpan={canApproveOrders ? 7 : 6} className="py-6 text-center text-gray-400">
                    {t('결재 대기 중인 발주 신청건이 없습니다.')}</td>
                </tr>
              ) : (
                paginatedPending.map(order => {
                  const createdDate = order.created_at?.toMillis 
                    ? new Date(order.created_at.toMillis()).toLocaleString() 
                    : '-';
                  return (
                    <tr key={order.id} className="hover:bg-gray-50 dark:hover:bg-neutral-850/50">
                      <td className="px-4 py-2.5 font-mono text-gray-500">{createdDate}</td>
                      <td className="px-4 py-2.5 font-bold">{order.item_name}</td>
                      <td className="px-4 py-2.5 font-mono text-gray-500">{order.sku_code || '-'}</td>
                      <td className="px-4 py-2.5 text-right font-extrabold">{order.quantity?.toLocaleString()}{order.unit || '개'}</td>
                      <td className="px-4 py-2.5 font-bold text-neutral-600 dark:text-neutral-300">{order.client_name || '-'}</td>
                      <td className="px-4 py-2.5 text-center">{order.manager_name || '임직원'}</td>
                      {canApproveOrders && (
                        <td className="px-4 py-2.5 text-center flex items-center justify-center gap-1.5" onClick={e => e.stopPropagation()}>
                          <button
                            onClick={() => handleApprove(order.id, true)}
                            className="px-2 py-1 bg-green-50 text-green-600 hover:bg-green-100 rounded text-[11px] font-bold transition flex items-center gap-0.5"
                          >
                            <CheckCircle2 className="w-3 h-3" /> {t('승인')}</button>
                          <button
                            onClick={() => handleApprove(order.id, false)}
                            className="px-2 py-1 bg-red-50 text-red-650 hover:bg-red-100 rounded text-[11px] font-bold transition flex items-center gap-0.5"
                          >
                            <XCircle className="w-3 h-3" /> {t('반려')}</button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="mt-4">
          <Pagination
            currentPage={currentPendingPage}
            totalPages={totalPendingPages}
            totalCount={totalPendingCount}
            itemsPerPage={pendingItemsPerPage}
            onPageChange={setPendingPage}
          />
        </div>
      </div>

      {/* Completed Approvals */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-xl shadow-sm space-y-4">
        <h3 className="font-extrabold text-gray-800 dark:text-gray-100 flex items-center gap-2">
          <Package className="w-5 h-5 text-indigo-500" />
          {t('최근 결재 완료 내역')}</h3>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-medium">
            <thead className="bg-gray-50 dark:bg-neutral-800 text-gray-500 font-bold uppercase border-b dark:border-neutral-800">
              <tr>
                <th className="px-4 py-2.5">{t('신청일시')}</th>
                <th className="px-4 py-2.5">{t('자재명')}</th>
                <th className="px-4 py-2.5 text-right">{t('수량')}</th>
                <th className="px-4 py-2.5">{t('거래처')}</th>
                <th className="px-4 py-2.5 text-center">{t('신청자')}</th>
                <th className="px-4 py-2.5 text-center">{t('결재상태')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-neutral-850">
              {completedOrders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-gray-400">{t('결재 완료된 내역이 없습니다.')}</td>
                </tr>
              ) : (
                paginatedCompleted.map(order => {
                  const createdDate = order.created_at?.toMillis 
                    ? new Date(order.created_at.toMillis()).toLocaleString() 
                    : '-';
                  const isApproved = order.status === 'APPROVED';

                  return (
                    <tr key={order.id} className="hover:bg-gray-50 dark:hover:bg-neutral-850/50">
                      <td className="px-4 py-2.5 font-mono text-gray-500">{createdDate}</td>
                      <td className="px-4 py-2.5 font-bold">{order.item_name}</td>
                      <td className="px-4 py-2.5 text-right font-extrabold">{order.quantity?.toLocaleString()}{order.unit || '개'}</td>
                      <td className="px-4 py-2.5 font-bold text-neutral-600 dark:text-neutral-350">{order.client_name || '-'}</td>
                      <td className="px-4 py-2.5 text-center">{order.manager_name || '임직원'}</td>
                      <td className="px-4 py-2.5 text-center">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                          isApproved ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-650'
                        }`}>
                          {isApproved ? '승인완료' : '반려됨'}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="mt-4">
          <Pagination
            currentPage={currentCompletedPage}
            totalPages={totalCompletedPages}
            totalCount={totalCompletedCount}
            itemsPerPage={completedItemsPerPage}
            onPageChange={setCompletedPage}
          />
        </div>
      </div>
    </div>
  );
}
