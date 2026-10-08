"use client";

import { useState, useEffect } from "react";
import { collection, query, where, limit } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter, useParams } from "next/navigation";
import { subscribeScoped } from "@/lib/branch/clientScope";
import {
  PIPELINE_LIMIT,
  RECEIVABLE_PO_STATUSES,
  SHIPPABLE_ORDER_STATUSES,
  newestFirst,
  toOrderCard,
  toPoCard,
  type PipelineOrderCard,
  type PipelinePoCard,
} from "./pipelineMappers";

export type { PipelineOrderCard, PipelinePoCard };

export function useLogisticsPipeline() {
  const { appUser } = useAuth();
  const router = useRouter();
  const params = useParams();
  const lang = (params?.lang as string) || "ko";

  const [pendingShipments, setPendingShipments] = useState<PipelineOrderCard[]>([]);
  const [pendingReceipts, setPendingReceipts] = useState<PipelinePoCard[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // 실시간 구독 — 승인된 수주(출하 대기)·승인된 발주(입고 대기). 회사 경로로 범위가 정해지므로 단일 필드 쿼리만(복합 색인 불필요).
  useEffect(() => {
    if (!appUser?.company_code) {
      setPendingShipments([]);
      setPendingReceipts([]);
      setIsLoading(false);
      return;
    }

    const company_code = appUser.company_code;

    const ordersQuery = query(
      collection(db, "Companies", company_code, "SalesOrders"),
      where("status", "in", [...SHIPPABLE_ORDER_STATUSES]),
      limit(PIPELINE_LIMIT)
    );
    const unsubscribeOrders = subscribeScoped(ordersQuery, (snapshot) => {
      setPendingShipments(newestFirst(snapshot.docs.map((d) => toOrderCard(d.id, d.data()))));
      setIsLoading(false);
    }, (error) => {
      console.error("Firestore sync error (SalesOrders):", error);
      setIsLoading(false);
    }, { baseDisjunctions: SHIPPABLE_ORDER_STATUSES.length, limit: PIPELINE_LIMIT });

    const posQuery = query(
      collection(db, "Companies", company_code, "PurchaseOrders"),
      where("status", "in", [...RECEIVABLE_PO_STATUSES]),
      limit(PIPELINE_LIMIT)
    );
    const unsubscribePos = subscribeScoped(posQuery, (snapshot) => {
      setPendingReceipts(newestFirst(snapshot.docs.map((d) => toPoCard(d.id, d.data()))));
    }, (error) => {
      console.error("Firestore sync error (PurchaseOrders):", error);
    }, { baseDisjunctions: RECEIVABLE_PO_STATUSES.length, limit: PIPELINE_LIMIT });

    return () => {
      unsubscribeOrders();
      unsubscribePos();
    };
  }, [appUser]);

  // 출하 지시 → 정식 출하 지시 화면(품목·창고·수량 입력)
  const processShipment = () => {
    router.push(`/${lang}/orders/shipments/new`);
  };

  // 입고 검수 → 정식 입고 검수 화면
  const processReceiptAndInspection = () => {
    router.push(`/${lang}/orders/inbound/inspect`);
  };

  return {
    pendingShipments,
    pendingReceipts,
    isLoading,
    processShipment,
    processReceiptAndInspection
  };
}
