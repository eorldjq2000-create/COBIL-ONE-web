"use client";

import React from "react";
import { ClipboardList, CheckCircle2, XCircle } from "lucide-react";
import { usePagination } from "@/hooks/usePagination";
import Pagination from "@/components/common/Pagination";
import { useLanguage } from "@/contexts/LanguageContext";

interface PendingSalesOrdersSectionProps {
  orders: any[];
  canApproveOrders: boolean;
  onSalesPipelineAction: (
    orderId: string,
    action: "APPROVE_SALES" | "REJECT_SALES"
  ) => void;
}

export function PendingSalesOrdersSection({
  orders,
  canApproveOrders,
  onSalesPipelineAction,
}: PendingSalesOrdersSectionProps) {
  const { t, formatCurrency } = useLanguage();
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
        <ClipboardList className="w-5 h-5 text-emerald-500" />
        {t("판매주문 승인 대기 (")}{orders.length}{t("건)")}
      </h3>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs font-medium">
          <thead className="bg-gray-50 dark:bg-neutral-800 text-gray-500 font-bold uppercase border-b dark:border-neutral-800">
            <tr>
              <th className="px-4 py-2.5">{t("주문번호")}</th>
              <th className="px-4 py-2.5">{t("거래처")}</th>
              <th className="px-4 py-2.5 text-right">{t("총 금액")}</th>
              <th className="px-4 py-2.5">{t("납기일자")}</th>
              <th className="px-4 py-2.5">{t("등록일시")}</th>
              {canApproveOrders && (
                <th className="px-4 py-2.5 text-center w-28">{t("결재 액션")}</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-neutral-850">
            {orders.length === 0 ? (
              <tr>
                <td
                  colSpan={canApproveOrders ? 6 : 5}
                  className="py-6 text-center text-gray-400"
                >
                  {t("승인 대기 중인 판매주문이 없습니다.")}
                </td>
              </tr>
            ) : (
              paginatedData.map((order) => {
                const createdDate = order.created_at
                  ? typeof order.created_at === "string"
                    ? new Date(order.created_at).toLocaleString(undefined, { timeZone: 'Asia/Seoul' })
                    : order.created_at.toMillis
                    ? new Date(order.created_at.toMillis()).toLocaleString(undefined, { timeZone: 'Asia/Seoul' })
                    : "-"
                  : "-";
                const totalAmt = order.total_amount || order.amount || 0;

                return (
                  <tr
                    key={order.id}
                    className="hover:bg-gray-50 dark:hover:bg-neutral-850/50"
                  >
                    <td className="px-4 py-2.5 font-mono font-bold text-blue-600 dark:text-blue-400">
                      {order.order_number || order.id}
                    </td>
                    <td className="px-4 py-2.5 font-bold">
                      {order.client_name || order.client || "-"}
                    </td>
                    <td className="px-4 py-2.5 text-right font-extrabold">
                      {formatCurrency
                        ? formatCurrency(totalAmt)
                        : `${totalAmt.toLocaleString()}원`}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-gray-500">
                      {order.delivery_date || "-"}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-gray-500">
                      {createdDate}
                    </td>
                    {canApproveOrders && (
                      <td
                        className="px-4 py-2.5 text-center flex items-center justify-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          onClick={() =>
                            onSalesPipelineAction(order.id, "APPROVE_SALES")
                          }
                          className="px-2 py-1 bg-green-50 text-green-600 hover:bg-green-100 rounded text-[11px] font-bold transition flex items-center gap-0.5"
                        >
                          <CheckCircle2 className="w-3 h-3" /> {t("승인")}
                        </button>
                        <button
                          onClick={() =>
                            onSalesPipelineAction(order.id, "REJECT_SALES")
                          }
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
