import { useState, useEffect, useDeferredValue, useMemo, useRef } from "react";
import { collection, query, onSnapshot, doc, runTransaction, where, addDoc, updateDoc, serverTimestamp, writeBatch, deleteDoc, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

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
  const companyCode = appUser?.company_code;

  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [indexError, setIndexError] = useState<string | null>(null);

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

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 50;

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery]);

  // Sort
  const [sortColumn, setSortColumn] = useState<"item_name" | "sku_code" | "quantity" | "safety_stock" | "status" | "expiration_date" | "target_client" | "price">("item_name");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");

  // Fetch Items
  useEffect(() => {
    if (!companyCode || !listId || !folderId) return;
    setLoading(true);
    setIndexError(null);

    let itemsQuery: any;
    if (folderId === "all") {
      itemsQuery = query(collection(db, "Companies", companyCode, "Lists", listId, "Items"));
    } else {
      itemsQuery = query(
        collection(db, "Companies", companyCode, "Lists", listId, "Items"),
        where("folder_id", "==", folderId)
      );
    }

    const unsubscribe = onSnapshot(itemsQuery, (snapshot: any) => {
      const data = snapshot.docs.map(doc => ({
        item_id: doc.id,
        ...doc.data()
      })) as Item[];
      setItems(data);
      setLoading(false);
    }, (error: any) => {
      console.error(error);
      setLoading(false);
      if (error.message && error.message.includes("indexes?create")) {
        setIndexError(error.message);
      }
    });

    return () => unsubscribe();
  }, [companyCode, listId, folderId]);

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
    if (!companyCode || !listId) return;
    const cleanVal = value.trim();
    if (!cleanVal && field !== "expiration_date" && field !== "target_client" && field !== "sku_code") {
      toast.error("값을 입력해주세요.");
      return;
    }

    try {
      const docRef = doc(db, "Companies", companyCode, "Lists", listId, "Items", item.item_id);
      let updatePayload: any = {};

      if (field === "quantity" || field === "safety_stock" || field === "max_stock" || field === "price") {
        const num = Number(cleanVal);
        if (isNaN(num)) {
          toast.error("숫자 형식으로 입력해주세요.");
          return;
        }
        updatePayload[field] = num;
      } else {
        updatePayload[field!] = cleanVal;
      }

      updatePayload.updated_at = serverTimestamp();
      await updateDoc(docRef, updatePayload);
      toast.success("수정 사항이 저장되었습니다.");
    } catch (e) {
      console.error(e);
      toast.error("저장 중 오류가 발생했습니다.");
    } finally {
      setEditingId(null);
      setEditField(null);
    }
  };

  const handleSaveQuantityAndUnit = async (item: Item, qty: number, unit: string) => {
    if (!companyCode || !listId) return;
    if (isNaN(qty)) {
      toast.error("숫자 형식으로 입력해주세요.");
      return;
    }
    try {
      const docRef = doc(db, "Companies", companyCode, "Lists", listId, "Items", item.item_id);
      
      const safetyStock = item.safety_stock || 0;
      const status = qty <= safetyStock ? (qty === 0 ? "품절" : "부족") : "정상";
      
      await runTransaction(db, async (transaction) => {
        const itemDoc = await transaction.get(docRef);
        if (!itemDoc.exists()) throw new Error("Document does not exist!");
        
        const currentQty = itemDoc.data().quantity || 0;
        
        transaction.update(docRef, {
          quantity: qty,
          unit: unit,
          status: status,
          updated_at: serverTimestamp()
        });

        // Add history log only if quantity actually changed
        if (currentQty !== qty) {
          const type = qty > currentQty ? "IN" : "OUT";
          const diff = Math.abs(qty - currentQty);
          const txLogRef = doc(collection(db, "Companies", companyCode, "Inventory_Transactions"));
          transaction.set(txLogRef, {
            company_code: companyCode,
            list_id: listId,
            item_id: item.item_id,
            item_name: item.item_name,
            sku_code: item.sku_code || null,
            type,
            quantity: diff,
            prev_quantity: currentQty,
            next_quantity: qty,
            memo: "관리자 직접 재고수정",
            created_at: serverTimestamp(),
            created_by: appUser?.uid || null,
            manager_name: appUser?.user_name || null
          });
        }
      });
      
      toast.success("수량 및 단위가 저장되었습니다.");
    } catch (e) {
      console.error(e);
      toast.error("저장 중 오류가 발생했습니다.");
    } finally {
      setEditingId(null);
      setEditField(null);
    }
  };

  const handleAddNewItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyCode || !listId || !folderId || isAddingItem) return;
    if (!newItem.item_name.trim()) {
      toast.error("품명을 입력해주세요.");
      return;
    }

    setIsAddingItem(true);
    try {
      await addDoc(collection(db, "Companies", companyCode, "Lists", listId, "Items"), {
        folder_id: folderId,
        company_code: companyCode,
        item_name: newItem.item_name.trim(),
        sku_code: newItem.sku_code.trim(),
        quantity: newItem.quantity,
        price: newItem.price,
        unit: newItem.unit.trim() || "개",
        safety_stock: newItem.safety_stock,
        max_stock: newItem.max_stock,
        expiration_date: newItem.expiration_date || null,
        target_client: newItem.target_client || null,
        status: newItem.quantity <= newItem.safety_stock ? (newItem.quantity === 0 ? "품절" : "부족") : "정상",
        created_at: serverTimestamp(),
        updated_at: serverTimestamp()
      });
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
    } catch (error) {
      console.error(error);
      toast.error("자재 등록 실패");
    } finally {
      setIsAddingItem(false);
    }
  };

  const handleDeleteItem = async (item: Item) => {
    if (!companyCode || !listId) return;
    try {
      await deleteDoc(doc(db, "Companies", companyCode, "Lists", listId, "Items", item.item_id));
      toast.success(`"${item.item_name}" 자재가 삭제되었습니다.`);
      
      const newSelected = new Set(selectedItemIds);
      newSelected.delete(item.item_id);
      setSelectedItemIds(newSelected);
    } catch (e) {
      console.error(e);
      toast.error("삭제 실패");
    } finally {
      setItemToDelete(null);
    }
  };

  const handleMoveItems = async (targetFolderId: string) => {
    if (!companyCode || !listId || selectedItemIds.size === 0) return;
    try {
      const batch = writeBatch(db);
      selectedItemIds.forEach(id => {
        const ref = doc(db, "Companies", companyCode, "Lists", listId, "Items", id);
        batch.update(ref, {
          folder_id: targetFolderId,
          updated_at: serverTimestamp()
        });
      });
      await batch.commit();
      toast.success(`${selectedItemIds.size}개 자재가 이동되었습니다.`);
      setSelectedItemIds(new Set());
      setIsMoveModalOpen(false);
    } catch (e) {
      console.error(e);
      toast.error("이동 중 오류 발생");
    }
  };

  const handleTransactionSubmit = async (item: Item, type: "IN" | "OUT", qtyStr: string, memo: string) => {
    if (!companyCode || !listId) return;
    const qty = Number(qtyStr);
    if (!qty || qty <= 0) {
      toast.error("올바른 수량을 입력해주세요.");
      return;
    }

    setIsSubmittingTx(true);
    try {
      const itemRef = doc(db, "Companies", companyCode, "Lists", listId, "Items", item.item_id);
      
      await runTransaction(db, async (transaction) => {
        const itemDoc = await transaction.get(itemRef);
        if (!itemDoc.exists()) throw new Error("Document does not exist!");
        
        const currentQty = itemDoc.data().quantity || 0;
        let newQty = currentQty;
        if (type === "IN") {
          newQty += qty;
        } else {
          if (currentQty < qty) throw new Error("재고가 부족합니다.");
          newQty -= qty;
        }

        const safetyStock = itemDoc.data().safety_stock || 0;
        const status = newQty <= safetyStock ? (newQty === 0 ? "품절" : "부족") : "정상";

        transaction.update(itemRef, {
          quantity: newQty,
          status,
          updated_at: serverTimestamp()
        });

        // Add history log
        const txLogRef = doc(collection(db, "Companies", companyCode, "Inventory_Transactions"));
        transaction.set(txLogRef, {
          company_code: companyCode,
          list_id: listId,
          item_id: item.item_id,
          item_name: item.item_name,
          sku_code: item.sku_code || null,
          type,
          quantity: qty,
          prev_quantity: currentQty,
          next_quantity: newQty,
          memo: memo.trim() || null,
          created_at: serverTimestamp(),
          created_by: appUser?.uid || null,
          manager_name: appUser?.user_name || null
        });
      });

      toast.success(`${type === "IN" ? "입고" : "출고"} 처리가 완료되었습니다.`);
    } catch (error: any) {
      console.error(error);
      toast.error(error.message || "트랜잭션 처리 실패");
    } finally {
      setIsSubmittingTx(false);
    }
  };

  const handleOrderSubmit = async (item: Item, orderQtyStr: string, orderClient: string, managerName: string) => {
    if (!companyCode) return;
    const qty = Number(orderQtyStr);
    if (!qty || qty <= 0) {
      toast.error("올바른 수량을 입력해주세요.");
      return;
    }

    setIsSubmittingOrder(true);
    try {
      await addDoc(collection(db, "Companies", companyCode, "OrderRequests"), {
        company_code: companyCode,
        item_id: item.item_id,
        item_name: item.item_name,
        sku_code: item.sku_code || null,
        quantity: qty,
        unit: item.unit || "개",
        client_name: orderClient || null,
        manager_name: managerName || null,
        status: "PENDING",
        created_at: serverTimestamp(),
        created_by: appUser?.uid || null
      });
      toast.success("발주 요청 상신이 완료되었습니다.");
    } catch (e) {
      console.error(e);
      toast.error("발주 요청 실패");
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  const deferredSearch = useDeferredValue(searchQuery);

  const filteredItems = useMemo(() => {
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
    currentPage,
    setCurrentPage,
    sortColumn,
    sortDirection,
    handleSort,
    paginatedItems,
    totalPages,
    companyCode,
    handleSaveEdit,
    handleSaveQuantityAndUnit,
    handleAddNewItem,
    handleDeleteItem,
    handleMoveItems,
    handleTransactionSubmit,
    handleOrderSubmit,
  };
}
