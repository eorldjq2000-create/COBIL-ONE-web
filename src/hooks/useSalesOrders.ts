import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { v2List, v2Mutate } from "@/lib/v2/client";
import { db } from "@/lib/firebase";
import { collection, query, orderBy, limit } from "firebase/firestore";
import { subscribeScoped } from "@/lib/branch/clientScope";
import { Client, Estimate, SalesOrder, OrderItem, mapSalesOrderDoc } from "./sales-orders/salesOrderTypes";
import { fetchOrderItems } from "./useSalesOrders.parts";

export type { Client, Estimate, SalesOrder, OrderItem };

export function useSalesOrders() {
  const { appUser, currentViewBranchId } = useAuth();
  const [salesOrders, setSalesOrders] = useState<SalesOrder[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const createIdemRef = useRef<{ sig: string; key: string } | null>(null);

  useEffect(() => {
    if (!appUser?.company_code) return;
    const qOrders = query(
      collection(db, "Companies", appUser.company_code, "SalesOrders"),
      orderBy("created_at", "desc"),
      limit(50)
    );
    const unsub = subscribeScoped(
      qOrders,
      (snapshot) => {
        setSalesOrders(snapshot.docs.map(mapSalesOrderDoc));
        setHasMore(snapshot.docs.length === 50);
        setLoading(false);
      },
      undefined,
      { orderBy: "created_at", direction: "desc", limit: 50 }
    );
    return () => unsub();
  }, [appUser?.company_code]);

  const fetchOrders = useCallback(async () => {
    if (appUser?.company_code) return;
    try {
      setLoading(true);
      const res = await v2List<any>("sales-orders", { limit: 50, offset: 0 });
      const orders: SalesOrder[] = (res.rows || []).map((row: any) => ({
        id: row.id,
        order_number: row.document_no || `SO-${row.id.substring(0, 8)}`,
        client_id: row.party_id || "",
        client_name: row.party_name || row.recipient_name || "",
        estimate_id: row.quotation_id || null,
        estimate_number: null,
        total_amount: Number(row.total_amount ?? 0),
        delivery_date: row.delivery_due_date || "",
        status: row.status || "PENDING",
        created_at: row.created_at || new Date().toISOString(),
        memo: row.memo || "",
      }));
      setSalesOrders(orders);
      setOffset(orders.length);
      setHasMore(orders.length === 50);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [appUser?.company_code]);

  const fetchClients = useCallback(async () => {
    if (appUser?.company_code) return;
    try {
      const res = await v2List<any>("parties", { limit: 100 });
      const mapped: Client[] = (res.rows || []).map((row: any) => ({
        id: row.id,
        client_name: row.trade_name || row.legal_name || row.party_code || "이름 없음",
      }));
      setClients(mapped);
    } catch (err) {
      console.error(err);
    }
  }, [appUser?.company_code]);

  useEffect(() => {
    fetchOrders();
    fetchClients();
  }, [fetchOrders, fetchClients]);

  const createOrder = async (
    clientId: string,
    deliveryDate: string,
    _memo: string,
    items: Array<OrderItem & { item_id?: string | null }>,
    _credit_override?: { reason: string }
  ) => {
    if (!clientId || !deliveryDate) {
      toast.error("필수 정보를 입력해주세요");
      return false;
    }
    const lines = items.map((it) => ({
      item_id: it.item_id || "00000000-0000-4000-8000-000000000000",
      quantity: Number(it.qty) || 1,
      unit_price: Number(it.unit_price) || 0,
      delivery_due_date: deliveryDate,
    }));

    const method = "POST";
    const path = "/api/v2/sales-orders";
    const body = JSON.stringify({
      party_id: clientId,
      delivery_due_date: deliveryDate,
      order_date: new Date().toISOString().slice(0, 10),
      lines,
    });
    const sig = JSON.stringify([method, path, body]);
    if (!createIdemRef.current || createIdemRef.current.sig !== sig) {
      createIdemRef.current = { sig, key: crypto.randomUUID() };
    }

    try {
      await v2Mutate(
        path,
        {
          method,
          branchId: currentViewBranchId,
          headers: { "Idempotency-Key": createIdemRef.current.key },
          body,
        }
      );
      createIdemRef.current = null;
      toast.success("영업 수주가 성공적으로 등록되었습니다.");
      await fetchOrders();
      return true;
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "수주 등록 중 오류가 발생했습니다.");
      return false;
    }
  };

  const getOrderItems = async (orderId: string) => {
    return fetchOrderItems("", orderId);
  };

  const loadMore = async () => {
    if (!hasMore || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const res = await v2List<any>("sales-orders", { limit: 50, offset });
      const orders: SalesOrder[] = (res.rows || []).map((row: any) => ({
        id: row.id,
        order_number: row.document_no || `SO-${row.id.substring(0, 8)}`,
        client_id: row.party_id || "",
        client_name: row.party_name || row.recipient_name || "",
        estimate_id: row.quotation_id || null,
        estimate_number: null,
        total_amount: Number(row.total_amount ?? 0),
        delivery_date: row.delivery_due_date || "",
        status: row.status || "PENDING",
        created_at: row.created_at || new Date().toISOString(),
        memo: row.memo || "",
      }));
      setSalesOrders((prev) => [...prev, ...orders]);
      setOffset((prev) => prev + orders.length);
      setHasMore(orders.length === 50);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoadingMore(false);
    }
  };

  return {
    salesOrders,
    clients,
    loading,
    hasMore,
    isLoadingMore,
    loadMore,
    createOrder,
    getOrderItems,
  };
}
