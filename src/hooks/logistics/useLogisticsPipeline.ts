"use client";

import { useState, useEffect } from "react";
import { collection, query, onSnapshot, doc, updateDoc, increment, runTransaction, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";

export interface PipelineOrder {
  id: string;
  client_name: string;
  product_id: string;
  product_name: string;
  quantity: number;
  status: "PENDING" | "CONFIRMED" | "SHIPPED";
  created_at: any;
}

export interface PipelinePurchaseOrder {
  id: string;
  supplier_name: string;
  product_id: string;
  product_name: string;
  order_quantity: number;
  received_quantity: number;
  status: "PENDING" | "CONFIRMED" | "RECEIVED" | "INSPECTED";
  created_at: any;
}

export function useLogisticsPipeline() {
  const { appUser } = useAuth();
  const { t } = useLanguage();
  const apiFetch = useApiClient();
  
  const [pendingShipments, setPendingShipments] = useState<PipelineOrder[]>([]);
  const [pendingReceipts, setPendingReceipts] = useState<PipelinePurchaseOrder[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // 실시간 구독 (가짜 데이터 제로화 원칙 적용)
  useEffect(() => {
    if (!appUser?.company_code) {
      setPendingShipments([]);
      setPendingReceipts([]);
      setIsLoading(false);
      return;
    }

    const company_code = appUser.company_code;

    // 1. 출하 대기열 (수주 확정 및 진행 건)
    const ordersRef = collection(db, 'Companies', company_code, 'Orders');
    const ordersQuery = query(
      ordersRef,
      where("company_code", "==", company_code),
      where("status", "in", ["CONFIRMED", "PROCESSING", "PICKING"])
    );
    
    const unsubscribeOrders = onSnapshot(ordersQuery, (snapshot) => {
      const orders = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as PipelineOrder));
      // 복합 인덱스 생성을 우회하기 위해 클라이언트 단에서 생성일 기준 최신순 정렬
      orders.sort((a, b) => {
        const timeA = a.created_at?.toMillis ? a.created_at.toMillis() : 0;
        const timeB = b.created_at?.toMillis ? b.created_at.toMillis() : 0;
        return timeB - timeA;
      });
      setPendingShipments(orders);
      setIsLoading(false); 
    }, (error) => {
      console.error("Firestore sync error (Orders):", error);
    });

    // 2. 입고 대기열 (발주 확정, 진행 및 가입고건)
    const posRef = collection(db, 'Companies', company_code, 'PurchaseOrders');
    const posQuery = query(
      posRef,
      where("company_code", "==", company_code),
      where("status", "in", ["CONFIRMED", "RECEIVED", "PROCESSING"])
    );

    const unsubscribePos = onSnapshot(posQuery, (snapshot) => {
      const pos = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as PipelinePurchaseOrder));
      // 메모리 정렬
      pos.sort((a, b) => {
        const timeA = a.created_at?.toMillis ? a.created_at.toMillis() : 0;
        const timeB = b.created_at?.toMillis ? b.created_at.toMillis() : 0;
        return timeB - timeA;
      });
      setPendingReceipts(pos);
    }, (error) => {
      console.error("Firestore sync error (PurchaseOrders):", error);
    });

    return () => {
      unsubscribeOrders();
      unsubscribePos();
    };
  }, [appUser]);

  // 출하 처리 트랜잭션
  const processShipment = async (orderId: string) => {
    if (!appUser?.company_code) return;
    try {
      const response = await apiFetch('/api/logistics/pipeline', {
        method: 'POST',
        body: JSON.stringify({ action: 'ship', orderId })
      });

      if (!response.ok) {
        const resData = await response.json().catch(() => ({}));
        throw new Error(resData.error || t("출하 처리에 실패했습니다."));
      }

      toast.success(t("출하 완료 처리되었습니다."));
    } catch (error: any) {
      console.error(error);
      toast.error(error.message || t("출하 처리에 실패했습니다."));
    }
  };

  // 입고 및 검수 처리 트랜잭션 (재고 증분 반영)
  const processReceiptAndInspection = async (po: PipelinePurchaseOrder, passedQty: number, failedQty: number) => {
    if (!appUser?.company_code) return;
    
    try {
      const response = await apiFetch('/api/logistics/pipeline', {
        method: 'POST',
        body: JSON.stringify({
          action: 'receipt',
          poId: po.id,
          productId: po.product_id,
          passedQty,
          failedQty
        })
      });

      if (!response.ok) {
        const resData = await response.json().catch(() => ({}));
        throw new Error(resData.error || t("검수 처리 중 트랜잭션 오류가 발생했습니다."));
      }

      toast.success(t("입고 및 검수가 성공적으로 재고에 반영되었습니다."));
    } catch (error: any) {
      console.error(error);
      toast.error(error.message || t("검수 처리 중 트랜잭션 오류가 발생했습니다."));
    }
  };

  return {
    pendingShipments,
    pendingReceipts,
    isLoading,
    processShipment,
    processReceiptAndInspection
  };
}
