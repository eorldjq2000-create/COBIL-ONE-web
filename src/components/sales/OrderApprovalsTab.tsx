"use client";

import React from "react";
import { toast } from "sonner";
import { v2Mutate } from "@/lib/v2/client";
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
  const handleApprove = async (id: string, approve: boolean) => {
    if (!canApproveOrders) {
      toast.error("결재 권한이 없습니다.");
      return;
    }
    try {
      if (approve) {
        await v2Mutate(`/api/v2/sales-orders/${id}/confirm`, {
          method: "POST",
          body: JSON.stringify({ memo: "Approved" }),
        });
        toast.success("발주/수주 요청이 승인되었습니다.");
      } else {
        await v2Mutate(`/api/v2/r/sales-orders/${id}/cancel`, {
          method: "POST",
          body: JSON.stringify({ reason: "Rejected" }),
        });
        toast.success("발주/수주 요청이 반려되었습니다.");
      }
      loadSalesOrders();
    } catch (e: any) {
      console.error(e);
      toast.error(e.message || "결재 처리 실패");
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
      if (action === "APPROVE_SALES") {
        await v2Mutate(`/api/v2/sales-orders/${orderId}/confirm`, {
          method: "POST",
          body: JSON.stringify({ memo: "Confirmed from pipeline" }),
        });
        toast.success("수주가 승인되어 확정 상태로 전환되었습니다.");
      } else {
        await v2Mutate(`/api/v2/r/sales-orders/${orderId}/cancel`, {
          method: "POST",
          body: JSON.stringify({ reason: "Rejected from pipeline" }),
        });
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
