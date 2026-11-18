import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { v2List, v2Mutate } from "@/lib/v2/client";
import { useV2Realtime } from "@/hooks/v2/useV2Realtime";
import { Client, Estimate, SalesOrder, OrderItem, mapV2SalesOrderRow } from "./sales-orders/salesOrderTypes";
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
  const clientNamesRef = useRef<Map<string, string>>(new Map());
  const createIdemRef = useRef<{ sig: string; key: string } | null>(null);

  const fetchOrders = useCallback(async () => {
    const cc = appUser?.company_code;
    if (!cc) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const [ordersRes, partiesRes] = await Promise.all([
        v2List<any>("sales-orders", { limit: 50, offset: 0 }, { companyId: cc }),
        v2List<any>("parties", { limit: 100 }, { companyId: cc }),
      ]);
      const mapped: Client[] = (partiesRes.rows || []).map((row: any) => ({
        id: row.id,
        client_name: row.trade_name || row.legal_name || row.party_code || "이름 없음",
      }));
      setClients(mapped);
      clientNamesRef.current = new Map(mapped.map((c) => [c.id, c.client_name]));
      const orders = (ordersRes.rows || []).map((row: any) =>
        mapV2SalesOrderRow(row, clientNamesRef.current)
      );
      setSalesOrders(orders);
      setOffset(orders.length);
      setHasMore(orders.length === 50);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [appUser?.company_code]);

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  useV2Realtime(appUser?.company_code, ["sales_order"], fetchOrders);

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
      const res = await v2List<any>(
        "sales-orders",
        { limit: 50, offset },
        { companyId: appUser?.company_code ?? undefined }
      );
      const orders: SalesOrder[] = (res.rows || []).map((row: any) =>
        mapV2SalesOrderRow(row, clientNamesRef.current)
      );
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
