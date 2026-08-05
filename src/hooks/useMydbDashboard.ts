import { useState, useEffect, useDeferredValue, useMemo } from "react";
import { useRouter } from "next/navigation";
import { collection, query, where, onSnapshot, doc, getDocs, collectionGroup } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { DEMO_ITEMS } from "@/lib/demoData";


export interface Item {
  item_id: string;
  list_id: string;
  folder_id: string;
  item_name: string;
  sku_code: string;
  quantity: number;
  unit: string;
  safety_stock: number;
  status: string;
  updated_at: any;
  expiration_date?: string;
  max_stock?: number;
}

export interface InventoryList {
  list_id: string;
  list_name: string;
  branch_id?: string;
}

export type DashboardTabType = 'ai' | 'calendar' | 'inventory';

export function useMydbDashboard() {
  const router = useRouter();
  const { appUser, currentViewBranchId } = useAuth();
  const { isDemoMode } = useFeatureFlags();
  const { t } = useLanguage();
  
  const [lowStockItems, setLowStockItems] = useState<Item[]>([]);
  const [expiringItems, setExpiringItems] = useState<Item[]>([]);
  const [lists, setLists] = useState<InventoryList[]>([]);
  
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [dashboardTab, setDashboardTab] = useState<DashboardTabType>('ai');

  // Weather States
  const [weather, setWeather] = useState<{ temp: number; status: string; location: string } | null>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('cobil_last_weather');
      if (saved) {
        try {
          return JSON.parse(saved);
        } catch (e) {
          console.warn("Saved weather parse error", e);
        }
      }
    }
    return {
      temp: 22,
      status: "맑음",
      location: "서울시 중구"
    };
  });
  const [weatherLoading, setWeatherLoading] = useState(false);

  // Mascot Bubble Message (Dynamic useMemo for i18n stale closure prevention)
  const [customMascotBubble, setCustomMascotBubble] = useState<string | null>(null);

  const defaultWeatherBubble = useMemo(() => {
    if (!weather) {
      return t("날씨가 참 맑습니다! 오늘도 안전하고 활기찬 하루 되세요! ☀️");
    }
    const finalLocation = weather.location || "서울시 중구";
    if (weather.status === '비') {
      return `${finalLocation}${t('에 비가 내리고 있어요! 자재창고 침수 유입을 철저하게 대비해 주세요! ☔')}`;
    }
    if (weather.status === '눈') {
      return `${finalLocation}${t('에 눈이 옵니다! 납품 차량 및 통행로 결빙에 주의하세요! ❄️')}`;
    }
    if (weather.status === '흐림') {
      return `${finalLocation} ${t('하늘이 다소 흐리네요. 오늘 하루도 기운 내세요! ☁️')}`;
    }
    return `${finalLocation} ${t('날씨가 참 맑습니다! 오늘도 안전하고 활기찬 하루 되세요! ☀️')}`;
  }, [weather, t]);

  const mascotBubble = customMascotBubble ?? defaultWeatherBubble;
  const [isCEO, setIsCEO] = useState(false);

  const [indexError, setIndexError] = useState<string | null>(null);
  const [listCounts, setListCounts] = useState<Record<string, number>>({});
  const [isDownloading, setIsDownloading] = useState(false);
  const [allItems, setAllItems] = useState<Item[]>([]);
  const [allItemsSearch, setAllItemsSearch] = useState("");

  const [sortColumn, setSortColumn] = useState<"item_name" | "sku_code" | "status" | "quantity" | "safety_stock" | "list_name">("item_name");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 50;

  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [printSelectedList, setPrintSelectedList] = useState<string>("all");

  const isUserCEO = appUser?.rank === "대표" || appUser?.role === "master";

  useEffect(() => {
    setIsCEO(isUserCEO);
  }, [isUserCEO]);

  // Page Prefetching
  useEffect(() => {
    if (typeof window !== "undefined") {
      router.prefetch("/warehouse/transactions");
      router.prefetch("/warehouse/clients");
      router.prefetch("/meetings");
      router.prefetch("/settings");
      router.prefetch("/board/notice");
      router.prefetch("/support");
      router.prefetch("/system-notices");
    }
  }, [router]);

  useEffect(() => {
    if (lists.length > 0 && typeof window !== "undefined") {
      lists.forEach(list => {
        router.prefetch(`/warehouse/lists/${list.list_id}`);
      });
    }
  }, [lists, router]);

  // Geolocation and Weather
  useEffect(() => {
    const fetchWeather = async (lat: number, lon: number, locationName?: string) => {
      setWeatherLoading(true);
      try {
        let finalLocation = locationName || "서울시 중구";
        
        if (!locationName) {
          try {
            const geoRes = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&accept-language=ko`, {
              headers: {
                'User-Agent': 'CobilDashboard/1.0 (eorldjq2000@gmail.com)'
              }
            });
            if (geoRes.ok) {
              const geoData = await geoRes.json();
              const addr = geoData.address || {};
              const city = addr.city || addr.town || addr.village || "";
              const borough = addr.borough || addr.suburb || addr.city_district || "";
              const province = addr.province || addr.state || "";
              
              const parts = [];
              if (province) parts.push(province.replace(/특별시|광역시|특별자치시|특별자치도/g, "시"));
              if (city && city !== province) parts.push(city);
              if (borough) parts.push(borough);
              
              if (parts.length > 0) {
                finalLocation = parts.join(" ");
              } else {
                finalLocation = geoData.display_name?.split(',')[0] || "현 위치";
              }
            }
          } catch (geoErr) {
            console.error("Reverse geocoding failed, fallback to default name", geoErr);
          }
        }

        const res = await fetch(`/api/finance/weather?lat=${lat}&lon=${lon}`);
        if (res.ok) {
          const data = await res.json();
          const nextWeather = { temp: data.temp, status: data.status, location: finalLocation };
          setWeather(nextWeather);
          if (typeof window !== 'undefined') {
            localStorage.setItem('cobil_last_weather', JSON.stringify(nextWeather));
          }
        } else {
          const hour = new Date().getHours();
          const temp = hour >= 9 && hour < 18 ? 24 : 18;
          const nextWeather = { temp, status: '맑음', location: finalLocation };
          setWeather(nextWeather);
          if (typeof window !== 'undefined') {
            localStorage.setItem('cobil_last_weather', JSON.stringify(nextWeather));
          }
        }
      } catch (err) {
        console.error("Failed to load KMA weather data", err);
        const hour = new Date().getHours();
        const temp = hour >= 9 && hour < 18 ? 24 : 18;
        const nextWeather = { temp, status: '맑음', location: "서울시 중구" };
        setWeather(nextWeather);
        if (typeof window !== 'undefined') {
          localStorage.setItem('cobil_last_weather', JSON.stringify(nextWeather));
        }
      } finally {
        setWeatherLoading(false);
      }
    };

    const tryIpLocation = async () => {
      try {
        const ipRes = await fetch('https://get.geojs.io/v1/ip/geo.json');
        if (ipRes.ok) {
          const ipData = await ipRes.json();
          if (ipData.latitude && ipData.longitude) {
            fetchWeather(parseFloat(ipData.latitude), parseFloat(ipData.longitude));
            return;
          }
        }
      } catch (ipErr) {
        console.error("IP geolocation failed", ipErr);
      }
      fetchWeather(37.5665, 126.9780, "서울시 중구");
    };

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          fetchWeather(pos.coords.latitude, pos.coords.longitude);
        },
        () => {
          tryIpLocation();
        },
        { timeout: 7000 }
      );
    } else {
      tryIpLocation();
    }
  }, []);

  // Fetch lists
  useEffect(() => {
    if (!db || !appUser?.company_code) return;
    const listsQuery = query(
      collection(db, "Companies", appUser.company_code, "Inventory_Lists"),
      where("is_deleted", "==", false)
    );

    const unsubscribeLists = onSnapshot(listsQuery, (snapshot) => {
      let fetchedLists = snapshot.docs.map(doc => {
        const data = doc.data();
        const branchId = data.branch_id || "공통";
        const displayName = `[${branchId}] ${data.list_name}`;
        return { 
          list_id: doc.id, 
          list_name: displayName,
          branch_id: data.branch_id || "공통"
        };
      });

      const isMaster = appUser?.rank === "대표" || appUser?.role === "master";
      const isHQView = !currentViewBranchId || currentViewBranchId === "ALL" || currentViewBranchId === "HQ";
      
      if (!isMaster || !isHQView) {
        const filterBranch = isMaster ? currentViewBranchId : (appUser?.branch || "공통");
        fetchedLists = fetchedLists.filter(list => 
          list.branch_id === "공통" || list.branch_id === filterBranch
        );
      }

      const getPriority = (branchId: string) => {
        if (branchId === '공통' || branchId === '공용') return 1;
        if (branchId === '본사' || branchId === 'HQ') return 2;
        return 3;
      };

      fetchedLists.sort((a, b) => {
        const pA = getPriority(a.branch_id);
        const pB = getPriority(b.branch_id);
        if (pA !== pB) return pA - pB;
        if (pA === 3 && a.branch_id !== b.branch_id) {
          return a.branch_id.localeCompare(b.branch_id);
        }
        // If same branch, sort by list_name
        const aName = a.list_name.split('] ')[1] || a.list_name;
        const bName = b.list_name.split('] ')[1] || b.list_name;
        return aName.localeCompare(bName);
      });

      if (isDemoMode) {
        fetchedLists.unshift({
          list_id: "demo-list",
          list_name: "[본사] 시연용 창고 (데모)",
          branch_id: "본사"
        });
      }

      setLists(fetchedLists);
    }, (error) => {
      console.error("Lists load error:", error);
    });
    return () => unsubscribeLists();
  }, [appUser?.company_code, appUser?.rank, appUser?.role, appUser?.branch, currentViewBranchId, isDemoMode]);

  // Fetch all items count for all employees to enable global inventory search
  useEffect(() => {
    if (!db || !appUser?.company_code) return;
    
    if (lists.length === 0) {
      if (isDemoMode) {
        setListCounts({ "demo-list": DEMO_ITEMS.length });
        setAllItems([...DEMO_ITEMS]);
      } else {
        setListCounts({});
        setAllItems([]);
      }
      return;
    }
    
    const unsubscribes = lists.map(list => {
      if (list.list_id === "demo-list") {
        setListCounts(prev => ({ ...prev, "demo-list": DEMO_ITEMS.length }));
        setAllItems(prev => {
          const filtered = prev.filter(i => i.list_id !== 'demo-list');
          return isDemoMode ? [...DEMO_ITEMS, ...filtered] : filtered;
        });
        return () => {}; // dummy unsubscribe
      }

      const listItemsQuery = query(collection(db, "Companies", appUser.company_code, "Lists", list.list_id, "Items"));

      return onSnapshot(listItemsQuery, (snapshot) => {
        const items = snapshot.docs.map(doc => ({ item_id: doc.id, list_id: list.list_id, ...doc.data() })) as Item[];
        setListCounts(prev => ({
          ...prev,
          [list.list_id]: snapshot.size
        }));
        setAllItems(prev => {
          // 'demo-list' ID를 가진 데모 품목과 현재 list_id 실 품목 둘 다 제거 후 재삽입
          const filtered = prev.filter(
            i => i.list_id !== list.list_id && i.list_id !== 'demo-list'
          );
          const realItems = [...filtered, ...items].sort(
            (a, b) => a.item_name.localeCompare(b.item_name)
          );
          // isDemoMode ON: 데모 품목을 앞에 배치해 발표용 임팩트 확보
          return isDemoMode ? [...DEMO_ITEMS, ...realItems] : realItems;
        });

      }, (error) => {
        console.error(`Items load error for list ${list.list_id}:`, error);
      });
    });
    
    return () => {
      unsubscribes.forEach(unsub => unsub());
    };
  }, [lists, isUserCEO, appUser?.company_code, isDemoMode]);

  // Fetch low stock & expiring items
  useEffect(() => {
    if (!db || !appUser?.company_code) return;
    setIndexError(null);

    const activeListIdSet = new Set(lists.map(l => l.list_id));

    const lowStockQuery = query(
      collectionGroup(db, "Items"), 
      where("company_code", "==", appUser.company_code),
      where("status", "in", ["부족", "품절"])
    );
    
    const unsubscribeLowStock = onSnapshot(lowStockQuery, (snapshot) => {
      const data = snapshot.docs
        .map(doc => {
          const listId = doc.ref.parent.parent?.id || "";
          return { item_id: doc.id, list_id: listId, ...doc.data() };
        })
        .filter((item: any) => activeListIdSet.has(item.list_id) && item.is_deleted !== true) as Item[];
      setLowStockItems(data);
    }, (error: any) => {
      console.error("Low Stock Error:", error);
      if (error.message && error.message.includes("indexes?create")) {
        setIndexError(error.message);
      }
    });

    const expiringQuery = query(
      collectionGroup(db, "Items"), 
      where("company_code", "==", appUser.company_code),
      where("expiration_date", ">=", "1000-01-01")
    );
    
    const unsubscribeExpiring = onSnapshot(expiringQuery, (snapshot) => {
      const today = new Date();
      const data = snapshot.docs
        .map(doc => {
          const listId = doc.ref.parent.parent?.id || "";
          return { item_id: doc.id, list_id: listId, ...doc.data() };
        })
        .filter((item: any) => activeListIdSet.has(item.list_id) && item.is_deleted !== true) as Item[];
      
      const filtered = data.filter(item => {
        if (!item.expiration_date) return false;
        const expDate = new Date(item.expiration_date);
        const diffDays = Math.ceil((expDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
        (item as any)._diffDays = diffDays;
        return diffDays <= 30;
      }).sort((a, b) => ((a as any)._diffDays || 0) - ((b as any)._diffDays || 0));
      
      setExpiringItems(filtered);
    }, (error: any) => {
      console.error("Expiring Error:", error);
      if (error.message && error.message.includes("indexes?create")) {
        setIndexError(error.message);
      }
    });

    return () => {
      unsubscribeLowStock();
      unsubscribeExpiring();
    };
  }, [appUser?.company_code, lists]);

  // Synchronize dashboardTab from URL query params on mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get('tab');
      if (tab === 'calendar' || tab === 'inventory' || tab === 'ai') {
        setDashboardTab(tab as any);
      }
    }
  }, []);

  // Search and Sorting calculations
  const deferredAllItemsSearch = useDeferredValue(allItemsSearch);

  const filteredAllItems = useMemo(() => {
    return allItems.filter(item =>
      item.item_name.toLowerCase().includes(deferredAllItemsSearch.toLowerCase()) ||
      (item.sku_code || "").toLowerCase().includes(deferredAllItemsSearch.toLowerCase())
    );
  }, [allItems, deferredAllItemsSearch]);

  const sortedAllItems = useMemo(() => {
    return [...filteredAllItems].sort((a, b) => {
      const getListName = (it: Item) => lists.find(l => l.list_id === it.list_id)?.list_name || "-";
      const getStatus = (it: Item) => {
        const today = new Date(); today.setHours(0,0,0,0);
        const isExpired = it.expiration_date && new Date(it.expiration_date) < today;
        const isExpiring = it.expiration_date && !isExpired && Math.ceil((new Date(it.expiration_date).getTime() - today.getTime()) / (1000 * 60 * 60 * 24)) <= 30;
        return isExpired ? "만료됨" : (isExpiring ? "임박" : (it.status || "정상"));
      };

      let aVal: any = a.item_name;
      let bVal: any = b.item_name;
      
      if (sortColumn === "item_name") { aVal = a.item_name; bVal = b.item_name; }
      else if (sortColumn === "sku_code") { aVal = a.sku_code || ""; bVal = b.sku_code || ""; }
      else if (sortColumn === "quantity") { aVal = a.quantity; bVal = b.quantity; }
      else if (sortColumn === "safety_stock") { aVal = a.safety_stock; bVal = b.safety_stock; }
      else if (sortColumn === "list_name") { aVal = getListName(a); bVal = getListName(b); }
      else if (sortColumn === "status") { aVal = getStatus(a); bVal = getStatus(b); }

      if (typeof aVal === "number" && typeof bVal === "number") {
        return sortDirection === "asc" ? aVal - bVal : bVal - aVal;
      }
      return sortDirection === "asc"
        ? String(aVal).localeCompare(String(bVal))
        : String(bVal).localeCompare(String(aVal));
    });
  }, [filteredAllItems, sortColumn, sortDirection, lists]);

  const paginatedItems = useMemo(() => {
    return sortedAllItems.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);
  }, [sortedAllItems, currentPage]);

  const totalPages = Math.max(1, Math.ceil(sortedAllItems.length / itemsPerPage));

  useEffect(() => {
    setCurrentPage(1);
  }, [allItemsSearch]);

  const handleSort = (col: typeof sortColumn) => {
    if (sortColumn === col) {
      setSortDirection(prev => prev === "asc" ? "desc" : "asc");
    } else {
      setSortColumn(col);
      setSortDirection("asc");
    }
  };

  const handleDownloadBackup = async () => {
    if (!db || !appUser?.company_code) return;
    setIsDownloading(true);
    try {
      if (!(window as any).ExcelJS) {
        toast.loading("고급 엑셀 엔진을 불러오는 중입니다...", { id: "excel-load" });
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement("script");
          script.src = "https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.3.0/exceljs.min.js";
          script.onload = () => resolve();
          script.onerror = () => reject(new Error("엑셀 엔진 로드 실패"));
          document.head.appendChild(script);
        });
        toast.dismiss("excel-load");
      }

      const ExcelJS = (window as any).ExcelJS;
      if (!ExcelJS) throw new Error("ExcelJS 라이브러리를 찾을 수 없습니다.");

      const workbook = new ExcelJS.Workbook();
      let hasData = false;
      
      for (let i = 0; i < lists.length; i++) {
        const list = lists[i];
        const q = query(collection(db, "Companies", appUser.company_code, "Lists", list.list_id, "Items"));

        const snapshot = await getDocs(q);
        const listItems: any[] = [];
        
        const safeNum = (val: any) => {
          if (typeof val === 'string' && val.trim() !== '') {
            const num = Number(val);
            if (!isNaN(num) && String(num) === val.trim()) return num;
          }
          return val || "";
        };
        
        snapshot.forEach(doc => {
          const data = doc.data();
          listItems.push([
            safeNum(data.item_name),
            safeNum(data.sku_code),
            data.category || "",
            data.unit || "",
            Number(data.quantity) || 0,
            Number(data.price) || 0,
            data.status || "정상",
            data.expiration_date || "",
            data.created_at?.toDate ? data.created_at.toDate().toLocaleString() : "",
            data.updated_at?.toDate ? data.updated_at.toDate().toLocaleString() : "",
            data.manager_name || ""
          ]);
        });

        let safeName = list.list_name.replace(/[\[\]\*\\\?\/\:]/g, "").substring(0, 31);
        if (!safeName) safeName = `Sheet${i + 1}`;

        const worksheet = workbook.addWorksheet(safeName);

        if (listItems.length > 0) {
          hasData = true;
          const headerRow = worksheet.addRow(['품명', '바코드/SKU', '분류', '단위', '재고수량', '입고단가', '상태', '유통기한', '등록일', '최근수정일', '담당자']);
          headerRow.eachCell((cell) => {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4F81BD' } };
            cell.font = { color: { argb: 'FFFFFFFF' }, bold: true };
            cell.alignment = { vertical: 'middle', horizontal: 'center' };
          });
          worksheet.addRows(listItems);
          worksheet.eachRow((row, rowNumber) => {
            if (rowNumber > 1) {
              row.eachCell((cell) => { cell.alignment = { vertical: 'middle', horizontal: 'left' }; });
            }
          });
          worksheet.autoFilter = `A1:K${listItems.length + 1}`;
          worksheet.columns = [
            { width: 25 }, { width: 15 }, { width: 12 }, { width: 8 }, { width: 10 }, 
            { width: 12 }, { width: 10 }, { width: 15 }, { width: 20 }, { width: 20 }, { width: 15 }
          ];
        } else {
          worksheet.addRow(["이 창고에는 재고 데이터가 없습니다."]);
          worksheet.columns = [{ width: 40 }];
        }
      }

      if (!hasData && workbook.worksheets.length === 0) {
        toast.error("다운로드할 창고가 없습니다.");
        setIsDownloading(false);
        return;
      }

      const buffer = await workbook.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `재고데이터_창고별백업_${new Date().toISOString().slice(0, 10)}.xlsx`;
      anchor.click();
      window.URL.revokeObjectURL(url);
      toast.success("전체 재고 데이터가 성공적으로 다운로드되었습니다.");
    } catch (e) {
      console.error(e);
      toast.error("다운로드 중 실패했습니다.");
    } finally {
      setIsDownloading(false);
    }
  };

  return {
    lowStockItems,
    expiringItems,
    lists,
    searchQuery,
    setSearchQuery,
    isSearching,
    setIsSearching,
    dashboardTab,
    setDashboardTab,
    weather,
    weatherLoading,
    mascotBubble,
    setMascotBubble: setCustomMascotBubble,
    isCEO,
    indexError,
    listCounts,
    isDownloading,
    allItems,
    allItemsSearch,
    setAllItemsSearch,
    sortColumn,
    sortDirection,
    currentPage,
    setCurrentPage,
    paginatedItems,
    totalPages,
    isPrintModalOpen,
    setIsPrintModalOpen,
    printSelectedList,
    setPrintSelectedList,
    handleSort,
    handleDownloadBackup,
  };
}
