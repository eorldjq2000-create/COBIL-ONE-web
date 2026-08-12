import { useState, useEffect, useCallback, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { collection, query, where, getDocs, addDoc, updateDoc, doc, deleteDoc, serverTimestamp, onSnapshot, getDoc, orderBy, limit } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";
import { DEMO_SALES_ORDERS, DEMO_COLLECTIONS } from "@/lib/demoData";
import { useApiClient } from "@/lib/apiClient";
import { isCompanyWideScope, getViewableBranchSet } from "@/utils/permissions";


export function useSalesDashboard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { appUser, currentViewBranchId } = useAuth();
  const apiFetch = useApiClient();
  const { isDemoMode } = useFeatureFlags();


  const hasCustomPermission = appUser?.role === "master" || appUser?.role === "admin" || appUser?.custom_permissions?.canViewSales !== false;
  const canWrite = appUser?.role === "master" || appUser?.role === "admin" || appUser?.custom_permissions?.canWriteSales !== false;
  const canApproveOrders = appUser?.role === "master" || appUser?.role === "admin" || appUser?.custom_permissions?.canApproveOrders === true;

  const tab = (searchParams.get("tab") as "dashboard" | "sales" | "sales-reg" | "orders" | "order-approvals" | "approved-orders" | "collections") || "sales";
  const switchTab = (t: string) => router.push(`/sales?tab=${t}`, { scroll: false });

  const [salesOrders, setSalesOrders] = useState<any[]>([]);
  const [inventoryOrders, setInventoryOrders] = useState<any[]>([]);
  const [inventoryAlarms, setInventoryAlarms] = useState<any[]>([]);
  const [allItems, setAllItems] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [collections, setCollections] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // Forms
  const [showForm, setShowForm] = useState(false);
  const [showCollectionForm, setShowCollectionForm] = useState(false);
  const [colForm, setColForm] = useState({ client: "", amount: "", date: new Date().toISOString().slice(0, 10), memo: "", method: "통장입금" });
  const [isSubmittingCollection, setIsSubmittingCollection] = useState(false);
  
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<string>("ALL");
  const [form, setForm] = useState({ client: "", title: "", amount: "", memo: "", type: "SALE" as "SALE" | "PURCHASE" });

  const [selectedItemKey, setSelectedItemKey] = useState("");
  const [orderQty, setOrderQty] = useState<number | "">("");
  const [selectedClient, setSelectedClient] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // OCR
  const [showOcrModal, setShowOcrModal] = useState(false);
  const [ocrImage, setOcrImage] = useState<string | null>(null);
  const [ocrText, setOcrText] = useState("");
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrParsed, setOcrParsed] = useState({ client: "", title: "", amount: "", memo: "" });

  const getFilterBranch = useCallback((): string | string[] | null => {
    if (isCompanyWideScope(appUser?.rank, appUser?.role)) {
      return (currentViewBranchId === "ALL" || currentViewBranchId === "HQ" || !currentViewBranchId) ? null : currentViewBranchId;
    }

    const viewable = getViewableBranchSet(appUser?.rank, appUser?.role, appUser?.branch, appUser?.custom_permissions?.allowedBranches);
    if (viewable === 'ALL') return null;
    const list = Array.from(viewable);
    return list.length > 1 ? list : (list[0] || appUser?.branch || "본사");
  }, [appUser, currentViewBranchId]);

  const [expandedBranches, setExpandedBranches] = useState<Record<string, boolean>>({});
  const toggleBranch = (branch: string) => setExpandedBranches(prev => ({ ...prev, [branch]: !prev[branch] }));

  const [previousSnapshot, setPreviousSnapshot] = useState<any>(null);

  // 지난 달 스냅샷 데이터 로드 (TanStack Query 패턴 적용 - 여기서는 useEffect로 심플하게 구현하거나 useQuery 사용 가능)
  // useQuery 훅이 커스텀 훅 내에서 조건부로 실행될 수 없으므로 최상단에 배치
  const kstOffset = 9 * 60 * 60 * 1000;
  const now = new Date();
  const kstDate = new Date(now.getTime() + kstOffset);
  const year = kstDate.getUTCFullYear();
  const month = kstDate.getUTCMonth() + 1;
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const prevMonthStr = `${prevYear}-${String(prevMonth).padStart(2, '0')}`;
  
  const { data: snapshotData } = useQuery({
    queryKey: ['sales_snapshot', appUser?.company_code, prevMonthStr],
    queryFn: async () => {
      if (!appUser?.company_code) return null;
      const snap = await getDoc(doc(db, "Companies", appUser.company_code, "sales_snapshots", prevMonthStr));
      return snap.exists() ? snap.data() : null;
    },
    enabled: !!appUser?.company_code,
    staleTime: 5 * 60 * 1000,
  });

  const loadCollections = useCallback(() => {
    if (!appUser?.company_code) return () => {};
    const cc = appUser.company_code;
    const startDateStr = `${year}-${String(month).padStart(2, '0')}-01`;
    
    // 이번 달 데이터만 실시간 구독
    const q = query(collection(db, "Companies", cc, "Collections"), where("date", ">=", startDateStr));
    
    const unsubscribe = onSnapshot(q, (snap) => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      data.sort((a: any, b: any) => {
        const da = a.date || "";
        const db = b.date || "";
        return db.localeCompare(da);
      });
      setCollections(data);
    }, (error) => {
      console.error("Failed to load collections", error);
    });

    return unsubscribe;
  }, [appUser?.company_code, year, month]);

  const loadSalesOrders = useCallback(async () => {
    if (!appUser?.company_code) return;
    setLoading(true);
    try {
      const cc = appUser.company_code;
      const bFilter = getFilterBranch();
      
      const startDateStr = `${year}-${String(month).padStart(2, '0')}-01`;
      // Start of month (KST converted to UTC for query)
      const startOfMonthDate = new Date(`${startDateStr}T00:00:00+09:00`);
      
      let q = query(collection(db, "Companies", cc, "SalesOrders"), where("created_at", ">=", startOfMonthDate));
      if (bFilter) {
        q = Array.isArray(bFilter)
          ? query(q, where("branch_id", "in", bFilter.slice(0, 10)))
          : query(q, where("branch_id", "==", bFilter));
      }
      
      const snap = await getDocs(q);
      const data = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
      data.sort((a: any, b: any) => (b.created_at?.toMillis?.() || 0) - (a.created_at?.toMillis?.() || 0));
      setSalesOrders(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [appUser?.company_code, getFilterBranch, year, month]);

  const loadInventoryOrders = useCallback(() => {
    if (!appUser?.company_code) return;
    const cc = appUser.company_code;
    const bFilter = getFilterBranch();
    let q = collection(db, "Companies", cc, "Orders") as any;
    if (bFilter) {
      q = Array.isArray(bFilter)
        ? query(q, where("branch_id", "in", bFilter.slice(0, 10)))
        : query(q, where("branch_id", "==", bFilter));
    }

    return onSnapshot(q, snap => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() })) as any[];
      data.sort((a, b) => (b.created_at?.toMillis?.() || 0) - (a.created_at?.toMillis?.() || 0));
      setInventoryOrders(data);
    });
  }, [appUser?.company_code, getFilterBranch]);

  const loadInventoryAlarms = useCallback(() => {
    if (!appUser?.company_code) return;
    const cc = appUser.company_code;
    const bFilter = getFilterBranch();
    let q = query(
      collection(db, "Companies", cc, "Inventory_Transactions"),
      where("is_alarm", "==", true),
      orderBy("created_at", "desc"),
      limit(50)
    );
    if (bFilter) {
      if (Array.isArray(bFilter)) {
        q = query(
          collection(db, "Companies", cc, "Inventory_Transactions"),
          where("is_alarm", "==", true),
          where("branch_id", "in", bFilter.slice(0, 10)),
          orderBy("created_at", "desc"),
          limit(50)
        );
      } else {
        q = query(
          collection(db, "Companies", cc, "Inventory_Transactions"),
          where("is_alarm", "==", true),
          where("branch_id", "==", bFilter),
          orderBy("created_at", "desc"),
          limit(50)
        );
      }
    }
    return onSnapshot(q, snap => {
      const data = snap.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
      data.sort((a: any, b: any) => (b.created_at?.toMillis?.() || 0) - (a.created_at?.toMillis?.() || 0));
      setInventoryAlarms(data);
    });
  }, [appUser?.company_code, getFilterBranch]);

  const loadClientsAndItems = useCallback(async () => {
    if (!appUser?.company_code) return;
    const cc = appUser.company_code;
    
    const unsubscribeClients = onSnapshot(query(collection(db, "Companies", cc, "Clients")), snap => {
      setClients(snap.docs.map(d => ({ id: d.id, name: d.data().client_name, email: d.data().email })));
    });

    try {
      const listsSnap = await getDocs(query(
        collection(db, "Companies", cc, "Inventory_Lists"),
        where("is_deleted", "==", false)
      ));
      let listsDocs = listsSnap.docs;

      const isMaster = isCompanyWideScope(appUser?.rank, appUser?.role);
      const isHQView = !currentViewBranchId || currentViewBranchId === "ALL" || currentViewBranchId === "HQ";

      if (!isMaster || !isHQView) {
        if (isMaster) {
          listsDocs = listsDocs.filter(d => {
            const b = d.data().branch_id || "공통";
            return b === "공통" || b === currentViewBranchId;
          });
        } else {
          const viewable = getViewableBranchSet(appUser?.rank, appUser?.role, appUser?.branch, appUser?.custom_permissions?.allowedBranches);
          listsDocs = listsDocs.filter(d => {
            const b = d.data().branch_id || "공통";
            return b === "공통" || (viewable !== 'ALL' && viewable.has(b));
          });
        }
      }

      const getPriority = (branchId: string) => {
        if (branchId === '공통' || branchId === '공용') return 1;
        if (branchId === '본사' || branchId === 'HQ') return 2;
        return 3;
      };

      listsDocs.sort((a, b) => {
        const dataA = a.data();
        const dataB = b.data();
        const bA = dataA.branch_id || '공통';
        const bB = dataB.branch_id || '공통';
        const pA = getPriority(bA);
        const pB = getPriority(bB);
        if (pA !== pB) return pA - pB;
        if (pA === 3 && bA !== bB) {
          return bA.localeCompare(bB);
        }
        return dataA.list_name.localeCompare(dataB.list_name);
      });

      const itemSnaps = await Promise.all(
        listsDocs.map(ld => getDocs(collection(db, "Companies", cc, "Lists", ld.id, "Items")))
      );

      const items: any[] = [];
      listsDocs.forEach((ld, idx) => {
        const snap = itemSnaps[idx];
        const b = ld.data().branch_id || "공통";
        const displayName = `[${b}] ${ld.data().list_name}`;
        
        snap.forEach(d => {
          items.push({
            id: d.id,
            list_id: ld.id,
            list_name: displayName,
            ...d.data()
          });
        });
      });
      setAllItems(items);
    } catch (e) {
      console.error(e);
    }

    return () => {
      unsubscribeClients();
    };
  }, [appUser?.company_code]);

  useEffect(() => {
    if (appUser?.company_code) {
      loadSalesOrders();
      const unsubCollections = loadCollections();
      const unsubInvOrders = loadInventoryOrders();
      const unsubAlarms = loadInventoryAlarms();
      loadClientsAndItems();

      return () => {
        unsubCollections?.();
        unsubInvOrders?.();
        unsubAlarms?.();
      };
    }
  }, [appUser?.company_code, loadSalesOrders, loadCollections, loadInventoryOrders, loadInventoryAlarms, loadClientsAndItems]);

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appUser?.company_code) return;
    if (!colForm.client || !colForm.amount || !colForm.date) {
      toast.error("필수 항목을 입력해주세요.");
      return;
    }
    setIsSubmittingCollection(true);
    try {
      // API를 통한 백엔드 트랜잭션 처리 (보안 룰 API-First 원칙 준수)
      const res = await apiFetch('/api/trade/collections', {
        method: 'POST',
        body: JSON.stringify({
          payload: {
            client: colForm.client,
            amount: Number(colForm.amount),
            date: colForm.date,
            method: colForm.method,
            memo: colForm.memo
          }
        })
      });

      if (!res.ok) {
        throw new Error('수금 처리 중 오류가 발생했습니다.');
      }
      toast.success("수금 기록이 성공적으로 등록되었습니다.");
      setShowCollectionForm(false);
      setColForm({ client: "", amount: "", date: new Date().toISOString().slice(0, 10), memo: "", method: "통장입금" });
      // onSnapshot이 자동 처리하므로 await loadCollections() 제거
    } catch (e) {
      console.error(e);
      toast.error("등록 실패");
    } finally {
      setIsSubmittingCollection(false);
    }
  };

  const handleDeleteCollection = async (id: string) => {
    if (!appUser?.company_code) return;
    if (!confirm("이 수금 기록을 삭제하시겠습니까?")) return;
    try {
      const res = await apiFetch(`/api/sales/delete?type=collection&id=${id}`, {
        method: 'DELETE'
      });
      if (!res.ok) {
        const resData = await res.json().catch(() => ({}));
        throw new Error(resData.error || '삭제 실패');
      }
      toast.success("수금 기록이 삭제되었습니다.");
    } catch (e: any) {
      console.error(e);
      toast.error(e.message || "삭제 실패");
    }
  };

  const clientReceivables = useMemo(() => {
    const map: Record<string, { totalSales: number; totalCollected: number }> = {};
    
    // 1. 지난 달 누적 스냅샷 적용 (하이브리드 읽기)
    if (snapshotData?.cumulative_client_balances) {
      Object.entries(snapshotData.cumulative_client_balances).forEach(([clientName, data]: [string, any]) => {
         map[clientName] = { totalSales: data.totalSales, totalCollected: data.totalCollected };
      });
    }

    // 2. 현재 활성 거래처 맵 세팅 (초기화)
    clients.forEach(c => {
      if (!map[c.name]) map[c.name] = { totalSales: 0, totalCollected: 0 };
    });
    
    // 3. 이번 달 실시간 데이터 합산
    const effectiveSalesOrders = isDemoMode ? [...DEMO_SALES_ORDERS, ...salesOrders] : salesOrders;
    const effectiveCollections = isDemoMode ? [...DEMO_COLLECTIONS, ...collections] : collections;

    effectiveSalesOrders.forEach(o => {
      if (o.type === "SALE" && o.status !== "CANCELED") {
        const clientName = o.client || "기타";
        if (!map[clientName]) map[clientName] = { totalSales: 0, totalCollected: 0 };
        map[clientName].totalSales += o.amount || 0;
      }
    });
    effectiveCollections.forEach(c => {
      const clientName = c.client || "기타";
      if (!map[clientName]) map[clientName] = { totalSales: 0, totalCollected: 0 };
      map[clientName].totalCollected += c.amount || 0;
    });
    
    return Object.entries(map).map(([name, data]) => ({
      name,
      totalSales: data.totalSales,
      totalCollected: data.totalCollected,
      receivable: data.totalSales - data.totalCollected
    })).sort((a, b) => b.receivable - a.receivable);
  }, [clients, salesOrders, collections, isDemoMode, snapshotData]);

  const handleCreateSalesOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appUser?.company_code || !form.client || !form.title || !form.amount) {
      toast.error("필수 항목을 모두 기입해주세요.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await apiFetch('/api/trade/sales-orders', {
        method: 'POST',
        body: JSON.stringify({
          payload: {
            client: form.client,
            title: form.title,
            amount: Number(form.amount),
            memo: form.memo,
            type: form.type,
            branch_id: appUser.branch || "본사"
          }
        })
      });

      if (!res.ok) {
        throw new Error('영업 주문 처리 중 오류가 발생했습니다.');
      }
      toast.success("거래 내역이 등록되었습니다.");
      setShowForm(false);
      setForm({ client: "", title: "", amount: "", memo: "", type: "SALE" });
      await loadSalesOrders();
    } catch (err) {
      console.error(err);
      toast.error("등록에 실패했습니다.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteSalesOrder = async (id: string) => {
    if (!appUser?.company_code) return;
    if (!confirm("정말로 이 기록을 삭제하시겠습니까?")) return;
    try {
      const res = await apiFetch(`/api/sales/delete?type=sales_order&id=${id}`, {
        method: 'DELETE'
      });
      if (!res.ok) {
        const resData = await res.json().catch(() => ({}));
        throw new Error(resData.error || '삭제 실패');
      }
      toast.success("삭제되었습니다.");
      await loadSalesOrders();
    } catch (e: any) {
      console.error(e);
      toast.error(e.message || "삭제 실패");
    }
  };

  return {
    tab,
    switchTab,
    salesOrders: isDemoMode ? [...DEMO_SALES_ORDERS, ...salesOrders] : salesOrders,

    inventoryOrders,
    inventoryAlarms,
    allItems,
    clients,
    collections: isDemoMode ? [...DEMO_COLLECTIONS, ...collections] : collections,
    loading,

    showForm,
    setShowForm,
    showCollectionForm,
    setShowCollectionForm,
    colForm,
    setColForm,
    isSubmittingCollection,
    search,
    setSearch,
    filterStatus,
    setFilterStatus,
    form,
    setForm,
    selectedItemKey,
    setSelectedItemKey,
    orderQty,
    setOrderQty,
    selectedClient,
    setSelectedClient,
    isSubmitting,
    showOcrModal,
    setShowOcrModal,
    ocrImage,
    setOcrImage,
    ocrText,
    setOcrText,
    ocrLoading,
    setOcrLoading,
    ocrParsed,
    setOcrParsed,
    expandedBranches,
    toggleBranch,
    hasCustomPermission,
    canWrite,
    canApproveOrders,
    clientReceivables,
    loadSalesOrders,
    handleCreateCollection,
    handleDeleteCollection,
    handleCreateSalesOrder,
    handleDeleteSalesOrder,
  };
}
