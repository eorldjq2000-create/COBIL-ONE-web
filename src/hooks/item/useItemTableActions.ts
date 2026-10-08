import { useState, useEffect, useDeferredValue, useMemo, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { collection, query, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import type { Item } from "./types";
import { calculateItemStatus } from "@/lib/inventory/itemStatus";
import { useItemTableSubmitActions } from "./useItemTableSubmitActions";
interface UseItemTableActionsParams { [key: string]: any; listId: string; folderId: string; }
export function useItemTableActions(params: UseItemTableActionsParams) {
  const { company_code, dispatchApi, editField, isAddingItem, items, newItem, refresh, selectedItemIds, setEditField, setEditingId, setIsAdding, setIsAddingItem, setIsMoveModalOpen, setIsSubmittingOrder, setIsSubmittingTx, setItemToDelete, setItems, setNewItem, setSelectedItemIds, listId, folderId } = params;
  const handleSaveEdit = async (item: Item, field: typeof editField, value: string) => {
      if (!company_code || !listId) return;
      const cleanVal = value.trim();
      if (!cleanVal && field !== "expiration_date" && field !== "target_client" && field !== "sku_code" && field !== "spec" && field !== "location") {
        toast.error("값을 입력해주세요.");
        return;
      }
      const updatePayload = { 
        [field as string]: ['quantity', 'price', 'safety_stock', 'max_stock', 'lead_time_days', 'moq'].includes(field as string) ? Number(cleanVal) || 0 : cleanVal 
      };
      try {
        await dispatchApi("/api/inventory/items", "PUT", {
          company_code,
          listId,
          itemId: item.item_id,
          updateData: updatePayload
        });
        setItems((prev: Item[]) => prev.map((p: Item) => p.item_id === item.item_id ? { ...p, ...updatePayload } : p));
        toast.success("수정 사항이 저장되었습니다.");
      } catch (e: any) {
        console.error(e);
        toast.error(e.message || "저장 중 오류가 발생했습니다.");
      } finally {
        setEditingId(null);
        setEditField(null);
      }
    };
  const handleSaveQuantityAndUnit = async (item: Item, qty: number, unit: string) => {
      if (!company_code || !listId) return;
      if (isNaN(qty)) {
        toast.error("숫자 형식으로 입력해주세요.");
        return;
      }
      try {
        const idempotencyKey = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2);
        await dispatchApi("/api/inventory/transactions", "POST", {
          company_code,
          listId,
          item,
          qty,
          newUnit: unit,
          memo: "관리자 직접 재고수정",
          idempotencyKey
        });
        setItems((prev: Item[]) => prev.map((p: Item) => p.item_id === item.item_id ? { ...p, quantity: qty, unit: unit || p.unit } : p));
        toast.success("수량 및 단위가 저장되었습니다.");
      } catch (e: any) {
        console.error(e);
        toast.error(e.message || "저장 중 오류가 발생했습니다.");
      } finally {
        setEditingId(null);
        setEditField(null);
      }
    };
  const handleAddNewItem = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!company_code || !listId || !folderId || isAddingItem) return;
      if (!newItem.item_name.trim()) {
        toast.error("품명을 입력해주세요.");
        return;
      }
      setIsAddingItem(true);
      try {
        const status = calculateItemStatus(newItem.quantity, newItem.safety_stock);
        const payload: Record<string, any> = {
          company_code,
          listId,
          folderId,
          item_name: newItem.item_name.trim(),
          spec: (newItem.spec || "").trim(),
          location: (newItem.location || "").trim(),
          item_type: (newItem.item_type || "원자재").trim(),
          sku_code: newItem.sku_code.trim(),
          quantity: newItem.quantity,
          price: newItem.price,
          unit: newItem.unit.trim() || "개",
          safety_stock: newItem.safety_stock,
          max_stock: newItem.max_stock,
          expiration_date: newItem.expiration_date || null,
          target_client: newItem.target_client || null,
          status
        };
        if ((newItem as any).location_id) {
          payload.location_id = (newItem as any).location_id;
        }
        const res = await dispatchApi("/api/inventory/items", "POST", payload);
        if (res.id) {
          setItems((prev: Item[]) => [{ ...payload, item_id: res.id, updated_at: new Date() } as unknown as Item, ...prev]);
        }
        toast.success("신규 자재가 성공적으로 등록되었습니다.");
        setIsAdding(false);
        setNewItem({
          item_name: "",
          spec: "",
          location: "",
          location_id: "",
          item_type: "원자재",
          sku_code: "",
          quantity: 0,
          price: 0,
          unit: "개",
          safety_stock: 10,
          max_stock: 0,
          expiration_date: "",
          target_client: ""
        } as any);
      } catch (error: any) {
        console.error(error);
        toast.error(error.message || "자재 등록 실패");
      } finally {
        setIsAddingItem(false);
      }
    };
  const handleDeleteItem = async (item: Item) => {
      if (!company_code || !listId) return;
      try {
        await dispatchApi("/api/inventory/items", "DELETE", {
          company_code,
          listId,
          itemId: item.item_id
        });
        setItems((prev: Item[]) => prev.filter((p: Item) => p.item_id !== item.item_id));
        toast.success(`"${item.item_name}" 자재가 삭제되었습니다.`);
        const newSelected = new Set(selectedItemIds);
        newSelected.delete(item.item_id);
        setSelectedItemIds(newSelected);
      } catch (e: any) {
        console.error(e);
        toast.error(e.message || "삭제 실패");
      } finally {
        setItemToDelete(null);
      }
    };
  const handleMoveItems = async (targetFolderId: string) => {
      if (!company_code || !listId || selectedItemIds.size === 0) return;
      try {
        await dispatchApi("/api/inventory/items", "PUT", {
          company_code,
          listId,
          isMultiMove: true,
          itemIds: Array.from(selectedItemIds),
          folderId: targetFolderId
        });
        refresh(); // Reload to apply folder changes
        toast.success(`${selectedItemIds.size}개 자재가 이동되었습니다.`);
        setSelectedItemIds(new Set());
        setIsMoveModalOpen(false);
      } catch (e: any) {
        console.error(e);
        toast.error(e.message || "이동 중 오류 발생");
      }
    };  const { handleTransactionSubmit, handleOrderSubmit } = useItemTableSubmitActions(params);
  return { handleSaveEdit, handleSaveQuantityAndUnit, handleAddNewItem, handleDeleteItem, handleMoveItems, handleTransactionSubmit, handleOrderSubmit };
}
