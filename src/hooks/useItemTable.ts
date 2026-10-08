import { useState, useEffect, useDeferredValue, useMemo, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import type { Item as BaseItem } from "./item/types";
export interface Item extends BaseItem {
  lead_time_days?: number;
  moq?: number;
}
import { toast } from "sonner";
import { useItemPagination } from "./useItemPagination";
import { useOfflineDispatcher } from "./useOfflineDispatcher";
import { collection, query, getDocs, limit } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useItemTableActions } from "./item/useItemTableActions";
export type EditableItemField = "quantity" | "safety_stock" | "max_stock" | "expiration_date" | "price" | "target_client" | "sku_code" | "spec" | "location" | "lead_time_days" | "moq";

export function useItemTable(listId: string, folderId: string) {
  const { appUser } = useAuth();
  const company_code = appUser?.company_code;
  const { items, loading, indexError, refresh, setItems } = useItemPagination(company_code ?? undefined, listId, folderId);
  const { dispatchApi } = useOfflineDispatcher();
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 50;
  const [searchQuery, setSearchQuery] = useState("");
  const [clients, setClients] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    if (!company_code) return;
    const fetchClients = async () => {
      try {
        const snap = await getDocs(query(collection(db, "Companies", company_code, "Clients"), limit(100)));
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
  const [editField, setEditField] = useState<EditableItemField | null>(null);
  const [editValue, setEditValue] = useState<string>("");
  const inputRef = useRef<HTMLInputElement>(null);
  // New Item
  const [isAdding, setIsAdding] = useState(false);
  const [isAddingItem, setIsAddingItem] = useState(false);
  const [newItem, setNewItem] = useState({
    item_name: "",
    spec: "",
    location: "",
    item_type: "원자재",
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
  };  const { handleSaveEdit, handleSaveQuantityAndUnit, handleAddNewItem, handleDeleteItem, handleMoveItems, handleTransactionSubmit, handleOrderSubmit } = useItemTableActions({
    company_code,
    dispatchApi,
    editField,
    isAddingItem,
    items,
    newItem,
    refresh,
    selectedItemIds,
    setEditField,
    setEditingId,
    setIsAdding,
    setIsAddingItem,
    setIsMoveModalOpen,
    setIsSubmittingOrder,
    setIsSubmittingTx,
    setItemToDelete,
    setItems,
    setNewItem,
    setSelectedItemIds,
    listId,
    folderId,
  });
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
        ? String(aVal || "").localeCompare(String(bVal || ""), "ko", { numeric: true })
        : String(bVal || "").localeCompare(String(aVal || ""), "ko", { numeric: true });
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
