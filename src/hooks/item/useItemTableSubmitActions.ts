import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "sonner";
import { canOverrideNegativeStock } from "@/lib/inventory/negativeOverride";
import { formatCapacityWarning } from "@/lib/inventory/capacityWarningText";
import type { Item } from "./types";
import { LotsField, isLotErrorCode, getLotErrorText } from "@/components/inventory/lots/lotInputRows.logic";

interface UseItemTableSubmitActionsParams { [key: string]: any; }

export function useItemTableSubmitActions(params: UseItemTableSubmitActionsParams) {
  const { company_code, dispatchApi, listId, setIsSubmittingOrder, setIsSubmittingTx, setItems } = params;
  const { appUser } = useAuth();
  const { t } = useLanguage();

  const handleTransactionSubmit = async (
    item: Item,
    type: "IN" | "OUT",
    qtyStr: string,
    memo: string,
    reasonCode?: string,
    inboundLots?: LotsField
  ) => {
    if (!company_code || !listId) return;
    const qty = Number(qtyStr);
    if (!qty || qty <= 0) {
      toast.error("올바른 수량을 입력해주세요.");
      return;
    }
    setIsSubmittingTx(true);
    try {
      const idempotencyKey = crypto.randomUUID
        ? crypto.randomUUID()
        : Math.random().toString(36).substring(2);
      const payload: Record<string, unknown> = {
        company_code,
        listId,
        item,
        type,
        qty,
        memo: memo.trim() || null,
        idempotencyKey,
      };
      if (reasonCode && reasonCode.trim() !== "") {
        payload.reason_code = reasonCode.trim();
      }
      if (type === "IN" && inboundLots && inboundLots.length > 0) {
        payload.inbound_lots = inboundLots;
      }
      const res = await dispatchApi("/api/inventory/transactions", "POST", payload);
      setItems((prev: Item[]) => prev.map((p: Item) => {
        if (p.item_id === item.item_id) {
          let newQty = p.quantity;
          if (type === "IN") newQty += qty;
          else newQty -= qty;
          return { ...p, quantity: newQty };
        }
        return p;
      }));
      toast.success(`${type === "IN" ? "입고" : "출고"} 처리가 완료되었습니다.`);
      if (res?.capacity_warning) {
        toast.warning(formatCapacityWarning(t('warehouse.capacity.warning') || '입고 후 창고 용량을 넘습니다({used}+{incoming}/{capacity} 파렛트)', res.capacity_warning));
      }
    } catch (error: any) {
      if (error?.code && isLotErrorCode(error.code)) {
        toast.error(getLotErrorText(error.code, t));
        return;
      }

      const isInsufficient = (error as any)?.code === "INSUFFICIENT_STOCK" ||
        error?.message?.includes("INSUFFICIENT_STOCK") ||
        error?.message?.includes("재고가 부족합니다");

      if (type === "OUT" && isInsufficient && canOverrideNegativeStock(appUser)) {
        const confirmed = typeof window !== "undefined" && window.confirm(
          t("재고가 부족합니다. 사유를 남기고 마이너스 재고로 처리할까요?")
        );
        if (!confirmed) {
          return;
        }
        if (!reasonCode || reasonCode.trim() === "") {
          toast.error(t("사유를 선택하세요"));
          return;
        }
        try {
          const retryKey = crypto.randomUUID
            ? crypto.randomUUID()
            : Math.random().toString(36).substring(2);
          const retryPayload: Record<string, unknown> = {
            company_code,
            listId,
            item,
            type,
            qty,
            memo: memo.trim() || null,
            idempotencyKey: retryKey,
            allow_negative: true,
            reason_code: reasonCode.trim(),
          };
          await dispatchApi("/api/inventory/transactions", "POST", retryPayload);
          setItems((prev: Item[]) => prev.map((p: Item) => {
            if (p.item_id === item.item_id) {
              return { ...p, quantity: p.quantity - qty };
            }
            return p;
          }));
          toast.success("출고 처리가 완료되었습니다.");
          return;
        } catch (retryErr: any) {
          console.error(retryErr);
          toast.error(retryErr.message || "트랜잭션 처리 실패");
          return;
        }
      }

      console.error(error);
      toast.error(error.message || "트랜잭션 처리 실패");
    } finally {
      setIsSubmittingTx(false);
    }
  };

  const handleOrderSubmit = async (item: Item, orderQtyStr: string, orderClient: string, managerName: string) => {
    if (!company_code) return;
    const qty = Number(orderQtyStr);
    if (!qty || qty <= 0) {
      toast.error("올바른 수량을 입력해주세요.");
      return;
    }
    setIsSubmittingOrder(true);
    try {
      await dispatchApi("/api/inventory/orders", "POST", {
        company_code,
        item,
        qty,
        orderClient: orderClient || null,
        managerName: managerName || null
      });
      toast.success(t("발주 요청이 기록되었습니다. 구매 담당자가 발주 화면에서 처리합니다."));
    } catch (e: any) {
      console.error(e);
      toast.error(e.message || "발주 요청 실패");
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  return { handleTransactionSubmit, handleOrderSubmit };
}
