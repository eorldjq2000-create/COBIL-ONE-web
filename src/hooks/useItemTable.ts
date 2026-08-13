import { useState, useEffect, useDeferredValue, useMemo, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { useItemPagination } from "./useItemPagination";
import { useOfflineDispatcher } from "./useOfflineDispatcher";
import { collection, query, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";

export interface Item {
  item_id: string;
  folder_id: string;
  item_name: string;
  sku_code: string;
  quantity: number;
  unit: string;
  safety_stock: number;
  status: string;
  updated_at: any;
  expiration_date?: string;
  target_client?: string;
  max_stock?: number;
  price?: number;
}

export function useItemTable(listId: string, folderId: string) {
  const { appUser } = useAuth();
  const company_code = appUser?.company_code;

  const { items, loading, indexError, refresh, setItems } = useItemPagination(company_code, listId, folderId);
  const { dispatchApi } = useOfflineDispatcher();

  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 50;

  const [searchQuery, setSearchQuery] = useState("");
  const [clients, setClients] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    if (!company_code) return;
    const fetchClients = async () => {
      try {
        const snap = await getDocs(query(collection(db, "Companies", company_code, "Clients")));
        const data = snap.docs.map(doc => ({ id: doc.id, name: doc.data().client_name }));
        setClients(data);
      } catch (e) {
        console.error(e);
      }
    };
    fetchClients();
  }, [company_code]);

  // Inline Edit
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editField, setEditField] = useState<"quantity" | "safety_stock" | "max_stock" | "expiration_date" | "price" | "target_client" | "sku_code" | null>(null);
  const [editValue, setEditValue] = useState<string>("");
  const inputRef = useRef<HTMLInputElement>(null);

  // New Item
  const [isAdding, setIsAdding] = useState(false);
  const [isAddingItem, setIsAddingItem] = useState(false);
  const [newItem, setNewItem] = useState({
    item_name: "",
    sku_code: "",
    quantity: 0,
    price: 0,
    unit: "개",
    safety_stock: 10,
    max_stock: 0,
    expiration_date: "",
    target_client: ""
  });

  // Action states
  const [isSubmittingTx, setIsSubmittingTx] = useState(false);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<Item | null>(null);

  // Move
  const [isMoveModalOpen, setIsMoveModalOpen] = useState(false);
  const [targetMoveFolder, setTargetMoveFolder] = useState<string>("");

  // Multi-Select
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(new Set());
  const [lastSelectedId, setLastSelectedId] = useState<string | null>(null);

  // Sort
  const [sortColumn, setSortColumn] = useState<"item_name" | "sku_code" | "quantity" | "safety_stock" | "status" | "expiration_date" | "target_client" | "price">("item_name");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");


  const handleSort = (col: typeof sortColumn) => {
    if (sortColumn === col) {
      setSortDirection(prev => prev === "asc" ? "desc" : "asc");
    } else {
      setSortColumn(col);
      setSortDirection("asc");
    }
  };

  // Firestore DB Actions
  const handleSaveEdit = async (item: Item, field: typeof editField, value: string) => {
    if (!company_code || !listId) return;
    const cleanVal = value.trim();
    if (!cleanVal && field !== "expiration_date" && field !== "target_client" && field !== "sku_code") {
      toast.error("값을 입력해주세요.");
      return;
    }

    const updatePayload = { 
      [field as string]: ['quantity', 'price', 'safety_stock', 'max_stock'].includes(field as string) ? Number(cleanVal) || 0 : cleanVal 
    };

    try {
      await dispatchApi("/api/inventory/items", "PUT", {
        company_code,
        listId,
        itemId: item.item_id,
        updateData: updatePayload
      });

      setItems(prev => prev.map(p => p.item_id === item.item_id ? { ...p, ...updatePayload } : p));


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

      setItems(prev => prev.map(p => p.item_id === item.item_id ? { ...p, quantity: qty, unit: unit || p.unit } : p));

      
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
      const status = newItem.quantity <= newItem.safety_stock ? (newItem.quantity === 0 ? "품절" : "부족") : "정상";
      const payload = {
        company_code,
        listId,
        folderId,
        item_name: newItem.item_name.trim(),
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

      const res = await dispatchApi("/api/inventory/items", "POST", payload);

      if (res.id) {
        setItems(prev => [{ ...payload, item_id: res.id, updated_at: new Date() } as unknown as Item, ...prev]);
      }

      toast.success("신규 자재가 성공적으로 등록되었습니다.");
      setIsAdding(false);
      setNewItem({
        item_name: "",
        sku_code: "",
        quantity: 0,
        price: 0,
        unit: "개",
        safety_stock: 10,
        max_stock: 0,
        expiration_date: "",
        target_client: ""
      });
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
      
      setItems(prev => prev.filter(p => p.item_id !== item.item_id));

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
  };

  const handleTransactionSubmit = async (item: Item, type: "IN" | "OUT", qtyStr: string, memo: string) => {
    if (!company_code || !listId) return;
    const qty = Number(qtyStr);
    if (!qty || qty <= 0) {
      toast.error("올바른 수량을 입력해주세요.");
      return;
    }

    setIsSubmittingTx(true);
    try {
      const idempotencyKey = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2);
      
      await dispatchApi("/api/inventory/transactions", "POST", {
        company_code,
        listId,
        item,
        type,
        qty,
        memo: memo.trim() || null,
        idempotencyKey
      });

      // Optimistic update
      setItems(prev => prev.map(p => {
        if (p.item_id === item.item_id) {
          let newQty = p.quantity;
          if (type === "IN") newQty += qty;
          else newQty -= qty;
          return { ...p, quantity: newQty };
        }
        return p;
      }));

      toast.success(`${type === "IN" ? "입고" : "출고"} 처리가 완료되었습니다.`);
    } catch (error: any) {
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

      toast.success("발주 요청 상신이 완료되었습니다.");
    } catch (e: any) {
      console.error(e);
      toast.error(e.message || "발주 요청 실패");
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  const deferredSearch = useDeferredValue(searchQuery);

  const filteredItems = useMemo(() => {
    setCurrentPage(1);
    return items.filter(item =>
      item.item_name.toLowerCase().includes(deferredSearch.toLowerCase()) ||
      (item.sku_code || "").toLowerCase().includes(deferredSearch.toLowerCase())
    );
  }, [items, deferredSearch]);

  const sortedItems = useMemo(() => {
    return [...filteredItems].sort((a, b) => {
      let aVal: any = a[sortColumn];
      let bVal: any = b[sortColumn];

      if (sortColumn === "status") {
        const today = new Date(); today.setHours(0,0,0,0);
        const getStatusText = (it: Item) => {
          const isExpired = it.expiration_date && new Date(it.expiration_date) < today;
          const isExpiring = it.expiration_date && !isExpired && Math.ceil((new Date(it.expiration_date).getTime() - today.getTime()) / (1000 * 60 * 60 * 24)) <= 30;
          return isExpired ? "만료됨" : (isExpiring ? "임박" : (it.status || "정상"));
        };
        aVal = getStatusText(a);
        bVal = getStatusText(b);
      }

      if (typeof aVal === "number" && typeof bVal === "number") {
        return sortDirection === "asc" ? aVal - bVal : bVal - aVal;
      }
      return sortDirection === "asc"
        ? String(aVal || "").localeCompare(String(bVal || ""))
        : String(bVal || "").localeCompare(String(aVal || ""));
    });
  }, [filteredItems, sortColumn, sortDirection]);

  const paginatedItems = useMemo(() => {
    return sortedItems.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  }, [sortedItems, currentPage]);

  const totalPages = Math.max(1, Math.ceil(sortedItems.length / itemsPerPage));

  return {
    items,
    loading,
    searchQuery,
    setSearchQuery,
    indexError,
    editingId,
    setEditingId,
    editField,
    setEditField,
    editValue,
    setEditValue,
    inputRef,
    isAdding,
    setIsAdding,
    isAddingItem,
    setIsAddingItem,
    newItem,
    setNewItem,
    isSubmittingTx,
    isSubmittingOrder,
    itemToDelete,
    setItemToDelete,
    isMoveModalOpen,
    setIsMoveModalOpen,
    targetMoveFolder,
    setTargetMoveFolder,
    selectedItemIds,
    setSelectedItemIds,
    lastSelectedId,
    setLastSelectedId,
    sortColumn,
    sortDirection,
    handleSort,
    sortedItems,
    paginatedItems,
    currentPage,
    setCurrentPage,
    totalPages,
    totalCount: sortedItems.length,
    itemsPerPage,
    company_code,
    clients,
    handleSaveEdit,
    handleSaveQuantityAndUnit,
    handleAddNewItem,
    handleDeleteItem,
    handleMoveItems,
    handleTransactionSubmit,
    handleOrderSubmit,
  };
}
