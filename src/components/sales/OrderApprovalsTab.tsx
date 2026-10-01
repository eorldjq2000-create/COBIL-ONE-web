"use client";

import React from "react";
import { toast } from "sonner";
import { useApiClient } from "@/lib/apiClient";
import { PendingOrdersSection } from "./approvals/PendingOrdersSection";
import { CompletedOrdersSection } from "./approvals/CompletedOrdersSection";
import { PendingSalesOrdersSection } from "./approvals/PendingSalesOrdersSection";

interface OrderApprovalsTabProps {
  inventoryOrders: any[];
  canApproveOrders: boolean;
  company_code: string;
  loadSalesOrders: () => void;
  salesOrders?: any[];
}

export default function OrderApprovalsTab({
  inventoryOrders,
  canApproveOrders,
  loadSalesOrders,
  salesOrders = [],
}: OrderApprovalsTabProps) {
  const apiFetch = useApiClient();

  const handleApprove = async (id: string, approve: boolean) => {
    if (!canApproveOrders) {
      toast.error("결재 권한이 없습니다.");
      return;
    }
    try {
      const res = await apiFetch("/api/sales/orders/approve", {
        method: "POST",
        body: JSON.stringify({ orderId: id, approve }),
      });
      if (!res.ok) throw new Error("API failed");
      toast.success(approve ? "발주 요청이 승인되었습니다." : "발주 요청이 반려되었습니다.");
    } catch (e) {
      console.error(e);
      toast.error("결재 처리 실패");
    }
  };

  const handleSalesPipelineAction = async (
    orderId: string,
    action: "APPROVE_SALES" | "REJECT_SALES"
  ) => {
    if (!canApproveOrders) {
      toast.error("결재 권한이 없습니다.");
      return;
    }
    try {
      const res = await apiFetch("/api/trade/pipeline", {
        method: "POST",
        body: JSON.stringify({ action, orderId }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "처리 실패");
      }

      if (action === "APPROVE_SALES") {
        if (data.status === "WAITING_PURCHASE") {
          toast.success("재고 부족으로 발주서가 자동 생성되었습니다.");
        } else {
          toast.success("수주가 승인되어 출하 대기 상태로 전환되었습니다.");
        }
      } else {
        toast.success("판매주문이 반려되었습니다.");
      }
      loadSalesOrders();
    } catch (e: any) {
      console.error(e);
      toast.error(e.message || "결재 처리 중 오류가 발생했습니다.");
    }
  };

  const pendingOrders = inventoryOrders.filter(
    (o) => o.status === "PENDING" || o.status === "PENDING_PRICE_APPROVAL"
  );
  const completedOrders = inventoryOrders.filter(
    (o) => o.status === "APPROVED" || o.status === "REJECTED"
  );
  const pendingSalesOrders = salesOrders.filter(
    (o) => o.status === "PENDING" || o.status === "PENDING_PRICE_APPROVAL"
  );

  return (
    <div className="space-y-6">
      {/* Pending Approvals */}
      <PendingOrdersSection
        orders={pendingOrders}
        canApproveOrders={canApproveOrders}
        onApprove={handleApprove}
      />

      {/* Completed Approvals */}
      <CompletedOrdersSection orders={completedOrders} />

      {/* Pending Sales Orders Approvals */}
      <PendingSalesOrdersSection
        orders={pendingSalesOrders}
        canApproveOrders={canApproveOrders}
        onSalesPipelineAction={handleSalesPipelineAction}
      />
    </div>
  );
}
