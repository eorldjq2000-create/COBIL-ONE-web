"use client";

import React from "react";
import { Package } from "lucide-react";
import { usePagination } from "@/hooks/usePagination";
import Pagination from "@/components/common/Pagination";
import { useLanguage } from "@/contexts/LanguageContext";

interface CompletedOrdersSectionProps {
  orders: any[];
}

export function CompletedOrdersSection({ orders }: CompletedOrdersSectionProps) {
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
        <Package className="w-5 h-5 text-indigo-500" />
        {t("최근 결재 완료 내역")}
      </h3>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs font-medium">
          <thead className="bg-gray-50 dark:bg-neutral-800 text-gray-500 font-bold uppercase border-b dark:border-neutral-800">
            <tr>
              <th className="px-4 py-2.5">{t("신청일시")}</th>
              <th className="px-4 py-2.5">{t("자재명")}</th>
              <th className="px-4 py-2.5 text-right">{t("수량")}</th>
              <th className="px-4 py-2.5">{t("거래처")}</th>
              <th className="px-4 py-2.5 text-center">{t("신청자")}</th>
              <th className="px-4 py-2.5 text-center">{t("결재상태")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-neutral-850">
            {orders.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-6 text-center text-gray-400">
                  {t("결재 완료된 내역이 없습니다.")}
                </td>
              </tr>
            ) : (
              paginatedData.map((order) => {
                const createdDate = order.created_at?.toMillis
                  ? new Date(order.created_at.toMillis()).toLocaleString(undefined, { timeZone: 'Asia/Seoul' })
                  : "-";
                const isApproved = order.status === "APPROVED";

                return (
                  <tr
                    key={order.id}
                    className="hover:bg-gray-50 dark:hover:bg-neutral-850/50"
                  >
                    <td className="px-4 py-2.5 font-mono text-gray-500">
                      {createdDate}
                    </td>
                    <td className="px-4 py-2.5 font-bold">{order.item_name}</td>
                    <td className="px-4 py-2.5 text-right font-extrabold">
                      {order.quantity?.toLocaleString()}
                      {order.unit || "개"}
                    </td>
                    <td className="px-4 py-2.5 font-bold text-neutral-600 dark:text-neutral-350">
                      {order.client_name || "-"}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      {order.manager_name || "임직원"}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                          isApproved
                            ? "bg-green-50 text-green-700"
                            : "bg-red-50 text-red-650"
                        }`}
                      >
                        {isApproved ? t("승인완료") : t("반려됨")}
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
