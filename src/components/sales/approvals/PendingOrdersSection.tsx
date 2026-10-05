"use client";

import React from "react";
import { ClipboardList, CheckCircle2, XCircle } from "lucide-react";
import { usePagination } from "@/hooks/usePagination";
import Pagination from "@/components/common/Pagination";
import { useLanguage } from "@/contexts/LanguageContext";

interface PendingOrdersSectionProps {
  orders: any[];
  canApproveOrders: boolean;
  onApprove: (id: string, approve: boolean) => void;
}

export function PendingOrdersSection({
  orders,
  canApproveOrders,
  onApprove,
}: PendingOrdersSectionProps) {
  const { t } = useLanguage();
  const {
    paginatedData,
    currentPage,
    totalPages,
    totalCount,
    itemsPerPage,
    setCurrentPage,
  } = usePagination(orders, 20);

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-xl shadow-sm space-y-4">
      <h3 className="font-extrabold text-gray-800 dark:text-gray-100 flex items-center gap-2">
        <ClipboardList className="w-5 h-5 text-indigo-500" />
        {t("결재 대기 발주 요청 (")}{orders.length}{t("건)")}
      </h3>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs font-medium">
          <thead className="bg-gray-50 dark:bg-neutral-800 text-gray-500 font-bold uppercase border-b dark:border-neutral-800">
            <tr>
              <th className="px-4 py-2.5">{t("신청일시")}</th>
              <th className="px-4 py-2.5">{t("자재명")}</th>
              <th className="px-4 py-2.5">{t("바코드/SKU")}</th>
              <th className="px-4 py-2.5 text-right">{t("수량")}</th>
              <th className="px-4 py-2.5">{t("신청 거래처")}</th>
              <th className="px-4 py-2.5 text-center">{t("신청자")}</th>
              {canApproveOrders && (
                <th className="px-4 py-2.5 text-center w-28">{t("결재 액션")}</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-neutral-850">
            {orders.length === 0 ? (
              <tr>
                <td
                  colSpan={canApproveOrders ? 7 : 6}
                  className="py-6 text-center text-gray-400"
                >
                  {t("결재 대기 중인 발주 신청건이 없습니다.")}
                </td>
              </tr>
            ) : (
              paginatedData.map((order) => {
                const createdDate = order.created_at?.toMillis
                  ? new Date(order.created_at.toMillis()).toLocaleString(undefined, { timeZone: 'Asia/Seoul' })
                  : "-";
                return (
                  <tr
                    key={order.id}
                    className="hover:bg-gray-50 dark:hover:bg-neutral-850/50"
                  >
                    <td className="px-4 py-2.5 font-mono text-gray-500">
                      {createdDate}
                    </td>
                    <td className="px-4 py-2.5 font-bold">{order.item_name}</td>
                    <td className="px-4 py-2.5 font-mono text-gray-500">
                      {order.sku_code || "-"}
                    </td>
                    <td className="px-4 py-2.5 text-right font-extrabold">
                      {order.quantity?.toLocaleString()}
                      {order.unit || "개"}
                    </td>
                    <td className="px-4 py-2.5 font-bold text-neutral-600 dark:text-neutral-300">
                      {order.client_name || "-"}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      {order.manager_name || "임직원"}
                    </td>
                    {canApproveOrders && (
                      <td
                        className="px-4 py-2.5 text-center flex items-center justify-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          onClick={() => onApprove(order.id, true)}
                          className="px-2 py-1 bg-green-50 text-green-600 hover:bg-green-100 rounded text-[11px] font-bold transition flex items-center gap-0.5"
                        >
                          <CheckCircle2 className="w-3 h-3" /> {t("승인")}
                        </button>
                        <button
                          onClick={() => onApprove(order.id, false)}
                          className="px-2 py-1 bg-red-50 text-red-650 hover:bg-red-100 rounded text-[11px] font-bold transition flex items-center gap-0.5"
                        >
                          <XCircle className="w-3 h-3" /> {t("반려")}
                        </button>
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
          currentPage={currentPage}
          totalPages={totalPages}
          totalCount={totalCount}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
        />
      </div>
    </div>
  );
}
