import { useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { db } from "@/lib/firebase";
import { collection, query, getDocs, getDoc, doc, onSnapshot, orderBy, limit, startAfter } from "firebase/firestore";
import { toast } from "sonner";
import { useApiClient } from "@/lib/apiClient";
import { Client, Estimate, SalesOrder, OrderItem, mapSalesOrderDoc } from "./sales-orders/salesOrderTypes";

export type { Client, Estimate, SalesOrder, OrderItem };

export function useSalesOrders() {
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const [salesOrders, setSalesOrders] = useState<SalesOrder[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  
  const [lastVisible, setLastVisible] = useState<any>(null);
  const [hasMore, setHasMore] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  useEffect(() => {
    if (!appUser?.company_code) return;
    const company_code = appUser.company_code;

    const qOrders = query(
      collection(db, "Companies", company_code, "SalesOrders"),
      orderBy("created_at", "desc"),
      limit(50)
    );
    const unsubOrders = onSnapshot(qOrders, (snapshot) => {
      const ordersData = snapshot.docs.map(mapSalesOrderDoc);
      setSalesOrders(ordersData);
      if (snapshot.docs.length > 0) {
        setLastVisible(snapshot.docs[snapshot.docs.length - 1]);
      }
      setHasMore(snapshot.docs.length === 50);
      setLoading(false);
    });

    fetchClients();

    return () => unsubOrders();
  }, [appUser?.company_code]);

  const fetchClients = async () => {
    if (!appUser?.company_code) return;
    const company_code = appUser.company_code;
    try {
      const clientsQ = query(collection(db, "Companies", company_code, "Clients"), limit(100));
      const clientsSnap = await getDocs(clientsQ);
      setClients(clientsSnap.docs.map(d => ({ id: d.id, client_name: d.data().client_name || "이름 없음" })));
    } catch (err) {
      console.error(err);
    }
  };

  const createOrder = async (
    clientId: string,
    deliveryDate: string,
    memo: string,
    items: Array<OrderItem & { item_id?: string | null; list_price?: number; price_list_version?: number }>,
    credit_override?: { reason: string }
  ) => {
    if (!appUser?.company_code || !clientId || !deliveryDate) {
      toast.error("필수 정보를 입력해주세요");
      return false;
    }

    const client = clients.find(c => c.id === clientId);
    const mappedItems = items.map((item) => ({
      item_id: item.item_id ?? null,
      item_name: item.item_name,
      quantity: item.qty,
      price: item.unit_price,
      ...(item.list_price ? { expected_price: item.list_price } : {}),
      ...(item.price_list_version !== undefined ? { price_list_version: item.price_list_version } : {})
    }));

    try {
      const idempotency_key = crypto.randomUUID();

      const response = await apiFetch('/api/trade/sales-orders', {
        method: 'POST',
        body: JSON.stringify({
          idempotency_key,
          client_id: clientId,
          client_name: client?.client_name || "Unknown",
          branch_id: appUser.branch || "본사",
          delivery_date: deliveryDate,
          ...(memo ? { memo } : {}),
          items: mappedItems,
          ...(credit_override ? { credit_override } : {})
        })
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        if (response.status === 409) {
          if (data.code === 'CREDIT_LIMIT_EXCEEDED') {
            toast.error(data.error || "거래처 신용 한도를 초과했습니다.");
            return { success: false, code: 'CREDIT_LIMIT_EXCEEDED', error: data.error as string, detail: data.detail };
          }
          if (data.code === 'PRICE_CHANGED') {
            toast.error(data.error || "단가가 변경되었습니다. 새 단가를 확인한 뒤 다시 등록해 주세요.");
            return { success: false, code: 'PRICE_CHANGED', error: data.error as string };
          }
          toast.error("이미 처리중인 요청입니다. (중복 방지)");
          return { success: false, code: 'IDEMPOTENCY_COLLISION', error: data.error as string };
        }
        if (response.status === 403) {
          if (data.code === 'CREDIT_OVERRIDE_FORBIDDEN') {
            toast.error(data.error || "신용 한도 초과 승인 권한이 없습니다.");
            return { success: false, code: 'CREDIT_OVERRIDE_FORBIDDEN', error: data.error as string };
          }
          toast.error(data.error || "접근 권한이 없습니다.");
          return { success: false, code: 'FORBIDDEN', error: data.error as string };
        }
        throw new Error(data.error || 'API Request Failed');
      }

      toast.success("영업 수주가 성공적으로 등록되었습니다.");
      return true;
    } catch (err) {
      console.error(err);
      toast.error("수주 등록 중 오류가 발생했습니다.");
      return false;
    }
  };

  const getOrderItems = async (orderId: string) => {
    if (!appUser?.company_code) return [];
    try {
      const orderRef = doc(db, "Companies", appUser.company_code, "SalesOrders", orderId);
      const orderSnap = await getDoc(orderRef);
      if (orderSnap.exists()) {
        const orderData = orderSnap.data();
        if (Array.isArray(orderData?.items) && orderData.items.length > 0) {
          return orderData.items.map((it: Record<string, unknown>) => ({
            item_name: String(it.item_name || ""),
            qty: Number(it.quantity ?? it.qty) || 0,
            unit_price: Number(it.price ?? it.unit_price) || 0,
            item_id: (it.item_id as string | null) ?? null,
          })) as OrderItem[];
        }
      }
      const snap = await getDocs(
        collection(db, "Companies", appUser.company_code, "SalesOrders", orderId, "Items")
      );
      return snap.docs.map(d => d.data() as OrderItem);
    } catch (err) {
      console.error(err);
      toast.error("수주서 상세 품목 로드 실패");
      return [];
    }
  };

  const loadMore = async () => {
    if (!appUser?.company_code || !lastVisible || !hasMore || isLoadingMore) return;

    setIsLoadingMore(true);
    try {
      const nextQ = query(
        collection(db, "Companies", appUser.company_code, "SalesOrders"),
        orderBy("created_at", "desc"),
        startAfter(lastVisible),
        limit(50)
      );
      const snapshot = await getDocs(nextQ);
      const ordersData = snapshot.docs.map(mapSalesOrderDoc);

      setSalesOrders(prev => {
        const newOrders = [...prev];
        ordersData.forEach(item => {
          if (!newOrders.some(e => e.id === item.id)) newOrders.push(item);
        });
        return newOrders;
      });

      if (snapshot.docs.length > 0) {
        setLastVisible(snapshot.docs[snapshot.docs.length - 1]);
      }
      setHasMore(snapshot.docs.length === 50);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoadingMore(false);
    }
  };

  return {
    salesOrders, clients, loading, hasMore, isLoadingMore, loadMore, createOrder, getOrderItems,
  };
}
