"use client";

import { useState, useEffect } from 'react';
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { db } from "@/lib/firebase";
import { collection, query, onSnapshot, orderBy, writeBatch, doc } from "firebase/firestore";
import { toast } from "react-hot-toast";

export interface ProductionOrder {
  id: string;
  order_number?: string;
  product: string;
  quantity: number;
  dueDate: string;
  requiredMaterial: number;
  availableMaterial: number;
  status: '가능' | '자재부족' | '캐파초과';
  rawStatus?: string;
}

export function useMpsOrders() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [orders, setOrders] = useState<ProductionOrder[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!appUser?.company_code) {
      setLoading(false);
      return;
    }
    const q = query(
      collection(db, "Companies", appUser.company_code, "ProductionOrders"),
      orderBy("created_at", "desc")
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs: ProductionOrder[] = snapshot.docs.map((d) => {
        const data = d.data();
        const targetQty = Number(data.target_qty || data.quantity || 100);
        const reqMat = Number(data.required_material || targetQty);
        const availMat = Number(data.available_material || targetQty * 1.2);
        
        let status: '가능' | '자재부족' | '캐파초과' = '가능';
        if (availMat < reqMat) status = '자재부족';
        else if (targetQty > 5000) status = '캐파초과';

        return {
          id: d.id,
          order_number: data.order_number || `PRD-${d.id.substring(0, 5)}`,
          product: data.product_name || data.product || "양산 품목",
          quantity: targetQty,
          dueDate: data.due_date || data.dueDate || new Date().toISOString().split("T")[0],
          requiredMaterial: reqMat,
          availableMaterial: availMat,
          status: status,
          rawStatus: data.status || "PLANNED"
        };
      });
      setOrders(docs);
      setLoading(false);
    }, (err) => {
      console.error("ProductionOrders MPS sync error:", err);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [appUser?.company_code]);

  const handleCreateRouting = async () => {
    if (!appUser?.company_code) return;
    if (orders.length === 0) {
      toast.error(t('배포할 생산지시 오더가 없습니다.'));
      return;
    }
    try {
      const batch = writeBatch(db);
      const targetOrders = orders.filter(o => o.status === '가능');
      
      if (targetOrders.length === 0) {
        toast.error(t('생산 가능한 상태의 오더가 없습니다.'));
        return;
      }

      targetOrders.forEach(o => {
        const orderRef = doc(db, "Companies", appUser.company_code!, "ProductionOrders", o.id);
        batch.update(orderRef, {
          status: "IN_PROGRESS"
        });
      });

      await batch.commit();
      toast.success(t(`${targetOrders.length}건의 생산 오더가 작업지시(Routing)로 확정 배포되었습니다.`));
    } catch (err: any) {
      console.error("Failed to commit routing batch:", err);
      toast.error(t('작업지시 확정 중 오류가 발생했습니다.'));
    }
  };

  return {
    orders,
    loading,
    handleCreateRouting,
  };
}
