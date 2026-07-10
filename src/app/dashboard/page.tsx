"use client"

import { useEffect, useState, useDeferredValue } from "react"
import { collectionGroup, query, onSnapshot, where, collection, getDocs } from "firebase/firestore"
import { db, auth } from "@/lib/firebase"
import { AlertTriangle, Package, ShieldAlert, Download, Search, Printer, X, LogOut, ArrowUp, ArrowDown } from "lucide-react"
import { useAuth } from "@/contexts/AuthContext"
import { useRouter } from "next/navigation"
import DashboardCalendar from "@/components/DashboardCalendar"
import DashboardPieChart from "@/components/DashboardPieChart"
import { toast } from "sonner"
import { printItems } from "@/lib/printUtils"

interface Item {
  item_id: string
  list_id: string
  folder_id: string
  item_name: string
  sku_code: string
  quantity: number
  unit: string
  safety_stock: number
  status: string
  updated_at: any
  expiration_date?: string
  max_stock?: number
}

interface InventoryList {
  list_id: string
  list_name: string
}

export default function Dashboard() {
  const router = useRouter()
  const [lowStockItems, setLowStockItems] = useState<Item[]>([])
  const [expiringItems, setExpiringItems] = useState<Item[]>([])
  const [lists, setLists] = useState<InventoryList[]>([])

  // PWA 오프라인 사용성을 극대화하기 위해 백그라운드에서 주요 화면 코드들을 선제 다운로드(Prefetch)
  useEffect(() => {
    if (typeof window !== "undefined") {
      router.prefetch("/transactions")
      router.prefetch("/clients")
      router.prefetch("/meetings")
      router.prefetch("/settings")
      router.prefetch("/board/notice")
      router.prefetch("/support")
      router.prefetch("/system-notices")
    }
  }, [router])

  useEffect(() => {
    if (lists.length > 0 && typeof window !== "undefined") {
      lists.forEach(list => {
        router.prefetch(`/lists/${list.list_id}`)
      })
    }
  }, [lists, router])
  const [indexError, setIndexError] = useState<string | null>(null)
  const [listCounts, setListCounts] = useState<Record<string, number>>({})
  const [isDownloading, setIsDownloading] = useState(false)
  const [allItems, setAllItems] = useState<Item[]>([])
  const [allItemsSearch, setAllItemsSearch] = useState("")
  
  const [sortColumn, setSortColumn] = useState<"item_name" | "sku_code" | "status" | "quantity" | "safety_stock" | "list_name">("item_name")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc")

  // 페이징 상태 추가
  const [currentPage, setCurrentPage] = useState(1)
  const itemsPerPage = 50

  // 검색어 변경 시 페이지 1로 초기화
  useEffect(() => {
    setCurrentPage(1)
  }, [allItemsSearch])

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

  const { appUser } = useAuth()
  const [greetingMessage, setGreetingMessage] = useState("")
  
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false)
  const [printSelectedList, setPrintSelectedList] = useState<string>("all")

  const isCEO = appUser?.rank === "대표" || appUser?.role === "master"

  useEffect(() => {
    if (isCEO) {
      const hour = new Date().getHours();
      let messages = [];
      if (hour >= 5 && hour < 16) {
        messages = [
          "대표님, 오늘 하루도 화이팅입니다~!! 🌟",
          "좋은 아침입니다! 오늘 하루도 순조롭게 풀리길 바랍니다. 🚀",
          "활기찬 하루의 시작, 오늘도 멋진 성과 기대하겠습니다! 💪",
          "새로운 아침입니다. 오늘도 긍정적인 에너지로 가득 채워보세요! ✨",
          "대표님의 리더십으로 오늘도 성공적인 하루가 될 것입니다! 👏"
        ];
      } else {
        messages = [
          "오늘도 고생하셨습니다~!!! 푹 쉬시고 내일 뵙겠습니다. 🌙",
          "수고 많으셨습니다. 편안한 저녁 시간 보내세요. 🍷",
          "오늘 하루도 수많은 결정 내리시느라 고생하셨습니다! 👍",
          "대표님의 노고에 감사드립니다. 평안한 밤 되세요. 🌌",
          "바쁜 하루 마무리 잘 하시고, 재충전의 시간 가지시길 바랍니다. 💤"
        ];
      }
      setGreetingMessage(messages[Math.floor(Math.random() * messages.length)]);
    }
  }, [isCEO]);

  const handleDownloadBackup = async () => {
    if (!db || !appUser?.company_code) return;
    setIsDownloading(true);
    try {
      // Load ExcelJS from CDN dynamically to create native Excel Tables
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
      
      const companyCode = appUser.company_code;
      for (let i = 0; i < lists.length; i++) {
        const list = lists[i];
        const q = query(collection(db, "Companies", companyCode, "Lists", list.list_id, "Items"));
        const snapshot = await getDocs(q);
        const listItems: any[] = [];
        
        const safeNum = (val: any) => {
          if (typeof val === 'string' && val.trim() !== '') {
            const num = Number(val);
            // Convert to number only if it doesn't lose leading zeros or change precision
            if (!isNaN(num) && String(num) === val.trim()) {
              return num;
            }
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
          
          // Create Header Row
          const headerRow = worksheet.addRow(['품명', '바코드/SKU', '분류', '단위', '재고수량', '입고단가', '상태', '유통기한', '등록일', '최근수정일', '담당자']);
          
          // Style Header Row
          headerRow.eachCell((cell) => {
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: 'FF4F81BD' } // Nice blue color
            };
            cell.font = {
              color: { argb: 'FFFFFFFF' },
              bold: true
            };
            cell.alignment = { vertical: 'middle', horizontal: 'center' };
          });

          // Add Data Rows
          worksheet.addRows(listItems);

          // Apply consistent left alignment to all data rows
          worksheet.eachRow((row, rowNumber) => {
            if (rowNumber > 1) { // Skip header
              row.eachCell((cell) => {
                cell.alignment = { vertical: 'middle', horizontal: 'left' };
              });
            }
          });

          // Add reliable AutoFilter without Table conflicts
          worksheet.autoFilter = `A1:K${listItems.length + 1}`;

          // Set column widths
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

      // Download the file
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
      toast.error("데이터 백업 다운로드 중 오류가 발생했습니다.");
    } finally {
      setIsDownloading(false);
    }
  }

  const handlePrint = () => {
    let itemsToPrint = allItems;
    let title = "전체 창고 재고 내역";
    
    if (printSelectedList !== "all") {
      itemsToPrint = allItems.filter(item => item.list_id === printSelectedList);
      const listName = lists.find(l => l.list_id === printSelectedList)?.list_name || "알 수 없는 창고";
      title = `[${listName}] 창고 재고 내역`;
    }

    if (itemsToPrint.length === 0) {
      toast.error("인쇄할 재고 데이터가 없습니다.");
      return;
    }
    
    toast.info("인쇄 준비 중입니다...");
    printItems(title, itemsToPrint, true);
    setIsPrintModalOpen(false);
  }

  // Fetch lists for mapping list_id to list_name
  useEffect(() => {
    if (!db || !appUser?.company_code) return
    const companyCode = appUser.company_code
    const listsQuery = query(collection(db, "Companies", companyCode, "Inventory_Lists"))
    const unsubscribeLists = onSnapshot(listsQuery, (snapshot) => {
      const fetchedLists = snapshot.docs.map(doc => ({ list_id: doc.id, list_name: doc.data().list_name }));
      fetchedLists.sort((a, b) => a.list_name.localeCompare(b.list_name));
      setLists(fetchedLists);
    }, (error) => {
      console.error("Lists load error (offline/auth transition):", error)
    })
    return () => unsubscribeLists()
  }, [appUser?.company_code])

  // Fetch all items count for CEO pie chart (Avoids collectionGroup index error by querying per list)
  useEffect(() => {
    if (!db || !isCEO || lists.length === 0 || !appUser?.company_code) return;
    const companyCode = appUser.company_code
    
    const unsubscribes = lists.map(list => {
      const listItemsQuery = query(collection(db, "Companies", companyCode, "Lists", list.list_id, "Items"));
      return onSnapshot(listItemsQuery, (snapshot) => {
        const items = snapshot.docs.map(doc => ({ item_id: doc.id, list_id: list.list_id, ...doc.data() })) as Item[];
        setListCounts(prev => ({
          ...prev,
          [list.list_id]: snapshot.size
        }));
        setAllItems(prev => {
          const filtered = prev.filter(i => i.list_id !== list.list_id);
          return [...filtered, ...items].sort((a, b) => a.item_name.localeCompare(b.item_name));
        });
      }, (error) => {
        console.error(`Items load error for list ${list.list_id} (offline/auth transition):`, error)
      });
    });
    
    return () => {
      unsubscribes.forEach(unsub => unsub());
    };
  }, [lists, isCEO, appUser?.company_code]);

  const totalItems = Object.values(listCounts).reduce((a, b) => a + b, 0);

  // Fetch low stock items
  useEffect(() => {
    if (!db || !appUser?.company_code) return
    setIndexError(null)

    const lowStockQuery = query(
      collectionGroup(db, "Items"), 
      where("company_code", "==", appUser.company_code),
      where("status", "in", ["부족", "품절"])
    )
    
    const unsubscribeLowStock = onSnapshot(lowStockQuery, (snapshot) => {
      const data = snapshot.docs.map(doc => {
        const listId = doc.ref.parent.parent?.id || ""
        return { item_id: doc.id, list_id: listId, ...doc.data() }
      }) as Item[]
      setLowStockItems(data)
    }, (error: any) => {
      console.error("Low Stock Error:", error)
      if (error.message && error.message.includes("indexes?create")) {
        setIndexError(error.message)
      }
    })

    // Fetch Expiring Items
    const expiringQuery = query(
      collectionGroup(db, "Items"), 
      where("company_code", "==", appUser.company_code),
      where("expiration_date", ">=", "1000-01-01")
    )
    
    const unsubscribeExpiring = onSnapshot(expiringQuery, (snapshot) => {
      const today = new Date()
      const data = snapshot.docs.map(doc => {
        const listId = doc.ref.parent.parent?.id || ""
        return { item_id: doc.id, list_id: listId, ...doc.data() }
      }) as Item[]
      
      const filtered = data.filter(item => {
        if (!item.expiration_date) return false
        const expDate = new Date(item.expiration_date)
        const diffDays = Math.ceil((expDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
        ;(item as any)._diffDays = diffDays // Temp prop for rendering
        return diffDays <= 30
      }).sort((a, b) => ((a as any)._diffDays || 0) - ((b as any)._diffDays || 0))
      
      setExpiringItems(filtered)
    }, (error: any) => {
      console.error("Expiring Error:", error)
      if (error.message && error.message.includes("indexes?create")) {
        setIndexError(error.message)
      }
    })

    return () => {
      unsubscribeLowStock()
      unsubscribeExpiring()
    }
  }, [appUser?.company_code])

  if (appUser?.role === "personal" || !appUser?.company_code) {
    return (
      <main className="w-full min-h-[80vh] flex flex-col items-center justify-center p-4">
        <div className="bg-white dark:bg-neutral-900 rounded-3xl p-10 max-w-lg w-full text-center shadow-xl border border-neutral-200 dark:border-neutral-800 animate-in fade-in zoom-in-95 duration-500">
          <div className="w-20 h-20 bg-blue-50 dark:bg-blue-900/30 rounded-full flex items-center justify-center mx-auto mb-6">
            <ShieldAlert className="w-10 h-10 text-blue-600 dark:text-blue-500" />
          </div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white mb-4">소속된 회사가 없습니다</h1>
          <p className="text-neutral-500 dark:text-neutral-400 mb-8 leading-relaxed">
            현재 개인(무소속) 상태입니다.<br />
            직원으로 참여하시려면 대표님께 <strong>초대 코드</strong>를 받아 다시 가입해주시고,<br />
            새로운 회사 개설(대표 권한)이 필요하신 경우 <strong>고객센터</strong>에 문의해 주세요.
          </p>
          <div className="flex flex-col gap-3">
            <button 
              onClick={() => {
                if (auth) auth.signOut();
                window.location.href = '/login';
              }}
              className="w-full flex justify-center items-center gap-2 py-3 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl transition-colors"
            >
              <LogOut className="w-4 h-4" />
              로그아웃 후 다시 시작하기
            </button>
            <p className="text-xs text-neutral-400 mt-2">
              ※ 문의처: support@cobuild.com
            </p>
          </div>
        </div>
      </main>
    );
  }

  const deferredAllItemsSearch = useDeferredValue(allItemsSearch);

  const filteredAllItems = allItems.filter(item =>
    item.item_name.toLowerCase().includes(deferredAllItemsSearch.toLowerCase()) ||
    (item.sku_code || "").toLowerCase().includes(deferredAllItemsSearch.toLowerCase())
  );

  const sortedAllItems = [...filteredAllItems].sort((a, b) => {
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

  return (
    <main className="w-full max-w-[95%] mx-auto p-4 md:p-8 space-y-8 pb-20">
      {/* Header */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 backdrop-blur-md bg-white/30 dark:bg-black/30 p-6 rounded-2xl border border-white/20 dark:border-white/10 shadow-sm">
        <div>
          <h1 className="text-3xl font-bold tracking-tight bg-gradient-to-br from-neutral-900 to-neutral-500 dark:from-white dark:to-neutral-400 bg-clip-text text-transparent">
            안녕하세요, {appUser?.user_name}님!
          </h1>
          {isCEO && greetingMessage && (
            <p className="text-lg font-medium text-blue-600 dark:text-blue-400 mt-2 animate-in fade-in slide-in-from-bottom-2">
              {greetingMessage}
            </p>
          )}
          <p className="text-neutral-500 dark:text-neutral-400 mt-1">
            {appUser?.company_name}의 통합 재고 대시보드입니다. 왼쪽 메뉴를 통해 이동해주세요.
          </p>
        </div>
        
        <div className="flex flex-col sm:flex-row items-center gap-4 w-full md:w-auto mt-4 md:mt-0">
          <button 
            onClick={() => setIsPrintModalOpen(true)}
            className="flex items-center justify-center gap-2 px-5 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold transition-all shrink-0 shadow-sm w-full md:w-auto"
          >
            <Printer className="w-5 h-5" />
            재고 인쇄
          </button>
          <button 
            onClick={handleDownloadBackup}
            disabled={isDownloading || lists.length === 0}
            className="flex items-center justify-center gap-2 px-5 py-3 bg-neutral-900 hover:bg-neutral-800 dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-neutral-900 rounded-xl font-bold transition-all disabled:opacity-50 shrink-0 shadow-sm w-full md:w-auto"
          >
            <Download className="w-5 h-5" />
            {isDownloading ? "다운로드 중..." : "전체 재고 엑셀 백업"}
          </button>
        </div>
      </header>

      {/* Print Modal */}
      {isPrintModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl p-6 w-full max-w-md shadow-xl border border-neutral-200 dark:border-neutral-800">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-lg font-bold flex items-center gap-2 text-neutral-900 dark:text-white">
                <Printer className="w-5 h-5 text-indigo-600" /> 재고 인쇄
              </h3>
              <button onClick={() => setIsPrintModalOpen(false)} className="text-neutral-400 hover:text-neutral-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">인쇄할 창고 선택</label>
                <select 
                  value={printSelectedList}
                  onChange={(e) => setPrintSelectedList(e.target.value)}
                  className="w-full bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="all">전체 창고 모두 인쇄</option>
                  {lists.map(list => (
                    <option key={list.list_id} value={list.list_id}>{list.list_name}</option>
                  ))}
                </select>
              </div>
              <div className="bg-blue-50 dark:bg-blue-900/20 p-3 rounded-lg text-xs text-blue-800 dark:text-blue-300">
                바코드 이미지와 함께 A4 용지 포맷에 맞춘 깔끔한 표 형태로 인쇄됩니다.
              </div>
            </div>
            
            <div className="mt-6 flex gap-3">
              <button 
                onClick={() => setIsPrintModalOpen(false)}
                className="flex-1 py-3 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-xl font-bold transition-colors"
              >
                취소
              </button>
              <button 
                onClick={handlePrint}
                className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold transition-colors flex items-center justify-center gap-2"
              >
                <Printer className="w-4 h-4" /> 인쇄 시작
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Index Error Widget */}
      {indexError && (
        <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-900 rounded-xl p-4 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          <div className="text-sm text-red-800 dark:text-red-300">
            <p className="font-bold mb-1">데이터베이스 인덱스 생성이 필요합니다!</p>
            <p className="mb-2">Firebase에서 이 복합 쿼리를 실행하려면 색인(Index)을 만들어야 합니다.</p>
            <a 
              href={indexError.match(/https:\/\/console\.firebase\.google\.com[^\s]*/)?.[0]} 
              target="_blank" 
              rel="noreferrer"
              className="inline-block bg-red-600 text-white px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-red-700 transition-colors"
            >
              여기를 클릭하여 Firebase Console에서 인덱스 자동 생성하기
            </a>
          </div>
        </div>
      )}

      {/* Calendar Widget (For CEO: Top) */}
      {isCEO && <DashboardCalendar />}

      {/* CEO Dashboard Pie Chart */}
      {isCEO && (
        <section className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm animate-in fade-in slide-in-from-bottom-4 duration-500">
          <div className="flex items-center gap-3 mb-6">
            <div className="p-2 bg-blue-100 dark:bg-blue-900/50 rounded-full">
              <Package className="w-6 h-6 text-blue-600 dark:text-blue-400" />
            </div>
            <h2 className="text-xl font-bold text-neutral-900 dark:text-white">
              전체 재고 현황
            </h2>
          </div>
          
          {(() => {
            const today = new Date()
            today.setHours(0, 0, 0, 0)

            let normalCount = 0;
            let lowOnlyCount = 0;
            let expOnlyCount = 0;
            let overlapCount = 0;
            let expiredCount = 0;

            allItems.forEach(item => {
              const isExpired = item.expiration_date && new Date(item.expiration_date) < today;
              const isExpiring = item.expiration_date && !isExpired && Math.ceil((new Date(item.expiration_date).getTime() - today.getTime()) / (1000 * 60 * 60 * 24)) <= 30;
              const isLow = item.status === "부족" || item.status === "품절";

              if (isExpired) {
                expiredCount++;
              } else if (isLow && isExpiring) {
                overlapCount++;
              } else if (isLow) {
                lowOnlyCount++;
              } else if (isExpiring) {
                expOnlyCount++;
              } else {
                normalCount++;
              }
            });

            const chartData = [
              { name: '정상 재고', value: normalCount, color: '#3b82f6' },
              { name: '재고 부족 (정상 유통기한)', value: lowOnlyCount, color: '#f97316' },
              { name: '유통기한 임박 (정상 수량)', value: expOnlyCount, color: '#ef4444' },
              { name: '부족 및 임박', value: overlapCount, color: '#9333ea' },
              { name: '유통기한 만료', value: expiredCount, color: '#374151' },
            ];

            // Recharts PieChart 애니메이션 깜빡임 현상을 방지하기 위해 useMemo 처리 없이 하위 컴포넌트에서 isAnimationActive=false 설정할 것이므로 그대로 전달
            return <DashboardPieChart data={chartData} total={allItems.length} />;
          })()}
        </section>
      )}

      {/* CEO Real-time All Items Table */}
      {isCEO && (
        <section className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm animate-in fade-in slide-in-from-bottom-4 duration-500">
          <div className="p-5 border-b border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-blue-100 dark:bg-blue-900/50 rounded-full">
                <Package className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-neutral-900 dark:text-white">전체 자재 실시간 목록</h2>
                <p className="text-xs text-neutral-500">전체 {allItems.length}종 자재</p>
              </div>
            </div>
            <div className="relative w-full sm:max-w-xs">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                placeholder="자재명, 바코드 검색..."
                value={allItemsSearch}
                onChange={e => setAllItemsSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50"
              />
            </div>
          </div>

          {(() => {
            const filteredAllItems = allItems.filter(item => 
              item.item_name.toLowerCase().includes(allItemsSearch.toLowerCase()) || 
              item.sku_code?.toLowerCase().includes(allItemsSearch.toLowerCase())
            )

            const sortedAllItems = [...filteredAllItems].sort((a, b) => {
              // 정렬 로직
              let aVal: any = a[sortColumn] ?? ""
              let bVal: any = b[sortColumn] ?? ""
              if (sortColumn === "status") {
                const today = new Date(); today.setHours(0,0,0,0);
                const getStatus = (item: Item) => {
                  const isExp = item.expiration_date && new Date(item.expiration_date) < today;
                  const isImb = item.expiration_date && !isExp && Math.ceil((new Date(item.expiration_date).getTime() - today.getTime()) / 86400000) <= 30;
                  return isExp ? "만료됨" : (isImb ? "임박" : (item.status || "정상"));
                }
                aVal = getStatus(a);
                bVal = getStatus(b);
              }
              if (sortColumn === "list_name") {
                aVal = lists.find(l => l.list_id === a.list_id)?.list_name || ""
                bVal = lists.find(l => l.list_id === b.list_id)?.list_name || ""
              }
              
              if (typeof aVal === "number" && typeof bVal === "number") {
                return sortDirection === "asc" ? aVal - bVal : bVal - aVal
              }
              return sortDirection === "asc" 
                ? String(aVal).localeCompare(String(bVal)) 
                : String(bVal).localeCompare(String(aVal))
            })

            const totalPages = Math.max(1, Math.ceil(sortedAllItems.length / itemsPerPage))
            const paginatedItems = sortedAllItems.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)

            return (
              <>
                <div className="hidden md:block overflow-x-auto h-[600px] overflow-y-auto">
                  <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="bg-neutral-50 dark:bg-neutral-900/80 sticky top-0 z-10 border-b border-neutral-200 dark:border-neutral-800">
                <tr>
                  <th className="font-semibold py-3 px-4 text-neutral-500 cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200" onClick={() => handleSort("item_name")}>자재명 <SortIcon col="item_name" /></th>
                  <th className="font-semibold py-3 px-4 text-neutral-500 cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200" onClick={() => handleSort("sku_code")}>바코드(SKU) <SortIcon col="sku_code" /></th>
                  <th className="font-semibold py-3 px-4 text-neutral-500 cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200" onClick={() => handleSort("status")}>상태 <SortIcon col="status" /></th>
                  <th className="font-semibold py-3 px-4 text-neutral-500 text-right cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200" onClick={() => handleSort("quantity")}>수량 <SortIcon col="quantity" /></th>
                  <th className="font-semibold py-3 px-4 text-neutral-500 text-right cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200" onClick={() => handleSort("safety_stock")}>안전재고 <SortIcon col="safety_stock" /></th>
                  <th className="font-semibold py-3 px-4 text-neutral-500 cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200" onClick={() => handleSort("list_name")}>창고 <SortIcon col="list_name" /></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {paginatedItems
                  .map(item => {
                    const listName = lists.find(l => l.list_id === item.list_id)?.list_name || "-";
                    const today = new Date(); today.setHours(0,0,0,0);
                    const isExpired = item.expiration_date && new Date(item.expiration_date) < today;
                    const isExpiring = item.expiration_date && !isExpired && Math.ceil((new Date(item.expiration_date).getTime() - today.getTime()) / (1000 * 60 * 60 * 24)) <= 30;
                    const displayStatus = isExpired ? "만료됨" : (isExpiring ? "임박" : (item.status || "정상"));
                    const statusColor =
                      displayStatus === "정상" ? "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400" :
                      displayStatus === "부족" ? "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-400 animate-pulse" :
                      displayStatus === "임박" ? "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400 animate-pulse" :
                      displayStatus === "만료됨" ? "bg-slate-100 text-slate-600 dark:bg-slate-800/40 dark:text-slate-400" :
                      "bg-gray-100 text-gray-700 dark:bg-gray-900/40 dark:text-gray-400";
                    return (
                      <tr key={`${item.list_id}_${item.item_id}`} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors">
                        <td className="py-3 px-4 font-semibold text-neutral-900 dark:text-neutral-100">{item.item_name}</td>
                        <td className="py-3 px-4 text-neutral-500 text-xs font-mono">{item.sku_code || "-"}</td>
                        <td className="py-3 px-4">
                          <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${statusColor}`}>{displayStatus}</span>
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-neutral-900 dark:text-neutral-100">{item.quantity} <span className="text-xs font-normal text-neutral-400">{item.unit}</span></td>
                        <td className="py-3 px-4 text-right text-neutral-500">{item.safety_stock}</td>
                        <td className="py-3 px-4 text-xs text-neutral-500 dark:text-neutral-400 font-medium">{listName}</td>
                      </tr>
                    );
                  })
                }
                {paginatedItems.length === 0 && (
                  <tr><td colSpan={6} className="py-10 text-center text-neutral-400">자재가 없습니다.</td></tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Card View */}
          <div className="block md:hidden p-4 space-y-3 max-h-[500px] overflow-y-auto bg-neutral-50/50 dark:bg-neutral-950/50">
            {paginatedItems.length === 0 ? (
              <div className="py-10 text-center text-neutral-400">자재가 없습니다.</div>
            ) : (
              paginatedItems
                .map(item => {
                  const listName = lists.find(l => l.list_id === item.list_id)?.list_name || "-";
                  const today = new Date(); today.setHours(0,0,0,0);
                  const isExpired = item.expiration_date && new Date(item.expiration_date) < today;
                  const isExpiring = item.expiration_date && !isExpired && Math.ceil((new Date(item.expiration_date).getTime() - today.getTime()) / (1000 * 60 * 60 * 24)) <= 30;
                  const displayStatus = isExpired ? "만료됨" : (isExpiring ? "임박" : (item.status || "정상"));
                  const statusColor =
                    displayStatus === "정상" ? "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400" :
                    displayStatus === "부족" ? "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-400 animate-pulse" :
                    displayStatus === "임박" ? "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400 animate-pulse" :
                    displayStatus === "만료됨" ? "bg-slate-100 text-slate-600 dark:bg-slate-800/40 dark:text-slate-400" :
                    "bg-gray-100 text-gray-700 dark:bg-gray-900/40 dark:text-gray-400";
                  
                  return (
                    <div key={`mobile-${item.list_id}_${item.item_id}`} className="bg-white dark:bg-neutral-900 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 shadow-sm flex flex-col gap-3">
                      <div className="flex justify-between items-start gap-2">
                        <div className="flex-1 min-w-0">
                          <h3 className="font-bold text-neutral-900 dark:text-white text-base truncate">{item.item_name}</h3>
                          <div className="text-xs text-neutral-500 font-mono mt-0.5 truncate">{item.sku_code || "바코드 없음"}</div>
                        </div>
                        <span className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] font-bold ${statusColor}`}>
                          {displayStatus}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-sm bg-neutral-50 dark:bg-neutral-950/50 p-2.5 rounded-lg border border-neutral-100 dark:border-neutral-800">
                        <div className="flex flex-col">
                          <span className="text-[10px] font-bold text-neutral-400 mb-0.5">안전재고</span>
                          <span className="font-medium text-neutral-700 dark:text-neutral-300">{item.safety_stock} {item.unit}</span>
                        </div>
                        <div className="flex flex-col">
                          <span className="text-[10px] font-bold text-neutral-400 mb-0.5">창고</span>
                          <span className="font-medium text-neutral-700 dark:text-neutral-300 truncate">{listName}</span>
                        </div>
                      </div>

                      <div className="flex items-baseline justify-end gap-1 mt-1">
                        <span className="text-2xl font-black text-neutral-900 dark:text-white">{item.quantity}</span>
                        <span className="text-sm font-bold text-neutral-500">{item.unit}</span>
                      </div>
                    </div>
                  );
                })
            )}
          </div>

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="border-t border-neutral-200 dark:border-neutral-800 p-4 flex items-center justify-between bg-neutral-50 dark:bg-neutral-900 rounded-b-2xl">
              <span className="text-sm text-neutral-500 dark:text-neutral-400">
                총 {sortedAllItems.length}개 중 {(currentPage - 1) * itemsPerPage + 1}-{Math.min(currentPage * itemsPerPage, sortedAllItems.length)}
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
        </>
      )
    })()}
        </section>
      )}

      {/* Alert Widgets Container (For Staff) */}
      {!isCEO && (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Low Stock Alert Widget */}
        {lowStockItems.length > 0 ? (
          <section className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="bg-orange-50 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-900/50 rounded-2xl p-6 shadow-sm relative overflow-hidden h-full">
              <div className="absolute top-0 left-0 w-1 h-full bg-orange-500"></div>
              <div className="flex items-center gap-3 mb-4">
                <div className="p-2 bg-orange-100 dark:bg-orange-900/50 rounded-full">
                  <AlertTriangle className="w-6 h-6 text-orange-600 dark:text-orange-400" />
                </div>
                <h2 className="text-xl font-bold text-orange-800 dark:text-orange-300">
                  재고 부족 알림
                </h2>
                <span className="ml-auto px-3 py-1 bg-orange-600 text-white text-sm font-bold rounded-full shadow-sm">
                  총 {lowStockItems.length}개
                </span>
              </div>
              
              <div className="flex flex-col gap-3 max-h-[380px] overflow-y-auto pr-2 custom-scrollbar">
                {lowStockItems.map((item) => {
                  const locationName = lists.find(l => l.list_id === item.list_id)?.list_name || "알 수 없는 창고"
                  const maxStock = item.max_stock || Math.max(item.safety_stock * 2, item.quantity + 10) // fallback if max_stock is not set
                  const percent = Math.min(100, Math.max(0, (item.quantity / maxStock) * 100))
                  
                  return (
                    <div key={item.item_id} className="bg-white/60 dark:bg-black/40 backdrop-blur-sm p-4 rounded-xl border border-orange-100 dark:border-orange-900/30 flex justify-between items-center shrink-0">
                      <div className="min-w-0 flex-1">
                        <h3 className="font-bold text-neutral-800 dark:text-neutral-200 truncate text-lg">{item.item_name}</h3>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5 flex items-center gap-2 truncate">
                          <span className="bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-400 px-2 py-0.5 rounded font-medium">
                            {locationName}
                          </span>
                          <span className="font-medium">안전재고: {item.safety_stock}</span>
                        </p>
                        <div className="mt-2 flex items-baseline gap-2">
                          <span className="text-lg font-black text-orange-600 dark:text-orange-400">
                            {Math.max(0, item.safety_stock - item.quantity)}<span className="text-sm font-bold ml-0.5">{item.unit} 부족</span>
                          </span>
                          <span className="text-xs font-medium text-neutral-400 dark:text-neutral-500">(현재 {item.quantity}{item.unit})</span>
                        </div>
                      </div>
                      
                      {/* Circular Progress Bar */}
                      <div className="shrink-0 relative w-16 h-16 ml-4 flex items-center justify-center">
                        <svg className="w-16 h-16 transform -rotate-90">
                          <circle
                            className="text-neutral-200 dark:text-neutral-800"
                            strokeWidth="5"
                            stroke="currentColor"
                            fill="transparent"
                            r="28"
                            cx="32"
                            cy="32"
                          />
                          <circle
                            className="text-orange-500 dark:text-orange-400 transition-all duration-1000 ease-out"
                            strokeWidth="5"
                            strokeDasharray={2 * Math.PI * 28}
                            strokeDashoffset={2 * Math.PI * 28 - (percent / 100) * (2 * Math.PI * 28)}
                            strokeLinecap="round"
                            stroke="currentColor"
                            fill="transparent"
                            r="28"
                            cx="32"
                            cy="32"
                          />
                        </svg>
                        <div className="absolute inset-0 flex flex-col items-center justify-center">
                          <span className="text-xs font-black text-orange-600 dark:text-orange-400 leading-none">{Math.round(percent)}%</span>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </section>
        ) : (
          <section className="flex flex-col items-center justify-center p-8 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl h-full">
            <Package className="w-12 h-12 text-neutral-300 dark:text-neutral-600 mb-3" />
            <h3 className="text-lg font-medium text-neutral-600 dark:text-neutral-400">부족한 자재 없음</h3>
          </section>
        )}

        {/* Expiring Alert Widget */}
        {expiringItems.length > 0 ? (
          <section className="animate-in fade-in slide-in-from-bottom-4 duration-500 delay-100">
            <div className="bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-2xl p-6 shadow-sm relative overflow-hidden h-full">
              <div className="absolute top-0 left-0 w-1 h-full bg-red-500"></div>
              <div className="flex items-center gap-3 mb-4">
                <div className="p-2 bg-red-100 dark:bg-red-900/50 rounded-full">
                  <AlertTriangle className="w-6 h-6 text-red-600 dark:text-red-400" />
                </div>
                <h2 className="text-xl font-bold text-red-800 dark:text-red-300">
                  유통기한 임박/만료
                </h2>
                <span className="ml-auto px-3 py-1 bg-red-600 text-white text-sm font-bold rounded-full shadow-sm">
                  총 {expiringItems.length}개
                </span>
              </div>
              <div className="flex flex-col gap-3 max-h-[380px] overflow-y-auto pr-2 custom-scrollbar">
                {expiringItems.map((item) => {
                  const locationName = lists.find(l => l.list_id === item.list_id)?.list_name || "알 수 없는 창고"
                  const diffDays = (item as any)._diffDays
                  const isExpired = diffDays < 0
                  
                  // 최대 30일을 기준으로 퍼센트 계산 (30일=0%, 0일=100%, 만료=100%)
                  const riskPercent = isExpired ? 100 : Math.max(0, Math.min(100, ((30 - diffDays) / 30) * 100))
                  
                  return (
                    <div key={item.item_id} className="bg-white/60 dark:bg-black/40 backdrop-blur-sm p-4 rounded-xl border border-red-100 dark:border-red-900/30 flex justify-between items-center shrink-0">
                      <div className="min-w-0 flex-1">
                        <h3 className="font-bold text-neutral-800 dark:text-neutral-200 truncate text-lg">{item.item_name}</h3>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5 flex items-center gap-2 truncate">
                          <span className="bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400 px-2 py-0.5 rounded font-medium">
                            {locationName}
                          </span>
                          <span className="font-medium">재고: {item.quantity}{item.unit}</span>
                        </p>
                        <div className="mt-2 flex items-baseline gap-2">
                          <span className={`text-lg font-black ${isExpired ? 'text-red-600 dark:text-red-400' : 'text-yellow-600 dark:text-yellow-400'}`}>
                            {isExpired ? '만료됨' : `D-${diffDays}`}
                          </span>
                          <span className="text-xs font-medium text-neutral-400 dark:text-neutral-500">({item.expiration_date})</span>
                        </div>
                      </div>
                      
                      {/* Circular Progress Bar for Expiration Risk */}
                      <div className="shrink-0 relative w-16 h-16 ml-4 flex items-center justify-center">
                        <svg className="w-16 h-16 transform -rotate-90">
                          <circle
                            className="text-neutral-200 dark:text-neutral-800"
                            strokeWidth="5"
                            stroke="currentColor"
                            fill="transparent"
                            r="28"
                            cx="32"
                            cy="32"
                          />
                          <circle
                            className={`${isExpired ? 'text-red-500 dark:text-red-400' : 'text-yellow-500 dark:text-yellow-400'} transition-all duration-1000 ease-out`}
                            strokeWidth="5"
                            strokeDasharray={2 * Math.PI * 28}
                            strokeDashoffset={2 * Math.PI * 28 - (riskPercent / 100) * (2 * Math.PI * 28)}
                            strokeLinecap="round"
                            stroke="currentColor"
                            fill="transparent"
                            r="28"
                            cx="32"
                            cy="32"
                          />
                        </svg>
                        <div className="absolute inset-0 flex flex-col items-center justify-center">
                          <span className={`text-xs font-black leading-none ${isExpired ? 'text-red-600 dark:text-red-400' : 'text-yellow-600 dark:text-yellow-400'}`}>
                            {Math.round(riskPercent)}%
                          </span>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </section>
        ) : (
          <section className="flex flex-col items-center justify-center p-8 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl h-full">
            <ShieldAlert className="w-12 h-12 text-neutral-300 dark:text-neutral-600 mb-3" />
            <h3 className="text-lg font-medium text-neutral-600 dark:text-neutral-400">유통기한 위험 없음</h3>
          </section>
        )}
      </div>
      )}


      {/* Calendar Widget (For Non-CEO: Bottom) */}
      {!isCEO && (
        <div className="mt-8">
          <DashboardCalendar />
        </div>
      )}

    </main>
  )
}
