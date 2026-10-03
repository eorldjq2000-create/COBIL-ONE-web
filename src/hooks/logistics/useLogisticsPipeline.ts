"use client";

import { useState, useEffect } from "react";
import { collection, query, onSnapshot, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { useRouter, useParams } from "next/navigation";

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
  const router = useRouter();
  const params = useParams();
  const lang = (params?.lang as string) || "ko";
  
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

  // 출하 처리 -> 정식 출하 화면으로 리다이렉트
  const processShipment = async (_orderId?: string) => {
    toast.info(t('정식 출하 화면에서 재고와 함께 처리합니다.'));
    router.push(`/${lang}/orders/shipments`);
  };

  // 입고 및 검수 처리 -> 정식 입고 검수 화면으로 리다이렉트
  const processReceiptAndInspection = async (
    _po?: PipelinePurchaseOrder,
    _passedQty?: number,
    _failedQty?: number
  ) => {
    toast.info(t('입고 검수 화면에서 창고·품목별로 검수합니다.'));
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
