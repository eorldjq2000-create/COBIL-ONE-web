"use client"

import { useEffect, useState, useRef, useDeferredValue } from "react"
import { collection, query, onSnapshot, doc, runTransaction, where, addDoc, updateDoc, serverTimestamp, orderBy, getDocs, writeBatch, deleteDoc, getDoc, setDoc } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { Search, Plus, Save, X, Edit2, Wrench, Trash2, Minus, FileCheck, ArrowUp, ArrowDown, Printer, FolderClosed, CreditCard, AlertTriangle } from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/contexts/AuthContext"
import { printItems } from "@/lib/printUtils"
import { getPlanLimits } from "@/lib/planLimits"

interface Item {
  item_id: string
  folder_id: string
  item_name: string
  sku_code: string
  quantity: number
  unit: string
  safety_stock: number
  status: string
  updated_at: any
  expiration_date?: string
  target_client?: string
  max_stock?: number
  price?: number
}

interface ItemTableProps {
  listId: string
  folderId: string
  folderType?: "GENERAL" | "CONSUMABLE"
  folders?: { folder_id: string, folder_name: string, folder_type?: "GENERAL" | "CONSUMABLE" }[]
}

export default function ItemTable({ listId, folderId, folderType = "GENERAL", folders }: ItemTableProps) {
  const { appUser } = useAuth()
  const companyCode = appUser?.company_code
  const [items, setItems] = useState<Item[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState("")
  const [indexError, setIndexError] = useState<string | null>(null)

  // Inline Edit State
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editField, setEditField] = useState<"quantity" | "safety_stock" | "max_stock" | "expiration_date" | "price" | "target_client" | "sku_code" | null>(null)
  const [editValue, setEditValue] = useState<string>("")
  const inputRef = useRef<HTMLInputElement>(null)

  // New Item State
  const [isAdding, setIsAdding] = useState(false)
  const [isAddingItem, setIsAddingItem] = useState(false)
  const [newItem, setNewItem] = useState({ item_name: "", sku_code: "", quantity: 0, price: 0, unit: "개", safety_stock: 10, max_stock: 0, expiration_date: "", target_client: "" })

  // Loading states for actions
  const [isSubmittingTx, setIsSubmittingTx] = useState(false)
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false)

  // Delete State
  const [itemToDelete, setItemToDelete] = useState<Item | null>(null)

  // Move State
  const [isMoveModalOpen, setIsMoveModalOpen] = useState(false)
  const [targetMoveFolder, setTargetMoveFolder] = useState<string>("")

  // Multi-Select State
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(new Set())
  const [lastSelectedId, setLastSelectedId] = useState<string | null>(null)

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1)
  const itemsPerPage = 50

  // 검색어 변경 시 1페이지로 리셋
  useEffect(() => {
    setCurrentPage(1)
  }, [searchQuery])

  // Sort State
  const [sortColumn, setSortColumn] = useState<"item_name" | "sku_code" | "quantity" | "safety_stock" | "status" | "expiration_date" | "target_client" | "price">("item_name")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc")

  const handleSort = (col: typeof sortColumn) => {
    if (sortColumn === col) {
      setSortDirection(prev => prev === "asc" ? "desc" : "asc")
    } else {
      setSortColumn(col)
      setSortDirection("asc")
    }
  }

  const SortIcon = ({ col }: { col: typeof sortColumn }) => {
    if (sortColumn !== col) return <span className="ml-1 text-neutral-300 dark:text-neutral-600"><ArrowUp className="w-3 h-3 inline-block" /></span>
    return sortDirection === "asc"
      ? <ArrowUp className="w-3.5 h-3.5 inline-block ml-1 text-blue-500" />
      : <ArrowDown className="w-3.5 h-3.5 inline-block ml-1 text-blue-500" />
  }

  // Transaction State
  const [transactionItem, setTransactionItem] = useState<Item | null>(null)
  const [transactionType, setTransactionType] = useState<"IN" | "OUT" | null>(null)
  const [transactionQty, setTransactionQty] = useState<number | "">("")
  const [transactionTarget, setTransactionTarget] = useState("")
  const [transactionMemo, setTransactionMemo] = useState("")

  // Clients
  const [clients, setClients] = useState<{id: string, name: string}[]>([])

  // Order State
  const [orderItem, setOrderItem] = useState<Item | null>(null)
  const [orderQty, setOrderQty] = useState<number | "">("")
  const [orderClient, setOrderClient] = useState("")

  // Price Change State
  const [isUpdating, setIsUpdating] = useState(false);
  const [priceChangeModal, setPriceChangeModal] = useState<{
    isOpen: boolean;
    item: Item | null;
    newPrice: number;
    targetScope: 'CURRENT' | 'ALL' | 'BRANCH';
    targetBranchId: string;
  }>({ isOpen: false, item: null, newPrice: 0, targetScope: 'CURRENT', targetBranchId: '' });

  // Add branches and warehouses
  const [allWarehouses, setAllWarehouses] = useState<{id: string, name: string, branch_id?: string}[]>([])
  const [allBranches, setAllBranches] = useState<string[]>([])

  // Duplicate Check Modal State
  const [duplicateMergeItems, setDuplicateMergeItems] = useState<Item[] | null>(null);
  const [selectedMergeIds, setSelectedMergeIds] = useState<Set<string>>(new Set());
  const [pendingNewItem, setPendingNewItem] = useState<any>(null);

  useEffect(() => {
    if (!db || !companyCode) return

    // Fetch Clients
    const unsubscribeClients = onSnapshot(query(collection(db, "Companies", companyCode, "Clients")), (snap) => {
      setClients(snap.docs.map(doc => ({id: doc.id, name: doc.data().client_name})))
    })

    // Fetch All Warehouses for price update
    const unsubscribeWarehouses = onSnapshot(query(collection(db, "Companies", companyCode, "Inventory_Lists")), (snap) => {
      const whData = snap.docs.map(doc => ({id: doc.id, name: doc.data().list_name, branch_id: doc.data().branch_id || '본사'}));
      setAllWarehouses(whData);
      const branches = Array.from(new Set(whData.map(w => w.branch_id)));
      setAllBranches(branches);
    })

    let q;
    const itemsRef = collection(db, "Companies", companyCode, "Lists", listId, "Items")
    if (folderId === "all") {
      q = query(itemsRef, orderBy("item_name"))
    } else {
      q = query(itemsRef, where("folder_id", "==", folderId), orderBy("item_name"))
    }

    const offlineTimeout = setTimeout(() => {
      setLoading(prev => {
        if (prev) {
          if (typeof window !== "undefined" && !navigator.onLine) {
            toast.warning("오프라인 상태입니다. 이 창고는 이전에 방문한 적이 없어 캐시 데이터가 없습니다.");
          }
          return false;
        }
        return prev;
      });
    }, 2000);

    const unsubscribe = onSnapshot(q, (snapshot: any) => {
      if (offlineTimeout) clearTimeout(offlineTimeout)
      const data = snapshot.docs.map(doc => ({ item_id: doc.id, ...doc.data() })) as Item[]
      setItems(data)
      setIndexError(null)
      setLoading(false)
    }, (error: any) => {
      if (offlineTimeout) clearTimeout(offlineTimeout)
      console.error(error)
      if (error.message && (error.message.includes("FAILED_PRECONDITION") || error.message.includes("requires an index"))) {
        const urlMatch = error.message.match(/(https:\/\/console\.firebase\.google\.com[^\s]+)/)
        if (urlMatch) {
          setIndexError(urlMatch[0])
        }
      } else {
        toast.error(`자재 목록 로드 실패: ${error.message}`)
      }
      setLoading(false)
    })

    return () => {
      if (offlineTimeout) clearTimeout(offlineTimeout)
      unsubscribeClients()
      unsubscribe()
    }
  }, [listId, folderId, companyCode])

  useEffect(() => {
    if (editingId && inputRef.current) {
      inputRef.current.focus()
      inputRef.current.select()
    }
  }, [editingId, editField])

  const calculateStatus = (qty: number, safety: number) => {
    if (qty === 0) return "품절"
    if (qty < safety) return "부족"
    return "정상"
  }

  // 표시 전용: 유통기한 만료 여부를 저장 status보다 우선 판단
  const getDisplayStatus = (item: Item): string => {
    if (item.expiration_date) {
      const today = new Date()
      today.setHours(0, 0, 0, 0)
      const exp = new Date(item.expiration_date)
      if (exp < today) return "만료됨"
    }
    return item.status || calculateStatus(item.quantity, item.safety_stock)
  }

  const handleDoubleClick = (item: Item, field: "quantity" | "safety_stock" | "max_stock" | "expiration_date" | "price" | "target_client" | "sku_code") => {
    setEditingId(item.item_id)
    setEditField(field)
    setEditValue(item[field] ? item[field]!.toString() : "")
  }

  const handleSaveEdit = async (item: Item) => {
    if (!editingId || !editField) return
    
    let updateData: any = {}
    
    if (editField === "quantity" || editField === "safety_stock" || editField === "max_stock" || editField === "price") {
      const numValue = parseInt(editValue, 10)
      if (isNaN(numValue) || numValue < 0) {
        toast.error("유효한 양수를 입력해주세요.")
        setEditingId(null)
        setEditField(null)
        return
      }
      if (numValue === item[editField]) {
        setEditingId(null)
        setEditField(null)
        return
      }
      
      if (editField === "price") {
        setPriceChangeModal({
          isOpen: true,
          item,
          newPrice: numValue,
          targetScope: 'CURRENT',
          targetBranchId: allBranches[0] || '본사'
        });
        return; // 가격 변경 모달 띄우고 중단
      }

      updateData[editField] = numValue
    } else if (editField === "expiration_date") {
      if (editValue === item[editField]) {
        setEditingId(null)
        setEditField(null)
        return
      }
      updateData[editField] = editValue
    } else if (editField === "target_client" || editField === "sku_code") {
      if (editValue.trim() === item[editField]) {
        setEditingId(null)
        setEditField(null)
        return
      }
      updateData[editField] = editValue.trim()
    }

    if (!companyCode) return
    const itemRef = doc(db, "Companies", companyCode, "Lists", listId, "Items", item.item_id)
    
    // Optimistic UI Update (Locally)
    const originalItems = [...items]
    const updatedItems = items.map(i => {
      if (i.item_id === item.item_id) {
        const updated = { ...i, ...updateData }
        if (editField === "quantity" || editField === "safety_stock") {
          updated.status = calculateStatus(updated.quantity, updated.safety_stock)
        }
        return updated
      }
      return i
    })
    setItems(updatedItems)
    setEditingId(null)
    setEditField(null)

    // Transaction for concurrent safe update
    try {
      await runTransaction(db, async (transaction) => {
        const itemDoc = await transaction.get(itemRef)
        if (!itemDoc.exists()) {
          throw "Document does not exist!"
        }

        // We only update the field that changed to prevent overwriting other fields someone else might have changed
        const currentData = itemDoc.data()
        
        let txUpdateData: any = { updated_at: serverTimestamp() }
        
        if (editField === "quantity" || editField === "safety_stock" || editField === "max_stock") {
          const numValue = updateData[editField]
          const newQty = editField === "quantity" ? numValue : currentData.quantity
          const newSafety = editField === "safety_stock" ? numValue : currentData.safety_stock
          txUpdateData[editField] = numValue
          if (editField !== "max_stock") {
            txUpdateData.status = calculateStatus(newQty, newSafety)
          }
        } else if (editField === "expiration_date" || editField === "target_client" || editField === "sku_code") {
          txUpdateData[editField] = updateData[editField]
        }

        transaction.update(itemRef, txUpdateData)
      })
      toast.success("업데이트 완료")
    } catch (e) {
      console.error(e)
      toast.error("업데이트 실패. 이전 데이터로 복구합니다.")
      setItems(originalItems) // Rollback
    }
  }

  const handleConfirmPriceChange = async () => {
    const { item, newPrice, targetScope, targetBranchId } = priceChangeModal;
    if (!item || !companyCode) return;
    
    setIsUpdating(true);
    try {
      let targetWarehouses: string[] = [];
      if (targetScope === 'CURRENT') {
        targetWarehouses = [listId];
      } else if (targetScope === 'ALL') {
        targetWarehouses = allWarehouses.map(w => w.id);
      } else if (targetScope === 'BRANCH') {
        targetWarehouses = allWarehouses.filter(w => (w.branch_id || '본사') === targetBranchId).map(w => w.id);
      }

      const batch = writeBatch(db);
      let count = 0;
      
      for (const wId of targetWarehouses) {
        const q = query(
          collection(db, "Companies", companyCode, "Lists", wId, "Items"),
          where("item_name", "==", item.item_name)
        );
        const snap = await getDocs(q);
        snap.forEach(docSnap => {
          batch.update(docSnap.ref, { price: newPrice });
          count++;
          
          if (wId === listId && docSnap.id === item.item_id) {
             setItems(prev => prev.map(i => i.item_id === item.item_id ? { ...i, price: newPrice } : i));
          }
        });
      }
      
      if (count > 0) {
        await batch.commit();
        toast.success(`총 ${count}개의 물품 가격이 변경되었습니다.`);
      }
      
    } catch (e) {
      console.error(e);
      toast.error('단가 변경에 실패했습니다.');
    } finally {
      setIsUpdating(false);
      setEditingId(null);
      setEditField(null);
      setPriceChangeModal({ isOpen: false, item: null, newPrice: 0, targetScope: 'CURRENT', targetBranchId: '' });
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent, item: Item) => {
    if (e.key === "Enter") {
      handleSaveEdit(item)
    } else if (e.key === "Escape") {
      setEditingId(null)
      setEditField(null)
    }
  }

  const openTransactionModal = (item: Item, type: "IN" | "OUT") => {
    setTransactionItem(item)
    setTransactionType(type)
    setTransactionQty("")
    setTransactionTarget("")
    setTransactionMemo("")
  }

  const handleConfirmTransaction = async () => {
    if (!transactionItem || !transactionType) return;
    
    const qtyNum = Number(transactionQty);
    if (isNaN(qtyNum) || qtyNum <= 0) {
      toast.error("올바른 수량을 입력해주세요.");
      return;
    }
    
    if (!transactionTarget.trim()) {
      toast.error("거래처/현장명을 입력해주세요.");
      return;
    }

    const isOut = transactionType === "OUT";
    if (isOut && transactionItem.quantity < qtyNum) {
      toast.error("현재 재고보다 출고 수량이 많습니다.");
      return;
    }

    setIsSubmittingTx(true);

    const delta = isOut ? -qtyNum : qtyNum;
    const newQty = transactionItem.quantity + delta;
    
    // Optimistic Update
    const originalItems = [...items];
    setItems(items.map(i => 
      i.item_id === transactionItem.item_id 
        ? { ...i, quantity: newQty, status: calculateStatus(newQty, i.safety_stock) } 
        : i
    ));

    if (!companyCode) return;
    const itemRef = doc(db, "Companies", companyCode, "Lists", listId, "Items", transactionItem.item_id);
    const txRef = doc(collection(db, "Companies", companyCode, "Inventory_Transactions"));

    try {
      await runTransaction(db, async (t) => {
        // MUST READ ALL DATA BEFORE WRITING (Firestore Rules)
        const docSnap = await t.get(itemRef);
        if (!docSnap.exists()) throw "Missing document";
        
        let companySnap: any = null;
        if (appUser?.company_code) {
          companySnap = await t.get(doc(db, "Companies", appUser.company_code));
        }
        
        const currentQty = docSnap.data().quantity;
        if (isOut && currentQty < qtyNum) {
            throw "NOT_ENOUGH_STOCK";
        }
        
        const updatedQty = currentQty + delta;
        const status = calculateStatus(updatedQty, docSnap.data().safety_stock);
        
        t.update(itemRef, {
          quantity: updatedQty,
          status: status,
          updated_at: serverTimestamp()
        });

        const settings = companySnap?.exists() ? (companySnap.data().alarmSettings || { enableAbnormalQty: true, abnormalQtyThreshold: 100 }) : { enableAbnormalQty: true, abnormalQtyThreshold: 100 };
        const isAlarmTriggered = settings.enableAbnormalQty && qtyNum >= (settings.abnormalQtyThreshold || 100);

        // 1. Add to history
        t.set(txRef, {
          company_code: appUser?.company_code || null,
          list_id: listId,
          folder_id: transactionItem.folder_id || folderId,
          item_id: transactionItem.item_id,
          item_name: transactionItem.item_name,
          sku_code: transactionItem.sku_code || "",
          type: transactionType,
          quantity: qtyNum,
          target: transactionTarget.trim(),
          memo: transactionMemo.trim(),
          user_name: appUser?.user_name || "Unknown",
          month: new Date().toISOString().slice(0, 7),
          created_at: serverTimestamp(),
          is_alarm: isAlarmTriggered,
          is_read: isAlarmTriggered ? false : true,
          alarm_type: "ABNORMAL_QTY",
          alarm_message: `이상 수량 감지: [${transactionItem.item_name}] ${qtyNum}개 ${isOut ? '출고' : '입고'}`
        });

      });
      
      toast.success(isOut ? "출고 완료" : "입고 완료");
    } catch (error) {
      console.error(error);
      setItems(originalItems); // Rollback
      if (error === "NOT_ENOUGH_STOCK") {
          toast.error("다른 사용자가 변경하여 재고가 부족합니다.");
      } else {
          toast.error("처리에 실패했습니다.");
      }
    } finally {
      setIsSubmittingTx(false);
      setTransactionItem(null);
    }
  }

  const handleConfirmOrder = async () => {
    if (!orderItem || !orderQty || !orderClient.trim()) return
    const qtyNum = Number(orderQty)
    if (isNaN(qtyNum) || qtyNum <= 0) {
      toast.error("올바른 수량을 입력해주세요.")
      return
    }

    setIsSubmittingOrder(true)
    try {
      const nowStr = new Date().toISOString()
      const currentMonth = nowStr.slice(0, 7)
      const currentDate = nowStr.slice(0, 10)

      if (!companyCode) return;
      await addDoc(collection(db, "Companies", companyCode, "Orders"), {
        company_code: appUser?.company_code,
        list_id: listId,
        item_id: orderItem.item_id,
        item_name: orderItem.item_name,
        sku_code: orderItem.sku_code || "",
        unit: orderItem.unit,
        quantity: qtyNum,
        target_client: orderClient.trim(),
        requester_uid: appUser?.uid,
        requester_name: appUser?.user_name,
        requester_rank: appUser?.rank || "사원",
        status: "PENDING",
        created_at: serverTimestamp(),
        month: currentMonth,
        date: currentDate
      })
      toast.success("발주 결재가 요청되었습니다.")
      setOrderItem(null)
    } catch (e) {
      console.error(e)
      toast.error("발주 요청에 실패했습니다.")
    } finally {
      setIsSubmittingOrder(false)
    }
  }

  const handleAdjustQty = async (item: Item, delta: number) => {
    const newQty = Math.max(0, item.quantity + delta);
    if (newQty === item.quantity) return; // Prevent negative stock if already 0

    const originalItems = [...items];
    setItems(items.map(i => 
      i.item_id === item.item_id 
        ? { ...i, quantity: newQty, status: calculateStatus(newQty, i.safety_stock) } 
        : i
    ));

    try {
      if (!companyCode) return;
      const itemRef = doc(db, "Companies", companyCode, "Lists", listId, "Items", item.item_id);
      await runTransaction(db, async (t) => {
        const docSnap = await t.get(itemRef);
        if (!docSnap.exists()) throw "Missing document";
        
        const currentQty = docSnap.data().quantity;
        const updatedQty = Math.max(0, currentQty + delta);
        
        t.update(itemRef, {
          quantity: updatedQty,
          status: calculateStatus(updatedQty, docSnap.data().safety_stock),
          updated_at: serverTimestamp()
        });
      });
    } catch (error) {
      console.error(error);
      setItems(originalItems);
      toast.error("수량 변경에 실패했습니다.");
    }
  }

  const handleConfirmMove = async () => {
    if (selectedItemIds.size === 0 || !targetMoveFolder || !companyCode) return;
    
    // Determine target folder type
    let targetType = "GENERAL";
    if (targetMoveFolder !== "all") {
      const targetFolderObj = folders?.find(f => f.folder_id === targetMoveFolder);
      if (targetFolderObj) {
        targetType = targetFolderObj.folder_type || "GENERAL";
      }
    }

    // Validate types
    let hasInvalidMove = false;
    let errorMessage = "";

    for (const id of selectedItemIds) {
      const item = items.find(i => i.item_id === id);
      if (!item) continue;
      
      const isItemConsumable = !!item.expiration_date;
      const isTargetConsumable = targetType === "CONSUMABLE";

      if (targetMoveFolder !== "all") {
        if (isItemConsumable && !isTargetConsumable) {
          hasInvalidMove = true;
          errorMessage = "유통기한이 있는 소모품은 일반 자재 폴더로 이동할 수 없습니다.";
          break;
        }
        if (!isItemConsumable && isTargetConsumable) {
          hasInvalidMove = true;
          errorMessage = "일반 자재는 소모품 폴더로 이동할 수 없습니다.";
          break;
        }
      }
    }

    if (hasInvalidMove) {
      toast.error(errorMessage);
      return;
    }

    setIsSubmittingTx(true);
    try {
      const batch = writeBatch(db);
      selectedItemIds.forEach(id => {
        batch.update(doc(db, "Companies", companyCode, "Lists", listId, "Items", id), {
          folder_id: targetMoveFolder === "all" ? "unassigned" : targetMoveFolder
        });
      });
      await batch.commit();
      setSelectedItemIds(new Set());
      setIsMoveModalOpen(false);
      setTargetMoveFolder("");
      toast.success(`${selectedItemIds.size}개의 자재가 선택한 위치로 이동되었습니다.`);
    } catch (e) {
      console.error(e);
      toast.error("폴더 이동에 실패했습니다.");
    } finally {
      setIsSubmittingTx(false);
    }
  }

  const handleConfirmDelete = async () => {
    if (!itemToDelete) return;
    try {
      if (!companyCode) return;
      await deleteDoc(doc(db, "Companies", companyCode, "Lists", listId, "Items", itemToDelete.item_id));
      toast.success(`${itemToDelete.item_name} 삭제 완료`);
    } catch (error) {
      console.error(error);
      toast.error("삭제에 실패했습니다.");
    } finally {
      setItemToDelete(null);
    }
  }

  const executeAddItem = async (itemToSave: typeof newItem, mergeIds: string[]) => {
    setIsAddingItem(true)
    try {
      const targetFolderId = folderId === "all" ? "unassigned" : folderId
      
      const savePromise = (async () => {
        if (!companyCode) return;
        
        if (mergeIds.length > 0) {
          // Merge logic: find the first item to merge into, combine quantities, update to latest input
          const targetId = mergeIds[0];
          const targetItem = items.find(i => i.item_id === targetId);
          if (!targetItem) return;
          
          let sumQty = targetItem.quantity + itemToSave.quantity;
          const otherDeleteIds = mergeIds.slice(1);
          
          for (const delId of otherDeleteIds) {
            const delItem = items.find(i => i.item_id === delId);
            if (delItem) {
              sumQty += delItem.quantity;
            }
          }
          
          const newSafety = itemToSave.safety_stock;
          
          // 1. Update first item with combined quantity and latest details
          await updateDoc(doc(db, "Companies", companyCode, "Lists", listId, "Items", targetId), {
            quantity: sumQty,
            safety_stock: newSafety,
            max_stock: itemToSave.max_stock,
            price: itemToSave.price,
            unit: itemToSave.unit,
            sku_code: itemToSave.sku_code,
            target_client: itemToSave.target_client.trim(),
            expiration_date: itemToSave.expiration_date || targetItem.expiration_date || "",
            status: calculateStatus(sumQty, newSafety),
            updated_at: serverTimestamp()
          });
          
          // 2. Delete the rest of selected duplicates
          for (const delId of otherDeleteIds) {
            await deleteDoc(doc(db, "Companies", companyCode, "Lists", listId, "Items", delId));
          }
          
          // 3. Record transaction
          if (itemToSave.quantity > 0) {
            await addDoc(collection(db, "Companies", companyCode, "Inventory_Transactions"), {
              company_code: appUser?.company_code || null,
              list_id: listId,
              folder_id: targetItem.folder_id || folderId,
              item_id: targetId,
              item_name: targetItem.item_name,
              sku_code: itemToSave.sku_code || "",
              type: "IN",
              quantity: itemToSave.quantity,
              target: itemToSave.target_client.trim() || "초기 재고 등록 (중복 합산)",
              memo: `${mergeIds.length}개 항목 합산으로 재고 병합 및 최신화`,
              user_name: appUser?.user_name || "Unknown",
              month: new Date().toISOString().slice(0, 7),
              created_at: serverTimestamp()
            });
          }
        } else {
          // Add as brand new item
          let itemData: any = {
            company_code: appUser?.company_code || null,
            folder_id: targetFolderId,
            item_name: itemToSave.item_name,
            sku_code: itemToSave.sku_code,
            quantity: itemToSave.quantity,
            price: itemToSave.price,
            unit: itemToSave.unit,
            safety_stock: itemToSave.safety_stock,
            max_stock: itemToSave.max_stock,
            status: calculateStatus(itemToSave.quantity, itemToSave.safety_stock),
            target_client: itemToSave.target_client.trim(),
            updated_at: serverTimestamp()
          }
          
          if (folderType === "CONSUMABLE" || (folderId === "all" && itemToSave.expiration_date)) {
            itemData.expiration_date = itemToSave.expiration_date
          }

          const docRef = await addDoc(collection(db, "Companies", companyCode, "Lists", listId, "Items"), itemData)
          
          if (itemToSave.quantity > 0) {
            await addDoc(collection(db, "Companies", companyCode, "Inventory_Transactions"), {
              company_code: appUser?.company_code || null,
              list_id: listId,
              folder_id: targetFolderId,
              item_id: docRef.id,
              item_name: itemToSave.item_name,
              sku_code: itemToSave.sku_code || "",
              type: "IN",
              quantity: itemToSave.quantity,
              target: itemToSave.target_client.trim() || "초기 재고 등록",
              memo: "새 자재 등록 시 입력한 수량",
              user_name: appUser?.user_name || "Unknown",
              month: new Date().toISOString().slice(0, 7),
              created_at: serverTimestamp()
            });
          }
        }

        // --- 전 창고 단가 일괄 업데이트 ---
        if (companyCode && itemToSave.price > 0) {
          const batch = writeBatch(db);
          let updateCount = 0;
          const listsSnap = await getDocs(collection(db, "Companies", companyCode, "Lists"));
          for (const ld of listsSnap.docs) {
            const queries = [];
            queries.push(query(
              collection(db, "Companies", companyCode, "Lists", ld.id, "Items"),
              where("item_name", "==", itemToSave.item_name)
            ));
            if (itemToSave.sku_code.trim()) {
              queries.push(query(
                collection(db, "Companies", companyCode, "Lists", ld.id, "Items"),
                where("sku_code", "==", itemToSave.sku_code)
              ));
            }
            
            const snaps = await Promise.all(queries.map(q => getDocs(q)));
            const uniqueDocRefs = new Set<string>();
            snaps.forEach(snap => {
              snap.forEach(idoc => {
                const path = `Companies/${companyCode}/Lists/${ld.id}/Items/${idoc.id}`;
                if (!uniqueDocRefs.has(path)) {
                  uniqueDocRefs.add(path);
                  batch.update(doc(db, "Companies", companyCode, "Lists", ld.id, "Items", idoc.id), {
                    price: itemToSave.price,
                    updated_at: serverTimestamp()
                  });
                  updateCount++;
                }
              });
            });
          }
          if (updateCount > 0) {
            await batch.commit();
          }
        }
      })();

      if (typeof window !== "undefined" && !navigator.onLine) {
        toast.info("오프라인 상태입니다. 변경사항은 기기에 임시 저장됩니다.");
      } else {
        await Promise.race([
          savePromise,
          new Promise((_, reject) => setTimeout(() => reject(new Error("TIMEOUT")), 3000))
        ]).then(() => {
          toast.success(mergeIds.length > 0 ? "기존 자재에 재고가 성공적으로 합산 병합되었습니다." : "자재가 새롭게 추가되었습니다.");
        }).catch((err) => {
          if (err.message === "TIMEOUT") {
            toast.info("네트워크가 불안정하여 로컬에 우선 임시 저장되었습니다.");
          } else {
            throw err;
          }
        });
      }

      setNewItem({ item_name: "", sku_code: "", quantity: 0, price: 0, unit: "개", safety_stock: 10, max_stock: 100, expiration_date: "", target_client: "" })
      setIsAdding(false)
      setDuplicateMergeItems(null)
      setSelectedMergeIds(new Set())
      setPendingNewItem(null)
    } catch (e) {
      console.error(e)
      toast.error("처리 실패")
    } finally {
      setIsAddingItem(false)
    }
  }

  const handleAddItem = async () => {
    if (!newItem.item_name.trim()) {
      toast.error("자재명을 입력해주세요.")
      return
    }

    // Check duplicates matching name OR matching non-empty barcode in the current list
    const duplicates = items.filter(i => 
      i.item_name.trim() === newItem.item_name.trim() ||
      (newItem.sku_code.trim() !== "" && i.sku_code?.trim() === newItem.sku_code.trim())
    );

    if (duplicates.length > 0) {
      setDuplicateMergeItems(duplicates)
      setSelectedMergeIds(new Set(duplicates.map(d => d.item_id))) // Select all duplicates by default
      setPendingNewItem(newItem)
      return; // Wait for modal action
    }

    await executeAddItem(newItem, [])
  }

  const handleMergeDuplicates = async () => {
    toast.info("중복 데이터를 검색하여 병합합니다...")
    try {
      if (!companyCode) return
      const itemsRef = collection(db, "Companies", companyCode, "Lists", listId, "Items")
      // 폴더 상관없이 리스트 전체에서 중복을 찾아서 합칩니다.
      const snapshot = await getDocs(query(itemsRef)) 
      
      const itemMap = new Map<string, any[]>()
      
      snapshot.docs.forEach(docSnap => {
        const data = docSnap.data()
        const key = `${data.item_name}_${data.sku_code || ""}`
        if (!itemMap.has(key)) {
          itemMap.set(key, [])
        }
        itemMap.get(key)!.push({ id: docSnap.id, ...data })
      })

      const batch = writeBatch(db)
      let mergeCount = 0

      itemMap.forEach((duplicates, key) => {
        if (duplicates.length > 1) {
          const keepItem = duplicates[0]
          let totalQty = 0
          
          duplicates.forEach(d => {
            totalQty += Number(d.quantity || 0)
          })

          const newStatus = calculateStatus(totalQty, keepItem.safety_stock)
          batch.update(doc(db, "Companies", companyCode, "Lists", listId, "Items", keepItem.id), {
            quantity: totalQty,
            status: newStatus,
            updated_at: serverTimestamp()
          })

          for (let i = 1; i < duplicates.length; i++) {
            batch.delete(doc(db, "Companies", companyCode, "Lists", listId, "Items", duplicates[i].id))
          }
          mergeCount++
        }
      })

      if (mergeCount > 0) {
        await batch.commit()
        toast.success(`총 ${mergeCount}종류의 중복 자재를 성공적으로 병합했습니다!`)
      } else {
        toast.success("병합할 중복 자재가 없습니다.")
      }
    } catch (e) {
      console.error(e)
      toast.error("중복 병합 실패")
    }
  }

  const deferredSearchQuery = useDeferredValue(searchQuery);

  const filteredItems = items.filter(item => 
    item.item_name.toLowerCase().includes(deferredSearchQuery.toLowerCase()) || 
    item.sku_code?.toLowerCase().includes(deferredSearchQuery.toLowerCase())
  )

  const sortedItems = [...filteredItems].sort((a, b) => {
    let aVal: any = sortColumn === "status" ? getDisplayStatus(a) : (a[sortColumn] ?? "")
    let bVal: any = sortColumn === "status" ? getDisplayStatus(b) : (b[sortColumn] ?? "")
    if (typeof aVal === "number" && typeof bVal === "number") {
      return sortDirection === "asc" ? aVal - bVal : bVal - aVal
    }
    return sortDirection === "asc"
      ? String(aVal).localeCompare(String(bVal))
      : String(bVal).localeCompare(String(aVal))
  })

  const totalPages = Math.max(1, Math.ceil(sortedItems.length / itemsPerPage))
  const paginatedItems = sortedItems.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)

  const handleRowClick = (e: React.MouseEvent, itemId: string) => {
    // 버튼, 인풋 클릭 시 행 선택 방지
    const target = e.target as HTMLElement;
    if (target.tagName.toLowerCase() === 'input' || target.tagName.toLowerCase() === 'button' || target.closest('button')) {
      return;
    }
    if (editingId) return;

    const isCtrl = e.ctrlKey || e.metaKey;
    const isShift = e.shiftKey;
    
    if (isShift && lastSelectedId) {
      const currentIndex = sortedItems.findIndex(i => i.item_id === itemId);
      const lastIndex = sortedItems.findIndex(i => i.item_id === lastSelectedId);
      if (currentIndex !== -1 && lastIndex !== -1) {
        const start = Math.min(currentIndex, lastIndex);
        const end = Math.max(currentIndex, lastIndex);
        const newSelected = isCtrl ? new Set(selectedItemIds) : new Set<string>();
        for (let i = start; i <= end; i++) {
          newSelected.add(sortedItems[i].item_id);
        }
        setSelectedItemIds(newSelected);
        return;
      }
    }

    const newSelected = new Set(selectedItemIds);
    if (isCtrl) {
      if (newSelected.has(itemId)) {
        newSelected.delete(itemId);
      } else {
        newSelected.add(itemId);
      }
    } else {
      if (!newSelected.has(itemId) || newSelected.size > 1) {
        newSelected.clear();
        newSelected.add(itemId);
      } else {
        newSelected.delete(itemId);
      }
    }
    setSelectedItemIds(newSelected);
    setLastSelectedId(itemId);
  }

  const toggleSelectAll = () => {
    if (selectedItemIds.size === paginatedItems.length && paginatedItems.length > 0) {
      setSelectedItemIds(new Set());
    } else {
      setSelectedItemIds(new Set(paginatedItems.map(i => i.item_id)));
    }
  }

  const handlePrint = () => {
    if (sortedItems.length === 0) {
      toast.error("인쇄할 재고 데이터가 없습니다.");
      return;
    }
    toast.info("인쇄 준비 중입니다...");
    const title = folderId === "all" ? "전체 폴더 자재 내역" : "창고 자재 내역";
    printItems(title, sortedItems, true);
  };

  const handleBulkDelete = async () => {
    if (selectedItemIds.size === 0) return;
    if (confirm(`선택한 ${selectedItemIds.size}개의 자재를 삭제하시겠습니까?\n이 작업은 되돌릴 수 없습니다.`)) {
      try {
        if (!companyCode) return;
        const batch = writeBatch(db);
        selectedItemIds.forEach(id => {
          batch.delete(doc(db, "Companies", companyCode, "Lists", listId, "Items", id));
        });
        await batch.commit();
        setSelectedItemIds(new Set());
        toast.success("선택한 항목들이 삭제되었습니다.");
      } catch (e) {
        console.error(e);
        toast.error("일괄 삭제 실패");
      }
    }
  }

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "정상": return <span className="px-2.5 py-1 bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400 rounded-full text-xs font-bold">정상</span>
      case "부족": return <span className="px-2.5 py-1 bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-400 rounded-full text-xs font-bold animate-pulse">부족</span>
      case "품절": return <span className="px-2.5 py-1 bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400 rounded-full text-xs font-bold">품절</span>
      case "만료됨": return <span className="px-2.5 py-1 bg-slate-100 text-slate-600 dark:bg-slate-800/40 dark:text-slate-400 rounded-full text-xs font-bold">만료됨</span>
      default: return <span className="px-2.5 py-1 bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 rounded-full text-xs font-bold">{status}</span>
    }
  }

  const getExpirationBadge = (dateStr?: string) => {
    if (!dateStr) return <span className="text-neutral-400 text-xs">-</span>
    const expDate = new Date(dateStr)
    const today = new Date()
    const diffTime = expDate.getTime() - today.getTime()
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24))

    if (diffDays < 0) {
      return <span className="text-red-600 dark:text-red-400 font-bold text-xs bg-red-50 dark:bg-red-900/20 px-2 py-1 rounded">만료됨</span>
    } else if (diffDays <= 30) {
      return <span className="text-yellow-600 dark:text-yellow-400 font-bold text-xs bg-yellow-50 dark:bg-yellow-900/20 px-2 py-1 rounded">D-{diffDays}</span>
    }
    return <span className="text-neutral-600 dark:text-neutral-400 text-xs">{dateStr}</span>
  }

  return (
    <div className="flex flex-col md:h-full">
      <datalist id="client_list">
        {clients.map(c => <option key={c.id} value={c.name} />)}
      </datalist>

      {/* Table Toolbar */}
      <div className="p-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-4 bg-neutral-50/50 dark:bg-neutral-900/50">
        <div className="relative max-w-sm w-full">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input 
            type="text" 
            placeholder="자재명 또는 바코드 검색..." 
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-white dark:bg-neutral-950 dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50 transition-shadow"
          />
        </div>
        <div className="flex items-center gap-2">
          <button 
            onClick={handlePrint}
            title="현재 목록을 인쇄합니다."
            className="flex items-center gap-2 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 px-4 py-2 rounded-lg text-sm font-medium transition-colors border border-indigo-200 dark:border-indigo-800/50"
          >
            <Printer className="w-4 h-4" />
            인쇄
          </button>
          <button 
            onClick={handleMergeDuplicates}
            title="같은 자재명과 바코드를 가진 중복 데이터를 하나로 합칩니다."
            className="flex items-center gap-2 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 px-4 py-2 rounded-lg text-sm font-medium transition-colors border border-neutral-200 dark:border-neutral-700"
          >
            <Wrench className="w-4 h-4" />
            중복 정리
          </button>
          <button 
            onClick={() => setIsAdding(!isAdding)}
            className="flex items-center gap-2 bg-neutral-900 hover:bg-neutral-800 dark:bg-white dark:hover:bg-neutral-200 dark:text-neutral-900 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
          >
            {isAdding ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            {isAdding ? "취소" : "자재 추가"}
          </button>
        </div>
      </div>

      {selectedItemIds.size > 0 && (
        <div className="bg-blue-50 dark:bg-blue-900/20 px-4 py-2 flex items-center justify-between border-b border-blue-200 dark:border-blue-800 animate-in slide-in-from-top-2">
          <span className="text-sm font-semibold text-blue-700 dark:text-blue-400">
            {selectedItemIds.size}개 자재 선택됨
          </span>
          <div className="flex items-center gap-2">
            <button 
              onClick={() => setSelectedItemIds(new Set())} 
              className="text-sm px-3 py-1.5 text-blue-600 hover:bg-blue-100 dark:text-blue-400 dark:hover:bg-blue-900/40 rounded-md transition-colors font-medium"
            >
              선택 해제
            </button>
            <button 
              onClick={() => setIsMoveModalOpen(true)} 
              className="flex items-center gap-1 text-sm px-3 py-1.5 text-indigo-600 hover:bg-indigo-100 dark:text-indigo-400 dark:hover:bg-indigo-900/40 rounded-md transition-colors font-medium"
            >
              <FolderClosed className="w-4 h-4" /> 폴더 이동
            </button>
            <button 
              onClick={handleBulkDelete} 
              className="text-sm px-3 py-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/40 rounded-md transition-colors font-medium"
            >
              일괄 삭제
            </button>
          </div>
        </div>
      )}

      {indexError && (
        <div className="m-4 p-4 bg-red-900/20 border border-red-500/50 rounded-xl">
          <div className="flex items-center gap-3 text-red-500 mb-2 font-bold">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            데이터베이스 인덱스 생성이 필요합니다!
          </div>
          <p className="text-sm text-red-400/80 mb-4">
            Firebase에서 이 폴더의 자재를 불러오려면 색인(Index)을 만들어야 합니다.
          </p>
          <a href={indexError} target="_blank" rel="noreferrer" className="inline-block px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-sm font-bold rounded-lg transition-colors">
            여기를 클릭하여 Firebase Console에서 인덱스 자동 생성하기
          </a>
        </div>
      )}

      {/* Table Container (PC) */}
      <div className="hidden md:block flex-1 overflow-auto">
        <table className="w-full text-left text-sm whitespace-nowrap">
          <thead className="bg-neutral-50 dark:bg-neutral-900/80 sticky top-0 z-10 text-neutral-500 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-800">
            <tr>
              <th className="w-14 px-4 py-3 text-center">
                <input 
                  type="checkbox" 
                  checked={selectedItemIds.size === sortedItems.length && sortedItems.length > 0} 
                  onChange={toggleSelectAll}
                  className="w-6 h-6 text-blue-600 rounded border-neutral-300 focus:ring-blue-500 cursor-pointer"
                />
              </th>
              <th className="font-semibold py-3 px-4 w-1/3 cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200 transition-colors" onClick={() => handleSort("item_name")}>
                자재명 <SortIcon col="item_name" />
              </th>
              <th className="font-semibold py-3 px-4 cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200 transition-colors" onClick={() => handleSort("price")}>
                단가 <SortIcon col="price" />
              </th>
              <th className="font-semibold py-3 px-4 cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200 transition-colors" onClick={() => handleSort("sku_code")}>
                바코드(SKU) <SortIcon col="sku_code" />
              </th>
              <th className="font-semibold py-3 px-4 cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200 transition-colors" onClick={() => handleSort("target_client")}>
                거래처 <SortIcon col="target_client" />
              </th>
              {(folderType === "CONSUMABLE" || folderId === "all") && (
                <th className="font-semibold py-3 px-4 cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200 transition-colors" onClick={() => handleSort("expiration_date")}>
                  유통기한 <SortIcon col="expiration_date" />
                </th>
              )}
              <th className="font-semibold py-3 px-4 cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200 transition-colors" onClick={() => handleSort("status")}>
                상태 <SortIcon col="status" />
              </th>
              <th className="font-semibold py-3 px-4 text-center cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200 transition-colors" onClick={() => handleSort("quantity")}>
                수량 관리 <SortIcon col="quantity" />
              </th>
              <th className="font-semibold py-3 px-4 text-right cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200 transition-colors" onClick={() => handleSort("safety_stock")}>
                최소(안전) <SortIcon col="safety_stock" />
              </th>
              <th className="font-semibold py-3 px-4 w-12 text-center">삭제</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {isAdding && (
              <tr className="bg-blue-50/50 dark:bg-blue-900/10">
                <td className="py-2 px-4 text-center"></td>
                <td className="py-2 px-4">
                  <input type="text" placeholder="자재명" value={newItem.item_name} onChange={e => setNewItem({...newItem, item_name: e.target.value})} className="w-full p-1.5 border rounded dark:bg-neutral-900 dark:border-neutral-700 dark:text-white text-sm" />
                </td>
                <td className="py-2 px-2">
                  <input type="number" placeholder="단가" value={newItem.price || ''} onChange={e => setNewItem({...newItem, price: Number(e.target.value)})} className="w-20 p-1.5 border rounded dark:bg-neutral-900 dark:border-neutral-700 dark:text-white text-sm text-right" />
                </td>
                <td className="py-2 px-2">
                  <input type="text" placeholder="코드" value={newItem.sku_code} onChange={e => setNewItem({...newItem, sku_code: e.target.value})} className="w-20 p-1.5 border rounded dark:bg-neutral-900 dark:border-neutral-700 dark:text-white text-sm" />
                </td>
                <td className="py-2 px-2">
                  <input type="text" list="client_list" placeholder="거래처" value={newItem.target_client} onChange={e => setNewItem({...newItem, target_client: e.target.value})} className="w-20 p-1.5 border rounded dark:bg-neutral-900 dark:border-neutral-700 dark:text-white text-sm" />
                </td>
                {(folderType === "CONSUMABLE" || folderId === "all") && (
                  <td className="py-2 px-2">
                    <input type="date" value={newItem.expiration_date} onChange={e => setNewItem({...newItem, expiration_date: e.target.value})} className="w-[125px] p-1.5 border rounded dark:bg-neutral-900 dark:border-neutral-700 dark:text-white text-sm" />
                  </td>
                )}
                <td className="py-2 px-4 text-neutral-400 text-xs">자동 계산</td>
                <td className="py-2 px-4 text-right">
                  <input type="number" value={newItem.quantity} onChange={e => setNewItem({...newItem, quantity: Number(e.target.value)})} className="w-16 p-1.5 border rounded dark:bg-neutral-900 dark:border-neutral-700 dark:text-white text-sm text-right" />
                </td>
                <td className="py-2 px-2 text-right flex items-center justify-end gap-2">
                  <input type="number" value={newItem.safety_stock} onChange={e => setNewItem({...newItem, safety_stock: Number(e.target.value)})} className="w-16 p-1.5 border rounded dark:bg-neutral-900 dark:border-neutral-700 dark:text-white text-sm text-right" title="안전재고" />
                  <button onClick={handleAddItem} disabled={isAddingItem} className="p-1.5 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50 transition-colors shrink-0">
                    <Save className={`w-4 h-4 ${isAddingItem ? "animate-spin" : ""}`} />
                  </button>
                </td>
                <td className="py-2 px-4 text-center"></td>
              </tr>
            )}

            {loading ? (
              <tr><td colSpan={(folderType === "CONSUMABLE" || folderId === "all") ? 10 : 9} className="py-8 text-center text-neutral-400">Loading...</td></tr>
            ) : filteredItems.length === 0 && !isAdding ? (
              <tr>
                <td colSpan={(folderType === "CONSUMABLE" || folderId === "all") ? 10 : 9} className="py-12 text-center text-neutral-500 dark:text-neutral-400">
                  <div className="flex flex-col items-center gap-2">
                    <Search className="w-8 h-8 text-neutral-300 dark:text-neutral-600" />
                    <p>표시할 자재가 없습니다.</p>
                  </div>
                </td>
              </tr>
            ) : (
              paginatedItems.map(item => (
                <tr 
                  key={item.item_id} 
                  onClick={(e) => handleRowClick(e, item.item_id)}
                  className={`transition-colors group cursor-grab active:cursor-grabbing ${
                    selectedItemIds.has(item.item_id) 
                      ? 'bg-blue-50/80 dark:bg-blue-900/20' 
                      : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/50'
                  }`}
                  draggable={true}
                  onDragStart={(e) => {
                    // 선택되지 않은 항목을 드래그하면 해당 항목만, 선택된 항목을 드래그하면 선택된 항목 전체 이동
                    const idsToDrag = selectedItemIds.has(item.item_id) 
                      ? Array.from(selectedItemIds) 
                      : [item.item_id];
                    
                    const hasConsumable = idsToDrag.some(id => {
                      const found = items.find(i => i.item_id === id);
                      return found && 'expiration_date' in found;
                    });
                    const hasGeneral = idsToDrag.some(id => {
                      const found = items.find(i => i.item_id === id);
                      return found && !('expiration_date' in found);
                    });

                    let dragType: string = folderType;
                    if (hasConsumable && hasGeneral) dragType = "MIXED";
                    else if (hasConsumable) dragType = "CONSUMABLE";
                    else if (hasGeneral) dragType = "GENERAL";

                    const dragData = {
                      ids: idsToDrag,
                      type: dragType
                    };
                    
                    e.dataTransfer.setData("application/json", JSON.stringify(dragData));
                    e.dataTransfer.effectAllowed = "move";
                  }}
                >
                  <td className="px-4 py-3 text-center" onClick={e => e.stopPropagation()}>
                    <input 
                      type="checkbox" 
                      checked={selectedItemIds.has(item.item_id)} 
                      onChange={(e) => {
                        const newSelected = new Set(selectedItemIds);
                        if (e.target.checked) newSelected.add(item.item_id);
                        else newSelected.delete(item.item_id);
                        setSelectedItemIds(newSelected);
                        setLastSelectedId(item.item_id);
                      }}
                      className="w-6 h-6 text-blue-600 rounded border-neutral-300 focus:ring-blue-500 cursor-pointer"
                    />
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-medium text-neutral-900 dark:text-neutral-100">
                      {item.item_name}
                    </div>
                    {folderId === "all" && folders && (
                      <div className="mt-1">
                        <span className="inline-block px-1.5 py-0.5 bg-neutral-100 dark:bg-neutral-800 text-neutral-500 text-[10px] rounded border border-neutral-200 dark:border-neutral-700">
                          📁 {folders.find(f => f.folder_id === item.folder_id)?.folder_name || '미지정'}
                        </span>
                      </div>
                    )}
                  </td>
                  <td 
                    className="py-3 px-4 text-right cursor-pointer"
                    onClick={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      handleDoubleClick(item, "price");
                    }}
                    title="더블클릭하여 수정"
                  >
                    {editingId === item.item_id && editField === "price" ? (
                      <input
                        ref={inputRef}
                        type="number"
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onBlur={() => handleSaveEdit(item)}
                        onKeyDown={(e) => handleKeyDown(e, item)}
                        className="w-20 p-1 text-right border-2 border-blue-500 rounded bg-white dark:bg-neutral-950 dark:text-white focus:outline-none"
                      />
                    ) : (
                      <div className="flex items-center justify-end gap-1 text-neutral-600 dark:text-neutral-400 group-hover:text-blue-500 transition-colors">
                        <span className="text-xs text-neutral-400 dark:text-neutral-600 group-hover:opacity-100 opacity-0 transition-opacity"><Edit2 className="w-3 h-3" /></span>
                        {item.price ? `₩${item.price.toLocaleString()}` : "-"}
                      </div>
                    )}
                  </td>
                  <td 
                    className="py-3 px-4 text-neutral-500 font-mono text-xs cursor-pointer group/sku"
                    onClick={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      handleDoubleClick(item, "sku_code");
                    }}
                    title="더블클릭하여 수정"
                  >
                    {editingId === item.item_id && editField === "sku_code" ? (
                      <input
                        ref={inputRef}
                        type="text"
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onBlur={() => handleSaveEdit(item)}
                        onKeyDown={(e) => handleKeyDown(e, item)}
                        className="w-24 p-1 border-2 border-blue-500 rounded bg-white dark:bg-neutral-950 dark:text-white focus:outline-none"
                      />
                    ) : (
                      <div className="flex items-center gap-1 group-hover/sku:text-blue-500 transition-colors">
                        <span className="text-[10px] text-neutral-400 dark:text-neutral-600 group-hover/sku:opacity-100 opacity-0 transition-opacity"><Edit2 className="w-3 h-3" /></span>
                        {item.sku_code || "-"}
                      </div>
                    )}
                  </td>
                  <td 
                    className="py-3 px-4 text-neutral-600 dark:text-neutral-400 text-sm cursor-pointer group/client"
                    onClick={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      handleDoubleClick(item, "target_client");
                    }}
                    title="더블클릭하여 수정"
                  >
                    {editingId === item.item_id && editField === "target_client" ? (
                      <select
                        ref={inputRef as any}
                        value={editValue}
                        onChange={(e) => {
                          setEditValue(e.target.value);
                          // select는 선택 즉시 저장되도록 onBlur를 기다리지 않고 바로 저장 시도 가능하지만, 기존 로직 유지
                        }}
                        onBlur={() => handleSaveEdit(item)}
                        onKeyDown={(e) => handleKeyDown(e, item)}
                        className="w-32 p-1 border-2 border-blue-500 rounded bg-white dark:bg-neutral-950 dark:text-white focus:outline-none"
                      >
                        <option value="">거래처 선택 (없음)</option>
                        {clients.map(c => (
                          <option key={c.id} value={c.name}>{c.name}</option>
                        ))}
                      </select>
                    ) : (
                      <div className="flex items-center gap-1 group-hover/client:text-blue-500 transition-colors">
                        <span className="text-xs text-neutral-400 dark:text-neutral-600 group-hover/client:opacity-100 opacity-0 transition-opacity"><Edit2 className="w-3 h-3" /></span>
                        {item.target_client || "-"}
                      </div>
                    )}
                  </td>
                  
                  {(folderType === "CONSUMABLE" || folderId === "all") && (
                    <td 
                      className="py-3 px-4 cursor-pointer"
                      onClick={(e) => e.stopPropagation()}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        handleDoubleClick(item, "expiration_date");
                      }}
                      title="더블클릭하여 수정"
                    >
                      {editingId === item.item_id && editField === "expiration_date" ? (
                        <input
                          ref={inputRef}
                          type="date"
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          onBlur={() => handleSaveEdit(item)}
                          onKeyDown={(e) => handleKeyDown(e, item)}
                          className="w-32 p-1 border-2 border-blue-500 rounded bg-white dark:bg-neutral-950 dark:text-white focus:outline-none text-sm"
                        />
                      ) : (
                        <div className="flex items-center gap-2 group-hover:text-blue-500 transition-colors">
                          <span className="text-xs text-blue-400 dark:text-blue-600 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors"><Edit2 className="w-4 h-4" /></span>
                          {getExpirationBadge(item.expiration_date)}
                        </div>
                      )}
                    </td>
                  )}

                  <td className="py-3 px-4">{getStatusBadge(getDisplayStatus(item))}</td>
                  
                  {/* Quantity Edit */}
                  <td className="py-3 px-4">
                    <div className="flex items-center justify-center gap-2">
                      <button 
                        onClick={(e) => { e.stopPropagation(); openTransactionModal(item, "OUT"); }}
                        className="p-1.5 rounded-md bg-red-50 text-red-600 hover:bg-red-100 dark:bg-red-900/20 dark:text-red-400 dark:hover:bg-red-900/40 transition-colors"
                        title="출고"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      
                      <div 
                        className="min-w-[4rem] text-center cursor-pointer group/qty"
                        onClick={(e) => e.stopPropagation()}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          handleDoubleClick(item, "quantity");
                        }}
                        title="더블클릭하여 수정"
                      >
                        {editingId === item.item_id && editField === "quantity" ? (
                          <input
                            ref={inputRef}
                            type="number"
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onBlur={() => handleSaveEdit(item)}
                            onKeyDown={(e) => handleKeyDown(e, item)}
                            className="w-16 p-1 text-center border-2 border-blue-500 rounded bg-white dark:bg-neutral-950 dark:text-white focus:outline-none"
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center group-hover/qty:text-blue-600 transition-colors">
                            <span className="text-lg font-bold text-neutral-900 dark:text-white leading-none mb-0.5">{item.quantity}</span>
                            <span className="text-[10px] text-neutral-400 dark:text-neutral-500 leading-none">{item.unit}</span>
                          </div>
                        )}
                      </div>

                      <button 
                        onClick={(e) => { e.stopPropagation(); openTransactionModal(item, "IN"); }}
                        className="p-1.5 rounded-md bg-green-50 text-green-600 hover:bg-green-100 dark:bg-green-900/20 dark:text-green-400 dark:hover:bg-green-900/40 transition-colors"
                        title="입고"
                      >
                        <Plus className="w-4 h-4" />
                      </button>

                      <button 
                        onClick={(e) => { 
                          e.stopPropagation(); 
                          const { canUseOrders } = getPlanLimits(appUser?.planType);
                          if (!canUseOrders) {
                            toast.error("발주 기능은 프리미엄 요금제 이상에서 제공됩니다. 요금제를 업그레이드해주세요.");
                            return;
                          }
                          setOrderItem(item); setOrderQty(""); setOrderClient(""); 
                        }}
                        className="ml-2 px-2 py-1 text-xs font-bold rounded-md bg-purple-50 text-purple-600 hover:bg-purple-100 dark:bg-purple-900/20 dark:text-purple-400 transition-colors"
                        title="발주 요청"
                      >
                        발주
                      </button>
                    </div>
                  </td>

                  {/* Safety Stock Edit */}
                  <td 
                    className="py-3 px-4 text-right cursor-pointer"
                    onClick={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      handleDoubleClick(item, "safety_stock");
                    }}
                    title="더블클릭하여 수정 (안전재고)"
                  >
                    {editingId === item.item_id && editField === "safety_stock" ? (
                      <input
                        ref={inputRef}
                        type="number"
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onBlur={() => handleSaveEdit(item)}
                        onKeyDown={(e) => handleKeyDown(e, item)}
                        className="w-16 p-1 text-right border-2 border-blue-500 rounded bg-white dark:bg-neutral-950 dark:text-white focus:outline-none"
                      />
                    ) : (
                      <div className="flex items-center justify-end gap-2 text-neutral-500 group-hover:text-blue-500 transition-colors">
                        <span className="text-xs text-neutral-400 dark:text-neutral-600 group-hover:opacity-100 opacity-0 transition-opacity"><Edit2 className="w-3 h-3" /></span>
                        {item.safety_stock}
                      </div>
                    )}
                  </td>



                  {/* Delete Button */}
                  <td className="py-3 px-4 text-center">
                    <button 
                      onClick={(e) => { e.stopPropagation(); setItemToDelete(item); }}
                      className="p-2 text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-full transition-colors"
                      title="삭제"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination UI for Desktop */}
      {totalPages > 1 && (
        <div className="hidden md:flex border-t border-neutral-200 dark:border-neutral-800 p-4 items-center justify-between bg-neutral-50 dark:bg-neutral-900 rounded-b-2xl mt-auto">
          <span className="text-sm text-neutral-500 dark:text-neutral-400">
            총 {sortedItems.length}개 중 {(currentPage - 1) * itemsPerPage + 1}-{Math.min(currentPage * itemsPerPage, sortedItems.length)}
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="px-3 py-1.5 text-sm font-medium border border-neutral-200 dark:border-neutral-700 rounded-md bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors"
            >
              이전
            </button>
            <span className="text-sm font-medium text-neutral-900 dark:text-white px-2">
              {currentPage} / {totalPages}
            </span>
            <button
              onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="px-3 py-1.5 text-sm font-medium border border-neutral-200 dark:border-neutral-700 rounded-md bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors"
            >
              다음
            </button>
          </div>
        </div>
      )}

      {/* Mobile Card View (Mobile) */}
      <div className="block md:hidden p-4 space-y-4 overflow-y-auto pb-24">
        {isAdding && (
          <div className="bg-blue-50/50 dark:bg-blue-900/10 p-4 rounded-xl border border-blue-200 dark:border-blue-800 space-y-3">
            <h4 className="font-bold text-sm text-blue-700 dark:text-blue-400 mb-2 flex items-center gap-2"><Plus className="w-4 h-4"/> 새 자재 추가</h4>
            <input type="text" placeholder="자재명" value={newItem.item_name} onChange={e => setNewItem({...newItem, item_name: e.target.value})} className="w-full p-2.5 border border-blue-200 dark:border-blue-800 rounded-lg bg-white dark:bg-neutral-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            <div className="grid grid-cols-3 gap-2">
              <input type="text" placeholder="바코드" value={newItem.sku_code} onChange={e => setNewItem({...newItem, sku_code: e.target.value})} className="p-2.5 border border-blue-200 dark:border-blue-800 rounded-lg bg-white dark:bg-neutral-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
              <input type="text" list="client_list" placeholder="거래처" value={newItem.target_client} onChange={e => setNewItem({...newItem, target_client: e.target.value})} className="p-2.5 border border-blue-200 dark:border-blue-800 rounded-lg bg-white dark:bg-neutral-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
              <input type="number" placeholder="단가" value={newItem.price || ''} onChange={e => setNewItem({...newItem, price: Number(e.target.value)})} className="p-2.5 border border-blue-200 dark:border-blue-800 rounded-lg bg-white dark:bg-neutral-900 dark:text-white text-sm text-right focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            {(folderType === "CONSUMABLE" || folderId === "all") && (
              <input type="date" value={newItem.expiration_date} onChange={e => setNewItem({...newItem, expiration_date: e.target.value})} className="w-full p-2.5 border border-blue-200 dark:border-blue-800 rounded-lg bg-white dark:bg-neutral-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            )}
            <div className="flex gap-2 items-end">
              <div className="flex-1">
                <label className="text-xs text-neutral-500 font-bold mb-1 block">초기 수량</label>
                <input type="number" value={newItem.quantity} onChange={e => setNewItem({...newItem, quantity: Number(e.target.value)})} className="w-full p-2.5 border border-blue-200 dark:border-blue-800 rounded-lg bg-white dark:bg-neutral-900 dark:text-white text-sm text-right focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <div className="flex-1">
                <label className="text-xs text-neutral-500 font-bold mb-1 block">안전 재고</label>
                <input type="number" value={newItem.safety_stock} onChange={e => setNewItem({...newItem, safety_stock: Number(e.target.value)})} className="w-full p-2.5 border border-blue-200 dark:border-blue-800 rounded-lg bg-white dark:bg-neutral-900 dark:text-white text-sm text-right focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
            </div>
            <button onClick={handleAddItem} disabled={isAddingItem} className="w-full py-3 mt-2 bg-blue-600 text-white rounded-lg font-bold hover:bg-blue-700 disabled:opacity-50 transition-colors flex justify-center items-center gap-2 shadow-lg shadow-blue-500/20 active:scale-95">
              <Save className={`w-4 h-4 ${isAddingItem ? "animate-spin" : ""}`} />
              저장하기
            </button>
          </div>
        )}

        {loading ? (
          <div className="py-12 text-center text-neutral-400">Loading...</div>
        ) : filteredItems.length === 0 && !isAdding ? (
          <div className="py-16 text-center text-neutral-500 flex flex-col items-center gap-3">
            <Search className="w-10 h-10 text-neutral-300 dark:text-neutral-700" />
            <p>표시할 자재가 없습니다.</p>
          </div>
        ) : (
          paginatedItems.map(item => (
            <div 
              key={`mobile-${item.item_id}`}
              className={`p-4 rounded-2xl border transition-colors ${selectedItemIds.has(item.item_id) ? 'bg-blue-50 border-blue-300 dark:bg-blue-900/30 dark:border-blue-700' : 'bg-white border-neutral-200 dark:bg-neutral-900 dark:border-neutral-800'} flex flex-col gap-4 shadow-sm`}
              onClick={(e) => handleRowClick(e, item.item_id)}
            >
              <div className="flex justify-between items-start gap-2">
                <div className="flex items-start gap-3 flex-1 min-w-0">
                  <div className="pt-1 shrink-0" onClick={e => e.stopPropagation()}>
                    <input 
                      type="checkbox" 
                      checked={selectedItemIds.has(item.item_id)} 
                      onChange={(e) => {
                        const newSelected = new Set(selectedItemIds);
                        if (e.target.checked) newSelected.add(item.item_id);
                        else newSelected.delete(item.item_id);
                        setSelectedItemIds(newSelected);
                        setLastSelectedId(item.item_id);
                      }}
                      className="w-6 h-6 text-blue-600 rounded border-neutral-300 focus:ring-blue-500 cursor-pointer"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-bold text-neutral-900 dark:text-white text-lg truncate pr-2">
                      {item.item_name}
                      {item.price ? <span className="ml-2 text-sm font-normal text-neutral-500">₩{item.price.toLocaleString()}</span> : null}
                    </h3>
                    <div className="flex items-center gap-2 mt-1">
                      {folderId === "all" && folders && (
                        <span className="inline-block shrink-0 px-1.5 py-0.5 bg-neutral-100 dark:bg-neutral-800 text-neutral-500 text-[10px] rounded border border-neutral-200 dark:border-neutral-700">
                          📁 {folders.find(f => f.folder_id === item.folder_id)?.folder_name || '미지정'}
                        </span>
                      )}
                      <div className="text-xs text-neutral-500 font-mono truncate">{item.sku_code || "바코드 없음"}</div>
                    </div>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-2 shrink-0">
                  {getStatusBadge(getDisplayStatus(item))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm bg-neutral-50 dark:bg-neutral-950/50 p-3 rounded-xl border border-neutral-100 dark:border-neutral-800/50">
                <div className="flex flex-col">
                  <span className="text-[11px] font-bold text-neutral-400 mb-0.5">거래처</span>
                  <span className="font-medium text-neutral-700 dark:text-neutral-300 truncate">{item.target_client || "-"}</span>
                </div>
                <div className="flex flex-col">
                  <span className="text-[11px] font-bold text-neutral-400 mb-0.5">안전재고</span>
                  <span className="font-medium text-neutral-700 dark:text-neutral-300">{item.safety_stock} {item.unit}</span>
                </div>
                {(folderType === "CONSUMABLE" || folderId === "all") && (
                  <div className="col-span-2 flex flex-col pt-1 border-t border-neutral-200 dark:border-neutral-800">
                    <span className="text-[11px] font-bold text-neutral-400 mb-1">유통기한</span>
                    <div>{getExpirationBadge(item.expiration_date)}</div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-1">
                <div className="flex items-baseline gap-1.5 pl-1">
                  <span className="text-3xl font-black text-neutral-900 dark:text-white tracking-tight">{item.quantity}</span>
                  <span className="text-sm font-bold text-neutral-500">{item.unit}</span>
                </div>
                
                <div className="flex items-center gap-2">
                  <button 
                    onClick={(e) => { e.stopPropagation(); setItemToDelete(item); }}
                    className="w-10 h-10 flex items-center justify-center text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors mr-1"
                    title="삭제"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                  <button 
                    onClick={(e) => { e.stopPropagation(); openTransactionModal(item, "OUT"); }}
                    className="flex items-center justify-center w-14 h-12 rounded-xl bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400 active:scale-95 transition-transform"
                  >
                    <Minus className="w-6 h-6" />
                  </button>
                  <button 
                    onClick={(e) => { e.stopPropagation(); openTransactionModal(item, "IN"); }}
                    className="flex items-center justify-center w-14 h-12 rounded-xl bg-green-50 text-green-600 dark:bg-green-900/20 dark:text-green-400 active:scale-95 transition-transform"
                  >
                    <Plus className="w-6 h-6" />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}

        {/* Pagination UI for Mobile */}
        {totalPages > 1 && (
          <div className="p-4 flex flex-col sm:flex-row items-center justify-between gap-4 mt-2">
            <span className="text-sm text-neutral-500 dark:text-neutral-400 self-start sm:self-auto">
              총 {sortedItems.length}개 중 {(currentPage - 1) * itemsPerPage + 1}-{Math.min(currentPage * itemsPerPage, sortedItems.length)}
            </span>
            <div className="flex items-center justify-end gap-2 w-full sm:w-auto">
              <button
                onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="px-3 py-1.5 text-sm font-medium border border-neutral-200 dark:border-neutral-700 rounded-md bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors"
              >
                이전
              </button>
              <span className="text-sm font-medium text-neutral-900 dark:text-white px-2">
                {currentPage} / {totalPages}
              </span>
              <button
                onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="px-3 py-1.5 text-sm font-medium border border-neutral-200 dark:border-neutral-700 rounded-md bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors"
              >
                다음
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {itemToDelete && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95">
            <div className="p-6 text-center">
              <div className="w-16 h-16 mx-auto bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-500 rounded-full flex items-center justify-center mb-4">
                <Trash2 className="w-8 h-8" />
              </div>
              <h3 className="text-xl font-bold text-neutral-900 dark:text-white mb-2">자재 영구 삭제</h3>
              <p className="text-neutral-500 dark:text-neutral-400 mb-6 leading-relaxed">
                <strong className="text-red-500">{itemToDelete.item_name}</strong> 자재를 정말 삭제하시겠습니까?<br />
                이 작업은 되돌릴 수 없습니다.
              </p>
              
              <div className="flex gap-3">
                <button 
                  onClick={() => setItemToDelete(null)}
                  className="flex-1 py-3 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl transition-colors"
                >
                  취소
                </button>
                <button 
                  onClick={handleConfirmDelete}
                  className="flex-1 py-3 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl transition-colors shadow-lg shadow-red-500/30"
                >
                  네, 영구 삭제합니다
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Transaction Modal */}
      {transactionItem && transactionType && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95">
            <div className={`p-4 border-b ${transactionType === 'IN' ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800' : 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800'}`}>
              <h3 className={`text-lg font-bold flex items-center gap-2 ${transactionType === 'IN' ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400'}`}>
                {transactionType === 'IN' ? <Plus className="w-5 h-5" /> : <Minus className="w-5 h-5" />}
                {transactionItem.item_name} {transactionType === 'IN' ? '입고' : '출고'}
              </h3>
            </div>
            
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-1">수량 <span className="text-red-500">*</span></label>
                <div className="flex items-center">
                  <input 
                    type="number" 
                    min="1"
                    autoFocus
                    value={transactionQty}
                    onChange={(e) => setTransactionQty(e.target.value === '' ? '' : Number(e.target.value))}
                    className="flex-1 p-3 text-lg font-bold text-right bg-neutral-50 dark:bg-neutral-950 dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-l-xl focus:outline-none focus:border-blue-500 dark:focus:border-blue-500 transition-colors"
                  />
                  <div className="p-3 bg-neutral-100 dark:bg-neutral-800 border border-l-0 border-neutral-300 dark:border-neutral-700 rounded-r-xl text-neutral-600 dark:text-neutral-400 font-medium">
                    {transactionItem.unit}
                  </div>
                </div>
                {transactionType === 'OUT' && (
                  <p className="text-xs text-neutral-500 mt-1 text-right">현재 재고: {transactionItem.quantity}{transactionItem.unit}</p>
                )}
              </div>

              <div>
                <label className="block text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                  {transactionType === 'IN' ? '입고처/출처' : '출고처/현장명'} <span className="text-red-500">*</span>
                </label>
                <input 
                  type="text" 
                  list={transactionType === 'IN' ? "client_list" : undefined}
                  placeholder={transactionType === 'IN' ? '예: A공장, 본사 창고...' : '예: 강남현장, B납품처...'}
                  value={transactionTarget}
                  onChange={(e) => setTransactionTarget(e.target.value)}
                  className="w-full p-3 text-sm bg-neutral-50 dark:bg-neutral-950 dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-blue-500 transition-colors"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                  메모 <span className="text-xs font-normal text-neutral-400">(선택)</span>
                </label>
                <input 
                  type="text" 
                  placeholder="추가 기록 사항"
                  value={transactionMemo}
                  onChange={(e) => setTransactionMemo(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleConfirmTransaction()}
                  className="w-full p-3 text-sm bg-neutral-50 dark:bg-neutral-950 dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-blue-500 transition-colors"
                />
              </div>
            </div>

            <div className="p-4 bg-neutral-50 dark:bg-neutral-900/50 border-t border-neutral-200 dark:border-neutral-800 flex gap-3">
              <button 
                onClick={() => setTransactionItem(null)}
                className="flex-1 py-3 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl transition-colors"
              >
                취소
              </button>
              <button 
                onClick={handleConfirmTransaction}
                disabled={!transactionQty || !transactionTarget.trim() || isSubmittingTx}
                className={`flex-1 py-3 font-bold rounded-xl transition-colors shadow-lg disabled:opacity-50 disabled:cursor-not-allowed ${
                  transactionType === 'IN' 
                    ? 'bg-green-600 hover:bg-green-700 text-white shadow-green-500/30' 
                    : 'bg-red-600 hover:bg-red-700 text-white shadow-red-500/30'
                }`}
              >
                {isSubmittingTx ? '처리중...' : (transactionType === 'IN' ? '입고 등록' : '출고 등록')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Order Modal */}
      {orderItem && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95">
            <div className="p-4 border-b bg-purple-50 dark:bg-purple-900/20 border-purple-200 dark:border-purple-800">
              <h3 className="text-lg font-bold flex items-center gap-2 text-purple-700 dark:text-purple-400">
                <FileCheck className="w-5 h-5" />
                {orderItem.item_name} 발주 요청
              </h3>
            </div>
            
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-1">발주 수량 <span className="text-red-500">*</span></label>
                <div className="flex items-center">
                  <input 
                    type="number" 
                    min="1"
                    autoFocus
                    value={orderQty}
                    onChange={(e) => setOrderQty(e.target.value === '' ? '' : Number(e.target.value))}
                    className="flex-1 p-3 text-lg font-bold text-right bg-neutral-50 dark:bg-neutral-950 dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-l-xl focus:outline-none focus:border-purple-500 transition-colors"
                  />
                  <div className="p-3 bg-neutral-100 dark:bg-neutral-800 border border-l-0 border-neutral-300 dark:border-neutral-700 rounded-r-xl text-neutral-600 dark:text-neutral-400 font-medium">
                    {orderItem.unit}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-1">
                  요청 거래처 <span className="text-red-500">*</span>
                </label>
                <input 
                  type="text" 
                  list="client_list"
                  placeholder="발주 넣을 거래처 선택 또는 입력"
                  value={orderClient}
                  onChange={(e) => setOrderClient(e.target.value)}
                  className="w-full p-3 text-sm bg-neutral-50 dark:bg-neutral-950 dark:text-white border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-purple-500 transition-colors"
                />
              </div>
            </div>

            <div className="p-4 bg-neutral-50 dark:bg-neutral-900/50 border-t border-neutral-200 dark:border-neutral-800 flex gap-3">
              <button 
                onClick={() => setOrderItem(null)}
                className="flex-1 py-3 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl transition-colors"
              >
                취소
              </button>
              <button 
                onClick={handleConfirmOrder}
                disabled={!orderQty || !orderClient.trim() || isSubmittingOrder}
                className="flex-1 py-3 font-bold rounded-xl transition-colors shadow-lg disabled:opacity-50 disabled:cursor-not-allowed bg-purple-600 hover:bg-purple-700 text-white shadow-purple-500/30"
              >
                {isSubmittingOrder ? '처리중...' : '결재 올리기'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Move Folders Modal */}
      {isMoveModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-2xl shadow-xl overflow-hidden animate-in zoom-in-95">
            <div className="p-5 border-b border-neutral-100 dark:border-neutral-800 bg-indigo-50/50 dark:bg-indigo-900/20">
              <h3 className="text-lg font-bold flex items-center gap-2 text-indigo-700 dark:text-indigo-400">
                <FolderClosed className="w-5 h-5" />
                선택한 자재 폴더 이동 ({selectedItemIds.size}개)
              </h3>
            </div>
            
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-2">이동할 위치(폴더) 선택</label>
                <select 
                  value={targetMoveFolder}
                  onChange={(e) => setTargetMoveFolder(e.target.value)}
                  className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-indigo-500 transition-colors font-medium"
                >
                  <option value="" disabled>폴더를 선택해주세요</option>
                  <option value="all">최상위 위치 (지정 안함)</option>
                  
                  <optgroup label="--- 일반 자재 ---">
                    {folders?.filter(f => f.folder_type !== "CONSUMABLE").map(f => (
                      <option key={f.folder_id} value={f.folder_id}>📁 {f.folder_name}</option>
                    ))}
                  </optgroup>
                  
                  <optgroup label="--- 소모품 (유통기한) ---">
                    {folders?.filter(f => f.folder_type === "CONSUMABLE").map(f => (
                      <option key={f.folder_id} value={f.folder_id}>📁 {f.folder_name}</option>
                    ))}
                  </optgroup>
                </select>
              </div>
            </div>

            <div className="p-4 bg-neutral-50 dark:bg-neutral-900/50 border-t border-neutral-200 dark:border-neutral-800 flex gap-3">
              <button 
                onClick={() => { setIsMoveModalOpen(false); setTargetMoveFolder(""); }}
                className="flex-1 py-3 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl transition-colors"
              >
                취소
              </button>
              <button 
                onClick={handleConfirmMove}
                disabled={!targetMoveFolder || isSubmittingTx}
                className="flex-1 py-3 font-bold rounded-xl transition-colors shadow-lg disabled:opacity-50 disabled:cursor-not-allowed bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-500/30"
              >
                {isSubmittingTx ? '이동 중...' : '이동 완료'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Price Change Modal */}
      {priceChangeModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-2xl shadow-xl overflow-hidden animate-in zoom-in-95">
            <div className="p-5 border-b border-neutral-100 dark:border-neutral-800 bg-blue-50/50 dark:bg-blue-900/20">
              <h3 className="text-lg font-bold flex items-center gap-2 text-blue-700 dark:text-blue-400">
                <CreditCard className="w-5 h-5" />
                단가(금액) 변경 적용
              </h3>
            </div>
            
            <div className="p-6 space-y-4">
              <div>
                <p className="text-sm text-neutral-600 dark:text-neutral-400 mb-4">
                  <strong className="text-neutral-900 dark:text-white">{priceChangeModal.item?.item_name}</strong>의 가격을 <strong className="text-blue-600">{priceChangeModal.newPrice.toLocaleString()}원</strong>으로 변경합니다.
                  어디까지 적용하시겠습니까?
                </p>
                <label className="block text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-2">적용 범위 선택</label>
                <select 
                  value={priceChangeModal.targetScope}
                  onChange={(e) => setPriceChangeModal(prev => ({...prev, targetScope: e.target.value as any}))}
                  className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-blue-500 transition-colors font-medium mb-3"
                >
                  <option value="CURRENT">현재 창고만 변경</option>
                  <option value="BRANCH">특정 지점 전체 창고 변경</option>
                  <option value="ALL">전 지점 / 전체 창고 변경</option>
                </select>

                {priceChangeModal.targetScope === 'BRANCH' && (
                  <div>
                    <label className="block text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-2">지점 선택</label>
                    <select 
                      value={priceChangeModal.targetBranchId}
                      onChange={(e) => setPriceChangeModal(prev => ({...prev, targetBranchId: e.target.value}))}
                      className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-blue-500 transition-colors"
                    >
                      {allBranches.map(b => (
                        <option key={b} value={b}>{b}</option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>

            <div className="p-4 bg-neutral-50 dark:bg-neutral-900/50 border-t border-neutral-200 dark:border-neutral-800 flex gap-3">
              <button 
                onClick={() => {
                  setPriceChangeModal({ isOpen: false, item: null, newPrice: 0, targetScope: 'CURRENT', targetBranchId: '' });
                  setEditingId(null);
                  setEditField(null);
                }}
                className="flex-1 py-3 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl transition-colors"
              >
                취소
              </button>
              <button 
                onClick={handleConfirmPriceChange}
                disabled={isUpdating}
                className="flex-1 py-3 font-bold rounded-xl transition-colors shadow-lg disabled:opacity-50 disabled:cursor-not-allowed bg-blue-600 hover:bg-blue-700 text-white shadow-blue-500/30"
              >
                {isUpdating ? '변경 중...' : '변경 완료'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Duplicate Merge Modal */}
      {duplicateMergeItems && pendingNewItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-lg rounded-2xl shadow-xl overflow-hidden animate-in zoom-in-95">
            <div className="p-5 border-b border-neutral-100 dark:border-neutral-800 bg-orange-50/50 dark:bg-orange-900/20">
              <h3 className="text-lg font-bold flex items-center gap-2 text-orange-700 dark:text-orange-400">
                <AlertTriangle className="w-5 h-5 text-orange-500" />
                동일 자재명/바코드 감지 및 병합
              </h3>
            </div>
            
            <div className="p-6 space-y-4 max-h-[350px] overflow-y-auto pr-1">
              <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                입력하신 자재(<strong>{pendingNewItem.item_name}</strong>)와 이름 또는 바코드가 동일한 자재가 이미 존재합니다.<br/>
                수량을 합산할 기존 자재들을 선택해 주세요. (미선택 시 새로운 독립된 항목으로 추가됩니다.)
              </p>
              
              <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-neutral-50 dark:bg-neutral-950 text-neutral-500 border-b border-neutral-200 dark:border-neutral-800 font-bold">
                      <th className="p-3 text-center w-10">선택</th>
                      <th className="p-3">자재명 (위치)</th>
                      <th className="p-3 text-right">기존 재고</th>
                      <th className="p-3 text-right font-mono">바코드</th>
                    </tr>
                  </thead>
                  <tbody>
                    {duplicateMergeItems.map((dup) => {
                      const isChecked = selectedMergeIds.has(dup.item_id);
                      return (
                        <tr 
                          key={dup.item_id} 
                          onClick={() => {
                            const newSelected = new Set(selectedMergeIds);
                            if (newSelected.has(dup.item_id)) {
                              newSelected.delete(dup.item_id);
                            } else {
                              newSelected.add(dup.item_id);
                            }
                            setSelectedMergeIds(newSelected);
                          }}
                          className="hover:bg-neutral-50 dark:hover:bg-neutral-950 border-b border-neutral-100 dark:border-neutral-800/50 cursor-pointer transition-colors"
                        >
                          <td className="p-3 text-center" onClick={e => e.stopPropagation()}>
                            <input 
                              type="checkbox" 
                              checked={isChecked}
                              onChange={(e) => {
                                const newSelected = new Set(selectedMergeIds);
                                if (e.target.checked) newSelected.add(dup.item_id);
                                else newSelected.delete(dup.item_id);
                                setSelectedMergeIds(newSelected);
                              }}
                              className="rounded text-orange-600 focus:ring-orange-500 w-4 h-4 cursor-pointer"
                            />
                          </td>
                          <td className="p-3 font-semibold text-neutral-800 dark:text-neutral-200">
                            {dup.item_name}
                            <span className="ml-1 text-[10px] text-neutral-400 font-normal">
                              ({folders?.find(f => f.folder_id === dup.folder_id)?.folder_name || "미지정"})
                            </span>
                          </td>
                          <td className="p-3 text-right text-neutral-600 dark:text-neutral-400 font-mono">
                            {dup.quantity} {dup.unit}
                          </td>
                          <td className="p-3 text-right text-neutral-500 font-mono truncate max-w-[100px]">
                            {dup.sku_code || "-"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="p-4 bg-neutral-50 dark:bg-neutral-900/50 border-t border-neutral-200 dark:border-neutral-800 flex gap-3">
              <button 
                onClick={() => {
                  setDuplicateMergeItems(null);
                  setSelectedMergeIds(new Set());
                  setPendingNewItem(null);
                }}
                className="py-3 px-4 flex-1 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl transition-colors text-sm"
              >
                취소
              </button>
              <button 
                onClick={() => executeAddItem(pendingNewItem, [])}
                className="py-3 px-4 flex-1 bg-neutral-200 hover:bg-neutral-300 text-neutral-700 font-bold rounded-xl transition-colors text-sm"
              >
                새 항목으로 추가
              </button>
              <button 
                onClick={() => executeAddItem(pendingNewItem, Array.from(selectedMergeIds))}
                disabled={selectedMergeIds.size === 0}
                className="py-3 px-4 flex-1 bg-orange-600 hover:bg-orange-700 text-white font-bold rounded-xl transition-colors shadow-lg shadow-orange-500/20 disabled:opacity-50 disabled:cursor-not-allowed text-sm"
              >
                선택 항목에 합산
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
