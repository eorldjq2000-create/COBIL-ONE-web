"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { collection, query, where, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useOfflineSyncQueueContext } from "@/contexts/OfflineSyncQueueContext";
import { toast } from "sonner";
import { useLocalizedRouter } from "@/hooks/useLocalizedRouter";
import { ArrowLeft, Send, Wifi, WifiOff } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";
import InspectOrderSelector, { PurchaseOrder } from "./InspectOrderSelector";
import InspectItemList, { InspectItem } from "./InspectItemList";
import { applyScan, findMatchingLineItemId } from "./inspectScan.logic";
import { getScopedDocs } from "@/lib/branch/clientScope";
import { formatCapacityWarning } from "@/lib/inventory/capacityWarningText";
import { useWarehouseItemLotFlags } from "@/hooks/inventory/useWarehouseItemLotFlags";
import {
  ItemLotState, ValidateRowsResult, validateInboundLots, lotsPayloadForItem,
  formatUnassignedDoneNotice, isLotErrorCode, getLotErrorText,
} from "@/components/inventory/lots/lotInputRows.logic";

export default function InboundInspectContent() {
  const { t } = useLanguage(), { appUser } = useAuth(), router = useLocalizedRouter(), apiFetch = useApiClient();
  const { isOnline, pendingQueueCount } = useOfflineSyncQueueContext();
  const [orders, setOrders] = useState<PurchaseOrder[]>([]), [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState(""), [selectedWarehouseId, setSelectedWarehouseId] = useState("");
  const [inspectItems, setInspectItems] = useState<InspectItem[]>([]), [scanCounts, setScanCounts] = useState<Record<string, number>>({});
  const [barcodeInput, setBarcodeInput] = useState(""), [isSubmitting, setIsSubmitting] = useState(false);
  const [lotState, setLotState] = useState<Record<string, ItemLotState>>({}), [inboundErrors, setInboundErrors] = useState<Record<string, ValidateRowsResult | undefined>>({});
  const inboundKeyRef = useRef<string>("");
  const itemIds = useMemo(() => inspectItems.map((i) => i.item_id), [inspectItems]);
  const { flags } = useWarehouseItemLotFlags(appUser?.company_code || undefined, selectedWarehouseId, itemIds);

  useEffect(() => {
    const cc = appUser?.company_code;
    if (!cc) return;
    getScopedDocs(query(collection(db, "Companies", cc, "PurchaseOrders"), where("status", "in", ["APPROVED", "PENDING_INBOUND"])), { baseDisjunctions: 2 })
      .then((s) => setOrders(s.docs.map((d) => ({
        id: d.id, order_number: d.data().po_number || d.data().order_number || d.id,
        client_name: d.data().supplier_name || d.data().vendor_name || d.data().client_name || "공급처", items: d.data().items
      })))).catch(() => toast.error("발주서 목록을 불러오는 데 실패했습니다."));

    getScopedDocs(query(collection(db, "Companies", cc, "Inventory_Lists"), where("is_deleted", "==", false)))
      .then((s) => setWarehouses(s.docs.map((d) => ({ id: d.id, name: `[${d.data().branch_id || "공통"}] ${d.data().list_name || d.data().name || d.id}` })))).catch(console.error);
  }, [appUser]);

  const resolveMissingBarcodes = async (items: InspectItem[]) => {
    const missing = items.filter(it => !it.barcode && it.item_id);
    if (missing.length === 0) return items;
    await Promise.all(missing.map(async (it) => {
      try {
        const res = await apiFetch('/api/inventory/scan-resolve', { method: 'POST', body: JSON.stringify({ code: it.item_id }) });
        if (res.ok) {
          const d = await res.json();
          if (d.items && d.items[0]?.sku_code) it.barcode = d.items[0].sku_code;
        }
      } catch { /* fallback */ }
    }));
    return [...items];
  };

  const handleOrderChange = async (orderId: string) => {
    setSelectedOrderId(orderId);
    setScanCounts({}); setLotState({}); setInboundErrors({});
    if (orderId) inboundKeyRef.current = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `inb_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const cc = appUser?.company_code;
    if (!orderId || !cc) return setInspectItems([]);
    const match = orders.find((o) => o.id === orderId);
    if (match?.items && match.items.length > 0) {
      const mapped: InspectItem[] = match.items.map((it: any) => ({
        item_id: it.item_id, item_name: it.item_name, expected_qty: Math.max(0, Number(it.quantity ?? it.qty ?? 0) - Number(it.received_qty || 0)),
        good_qty: 0, defect_qty: 0, barcode: it.barcode || it.sku_code || "",
      }));
      setInspectItems(mapped);
      return setInspectItems(await resolveMissingBarcodes(mapped));
    }
    try {
      const snap = await getDocs(collection(db, "Companies", cc, "PurchaseOrders", orderId, "Items"));
      const mapped: InspectItem[] = !snap.empty ? snap.docs.map((d) => ({
        item_id: d.data().item_id || d.id, item_name: d.data().item_name || "품목", expected_qty: Math.max(0, Number(d.data().quantity ?? d.data().qty ?? 0) - Number(d.data().received_qty || 0)),
        good_qty: 0, defect_qty: 0, barcode: d.data().barcode || d.data().sku_code || "",
      })) : [];
      setInspectItems(mapped);
      setInspectItems(await resolveMissingBarcodes(mapped));
    } catch { setInspectItems([]); }
  };

  const handleBarcodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawCode = barcodeInput.trim();
    if (!rawCode) return;
    let resolvedId = findMatchingLineItemId(inspectItems, rawCode);
    if (!resolvedId) {
      try {
        const res = await apiFetch('/api/inventory/scan-resolve', { method: 'POST', body: JSON.stringify({ code: rawCode }) });
        if (res.ok) {
          const d = await res.json();
          if (d.items && d.items.length > 0) resolvedId = findMatchingLineItemId(inspectItems, d.items[0].sku_code) || findMatchingLineItemId(inspectItems, d.items[0].id);
        }
      } catch { /* ignore */ }
    }
    const scanRes = applyScan<InspectItem>(inspectItems, scanCounts, resolvedId || rawCode);
    if (scanRes.status === 'OK') {
      setInspectItems(scanRes.lines);
      setScanCounts(scanRes.counts);
      setBarcodeInput("");
      toast.success(t("바코드 검수 완료"));
    } else if (scanRes.status === 'OVER') {
      toast.error(t("지시 수량을 초과하였습니다."));
      setBarcodeInput("");
    } else toast.error(t("발주서에 포함되지 않은 품목입니다."));
  };

  const handleQtyChange = (idx: number, key: "good_qty" | "defect_qty", val: number) => {
    const next = [...inspectItems];
    next[idx] = { ...next[idx], [key]: Math.max(0, val) };
    setInspectItems(next);
  };

  const handleSubmitInspect = async () => {
    if (!selectedOrderId) return toast.error("대상 발주서를 선택해 주세요.");
    if (!selectedWarehouseId) return toast.error("창고를 선택해주세요.");
    if (!isOnline) return toast.error("오프라인 상태에서는 입고 검수를 전송할 수 없습니다. 온라인 연결 후 다시 시도해 주세요.");

    const validItems = inspectItems
      .filter((it) => (Number(it.good_qty) || 0) > 0 || (Number(it.defect_qty) || 0) > 0)
      .map((it) => ({ item_id: it.item_id, item_name: it.item_name, good_qty: Number(it.good_qty) || 0, defect_qty: Number(it.defect_qty) || 0 }));
    if (validItems.length === 0) return toast.error("전송할 검수 품목이 없습니다. 입고 수량을 입력해 주세요.");

    if (!inboundKeyRef.current) inboundKeyRef.current = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `inb_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const valRes = validateInboundLots(validItems, flags, lotState, Date.now());
    if (!valRes.ok) {
      setInboundErrors(valRes.results);
      return toast.error(t('lotIn_fix_before_submit'));
    }
    setInboundErrors({});
    const itemsPayload = lotsPayloadForItem(validItems, valRes.results);
    const payload = { inbound_key: inboundKeyRef.current, order_id: selectedOrderId, warehouse_id: selectedWarehouseId, items: itemsPayload };

    setIsSubmitting(true);
    try {
      const res = await apiFetch("/api/scm", { method: "POST", body: JSON.stringify({ action: "INBOUND_CHECK", payload }) });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success(t("입고 검수가 성공적으로 등록 완료되었습니다."));
        if (data.lot_unassigned_inbound && Array.isArray(data.lot_unassigned_inbound)) {
          const names = Object.fromEntries(inspectItems.map((i) => [i.item_id, i.item_name]));
          const nMsg = formatUnassignedDoneNotice(data.lot_unassigned_inbound, names, t);
          if (nMsg) toast.info(nMsg);
        }
        if (data.capacity_warning) toast.warning(formatCapacityWarning(t('warehouse.capacity.warning') || '입고 후 창고 용량을 넘습니다({used}+{incoming}/{capacity} 파렛트)', data.capacity_warning));
        if (data.qms_pending && Number(data.qms_pending) > 0) toast.info(`${t("품질 검사 대기")} ${data.qms_pending}${t("건이 생겼습니다.")}`);
        router.push("/orders/inbound");
      } else {
        if (isLotErrorCode(data.code)) toast.error(getLotErrorText(data.code, t));
        else if (data.code === 'CAPACITY_EXCEEDED') toast.error(formatCapacityWarning(t('warehouse.capacity.warning') || '입고 후 창고 용량을 넘습니다({used}+{incoming}/{capacity} 파렛트)', data));
        else toast.error(data.error || "입고 처리에 실패했습니다.");
      }
    } catch { toast.error("서버 통신 중 오류가 발생했습니다."); }
    finally { setIsSubmitting(false); }
  };

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6 text-slate-800 dark:text-white">
      <div className="flex justify-between items-center">
        <div className="flex items-center space-x-3">
          <button onClick={() => router.back()} className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full">
            <ArrowLeft className="w-5 h-5 text-slate-600 dark:text-slate-400" />
          </button>
          <h2 className="text-xl font-bold">{t("실시간 입고 검수 (Inbound Inspect)")}</h2>
        </div>
        <div className={`flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${isOnline ? "bg-emerald-50 text-emerald-600 border-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20" : "bg-rose-50 text-rose-600 border-rose-100 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20"}`}>
          {isOnline ? (<><Wifi className="w-3.5 h-3.5" /><span>{t("온라인 모드")}</span></>) : (<><WifiOff className="w-3.5 h-3.5" /><span>{t("오프라인 단독 보존 모드 (")}{pendingQueueCount}{t("건 대기)")}</span></>)}
        </div>
      </div>
      <div className="bg-white dark:bg-slate-900 rounded-[24px] border border-slate-100 dark:border-slate-800 p-6 shadow-sm space-y-6">
        <div>
          <label htmlFor="inboundinspect-wh" className="block text-sm font-semibold text-slate-600 dark:text-slate-400 mb-2">{t("대상 창고 지정 *")}</label>
          <select id="inboundinspect-wh" value={selectedWarehouseId} onChange={(e) => setSelectedWarehouseId(e.target.value)} className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-4 py-2.5 text-sm">
            <option value="">{t("창고를 선택하세요")}</option>
            {warehouses.map((wh) => (<option key={wh.id} value={wh.id}>{wh.name}</option>))}
          </select>
        </div>
        <InspectOrderSelector orders={orders} selectedOrderId={selectedOrderId} barcodeInput={barcodeInput} onOrderChange={handleOrderChange} onBarcodeInput={setBarcodeInput} onBarcodeSubmit={handleBarcodeSubmit} />
        <InspectItemList items={inspectItems} onQtyChange={handleQtyChange} flags={flags} lotState={lotState} inboundErrors={inboundErrors} onLotStateChange={(id, s) => setLotState(prev => ({ ...prev, [id]: s }))} />
        {inspectItems.length > 0 && (
          <div className="flex justify-end border-t border-slate-100 dark:border-slate-800 pt-6">
            <button onClick={handleSubmitInspect} disabled={isSubmitting} className={`flex items-center space-x-2 px-6 py-3 rounded-xl font-bold shadow-md shadow-indigo-600/10 transition-colors ${isSubmitting ? "bg-indigo-400 cursor-not-allowed text-white" : "bg-indigo-600 hover:bg-indigo-700 text-white"}`}>
              <Send className="w-4 h-4" /><span>{t("검수 결과 전송")}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
