"use client";

import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { useApiClient } from "@/lib/apiClient";

interface UseScanApiActionsProps {
  listId: string;
  onClose: () => void;
  setIsProcessing: (v: boolean) => void;
}

export function useScanApiActions({ listId, onClose, setIsProcessing }: UseScanApiActionsProps) {
  const { appUser } = useAuth();
  const apiFetch = useApiClient();

  const handleActionSubmit = async ({
    e,
    scannedItem,
    actionQty,
    actionType,
    memo,
    serialsToAdd,
    selectedSerialsToSubtract,
  }: {
    e: React.FormEvent;
    scannedItem: any;
    actionQty: number | "";
    actionType: 'add' | 'subtract';
    memo: string;
    serialsToAdd: string[];
    selectedSerialsToSubtract: string[];
  }) => {
    e.preventDefault();
    if (!scannedItem || !actionQty || !appUser?.company_code) return;

    const qty = Number(actionQty);
    if (qty <= 0) {
      toast.error("수량은 1 이상이어야 합니다.");
      return;
    }

    if (actionType === 'subtract' && qty > scannedItem.quantity) {
      toast.error(`현재 재고(${scannedItem.quantity})보다 많이 출고할 수 없습니다!`);
      return;
    }

    setIsProcessing(true);

    try {
      const res = await apiFetch("/api/warehouse/barcode", {
        method: "POST",
        body: JSON.stringify({
          listId,
          scannedItem,
          actionType,
          qty,
          memo: memo.trim(),
          serialsToAdd,
          selectedSerialsToSubtract,
          userName: appUser.user_name || "Unknown"
        })
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || "API failed");
      }

      toast.success(`${scannedItem.item_name} ${actionType === 'add' ? '입고' : '출고'} 처리가 완료되었습니다.`);
      setTimeout(() => onClose(), 1000);
    } catch (error: any) {
      console.error(error);
      if (error.message === "INSUFFICIENT_STOCK") {
        toast.error("현재 재고보다 출고 수량이 많습니다.");
      } else {
        toast.error("처리 중 오류가 발생했습니다.");
      }
      setIsProcessing(false);
    }
  };

  const handleRegisterSubmit = async ({
    e,
    scanResult,
    newItemName,
    newItemQty,
    calculateStatus,
  }: {
    e: React.FormEvent;
    scanResult: string | null;
    newItemName: string;
    newItemQty: number | "";
    calculateStatus: (qty: number, safety: number) => string;
  }) => {
    e.preventDefault();
    if (!scanResult || !newItemName.trim() || !appUser?.company_code) return;
    setIsProcessing(true);

    try {
      const qty = Number(newItemQty) || 0;
      const res = await apiFetch("/api/inventory/items", {
        method: "POST",
        body: JSON.stringify({
          company_code: appUser.company_code,
          listId: listId,
          folderId: "unassigned",
          item_name: newItemName.trim(),
          sku_code: scanResult,
          quantity: qty,
          unit: "개",
          safety_stock: 10,
          status: calculateStatus(qty, 10)
        })
      });
      if (!res.ok) throw new Error("API failed");
      toast.success(`${newItemName} 자재가 새롭게 등록되었습니다!`);
      setTimeout(() => onClose(), 1000);
    } catch (error) {
      console.error(error);
      toast.error("등록 중 오류가 발생했습니다.");
      setIsProcessing(false);
    }
  };

  return {
    handleActionSubmit,
    handleRegisterSubmit,
  };
}
