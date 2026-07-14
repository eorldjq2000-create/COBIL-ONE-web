"use client"

import { useEffect, useState, useRef, useMemo } from "react"
import { useMydbDashboard } from "@/hooks/useMydbDashboard"
import Mascot3D, { MascotMood } from "@/components/dashboard/Mascot3D"
import LowStockAlerts from "@/components/dashboard/LowStockAlerts"
import ExpiringItemsAlerts from "@/components/dashboard/ExpiringItemsAlerts"
import DashboardCalendar from "@/components/DashboardCalendar"
import DashboardPieChart from "@/components/DashboardPieChart"
import { 
  Package, ShieldAlert, Download, Search, Printer, X, LogOut, 
  ArrowUp, ArrowDown, Sparkles, Calendar as CalendarIcon, LayoutDashboard, 
  Lock, Sun, CloudRain, CloudSnow, Cloud, Navigation, Paperclip
} from "lucide-react"
import { printItems } from "@/lib/printUtils"
import { toast } from "sonner"
import { auth } from "@/lib/firebase"
import { useAuth } from "@/contexts/AuthContext"
import { useRouter } from "next/navigation"

export default function Dashboard() {
  const router = useRouter()
  const { appUser } = useAuth()
  
  const {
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
    setMascotBubble,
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
  } = useMydbDashboard()

  const [mascotDrag, setMascotDrag] = useState({ x: 0, y: 0 })
  const [isDraggingMascot, setIsDraggingMascot] = useState(false)
  const [mascotMood, setMascotMood] = useState<MascotMood>('idle')
  const [lockedModule, setLockedModule] = useState<{ id: string; name: string } | null>(null)
   const [greetingMessage, setGreetingMessage] = useState("")
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  const dragStartRef = useRef({ x: 0, y: 0 })
  const dragContainerRef = useRef<HTMLDivElement>(null)
  const animFrameIdRef = useRef<number | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // 1. CEO Greeting Message
  useEffect(() => {
    if (isCEO) {
      const hour = new Date().getHours()
      let messages = []
      if (hour >= 5 && hour < 16) {
        messages = [
          "대표님, 오늘 하루도 화이팅입니다~!! 🌟",
          "좋은 아침입니다! 오늘 하루도 순조롭게 풀리길 바랍니다. 🚀",
          "활기찬 하루의 시작, 오늘도 멋진 성과 기대하겠습니다! 💪",
          "새로운 아침입니다. 오늘도 긍정적인 에너지로 가득 채워보세요! ✨",
          "대표님의 리더십으로 오늘도 성공적인 하루가 될 것입니다! 👏"
        ]
      } else {
        messages = [
          "오늘도 고생하셨습니다~!!! 푹 쉬시고 내일 뵙겠습니다. 🌙",
          "수고 많으셨습니다. 편안한 저녁 시간 보내세요. 🍷",
          "오늘 하루도 수많은 결정 내리시느라 고생하셨습니다! 👍",
          "대표님의 노고에 감사드립니다. 평안한 밤 되세요. 🌌",
          "바쁜 하루 마무리 잘 하시고, 재충전의 시간 가지시길 바랍니다. 💤"
        ]
      }
      setGreetingMessage(messages[Math.floor(Math.random() * messages.length)])
    }
  }, [isCEO])

  // Cache weather particle attributes to prevent stuttering/rerendering due to Math.random() on state changes
  const rainParticles = useMemo(() => {
    return Array.from({ length: 30 }).map((_, i) => ({
      left: Math.random() * 100,
      top: -50 + Math.random() * 20,
      delay: Math.random() * 1.5,
      duration: 0.6 + Math.random() * 0.4
    }))
  }, [])

  const snowParticles = useMemo(() => {
    return Array.from({ length: 30 }).map((_, i) => ({
      left: Math.random() * 100,
      top: -30 + Math.random() * 20,
      delay: Math.random() * 3,
      duration: 2.5 + Math.random() * 1.5,
      scale: 0.5 + Math.random() * 0.7
    }))
  }, [])

  const mistLayers = useMemo(() => {
    return Array.from({ length: 4 }).map((_, i) => ({
      left: Math.random() * 80,
      top: Math.random() * 80,
      width: 180 + Math.random() * 220,
      height: 120 + Math.random() * 120,
      delay: i * 2.5
    }))
  }, [])

  const sunSparkles = useMemo(() => {
    return Array.from({ length: 25 }).map((_, i) => ({
      left: Math.random() * 100,
      top: 20 + Math.random() * 65,
      delay: Math.random() * 4.5,
      duration: 3.5 + Math.random() * 2.0,
      scale: 0.4 + Math.random() * 0.8
    }))
  }, [])

  // 2. Shortcuts list & fuzzy matching (Local fallback)
  const allShortcuts = useMemo(() => {
    const defaultShortcuts = [
      { name: "대시보드 홈 / AI 검색", path: "/dashboard?tab=ai", desc: "메인 대시보드 홈 및 AI 검색", moduleId: "core", keywords: ["홈", "메인", "home", "main"] },
      { name: "일정 / 캘린더", path: "/dashboard?tab=calendar", desc: "회사 일정 및 캘린더", moduleId: "core", keywords: ["달력", "스케줄", "스케쥴", "일정", "약속", "calendar", "schedule"] },
      { name: "재고 대시보드", path: "/dashboard?tab=inventory", desc: "자재 총괄 현황 및 요약 대시보드", moduleId: "core", keywords: ["재고", "수량", "자재현황", "현황판", "대시보드", "요약"] },
      { name: "스마트 회계 & 자금", path: "/finance", desc: "전표 분개 및 총계정원장", moduleId: "finance", keywords: ["돈", "장부", "회계", "자금", "지출", "매출", "재무", "금융", "전표", "원장"] },
      { name: "일반전표 관리", path: "/finance/journal-entries", desc: "회계 전표 입력 및 전표 내역 조회", moduleId: "finance", keywords: ["전표", "분개", "장부", "회계", "전표입력"] },
      { name: "총계정원장", path: "/finance/general-ledger", desc: "계정과목별 장부 확인 및 조회", moduleId: "finance", keywords: ["원장", "장부", "계정", "회계"] },
      { name: "금융/세무 통합관리", path: "/finance/tax-finance", desc: "세금계산서, 신용카드, 계좌 내역 연동", moduleId: "finance", keywords: ["세금", "카드", "계좌", "은행", "통장", "통합", "세무"] },
      { name: "영업 & 구매 사이클", path: "/sales", desc: "주문 및 수금/미수금 관리", moduleId: "sales", keywords: ["영업", "구매", "발주", "수주", "주문", "납품", "판매"] },
      { name: "수금 관리", path: "/sales?tab=collections", desc: "거래처별 매출 수금 등록 및 미수금 현황", moduleId: "sales", keywords: ["수금", "미수금", "수금액", "수금등록", "돈", "매출수금"] },
      { name: "수주/발주 등록", path: "/sales?tab=sales", desc: "신규 수주 및 발주 건 등록/신청", moduleId: "sales", keywords: ["수주", "발주", "등록", "주문등록", "발주등록"] },
      { name: "주문서 현황", path: "/sales?tab=orders", desc: "영업 주문서 조회 및 진행 상태 확인", moduleId: "sales", keywords: ["주문서", "현황", "주문현황", "오더", "조회"] },
      { name: "발주 결재함", path: "/sales?tab=order-approvals", desc: "직원이 신청한 구매 발주서 승인/반려", moduleId: "sales", keywords: ["결재", "승인", "반려", "발주결재", "결재함"] },
      { name: "확정 발주 관리", path: "/sales?tab=approved-orders", desc: "결재가 승인 완료된 확정 발주 목록 관리", moduleId: "sales", keywords: ["확정", "발주", "관리", "확정발주"] },
      { name: "생산 & 다단계 BOM", path: "/production", desc: "자재 명세서 및 공정 제어", moduleId: "production", keywords: ["생산", "공정", "BOM", "자재명세서", "제조"] },
      { name: "BOM 목록", path: "/production?tab=bom", desc: "다단계 자재 명세서(Bill of Materials) 설정", moduleId: "production", keywords: ["BOM", "봄", "명세서", "자재명세서", "목록"] },
      { name: "생산지시 현황", path: "/production?tab=orders", desc: "공정 지시 등록 및 실시간 진행률 관리", moduleId: "production", keywords: ["지시", "생산지시", "현황", "공정지시"] },
      { name: "인사 & 급여 관리", path: "/hr", desc: "직원 급여 및 인사 정보 관리", moduleId: "hr", keywords: ["인사", "급여", "월급", "직원", "사람", "인적"] },
      { name: "근태 기록", path: "/hr?tab=attendance", desc: "직원별 출퇴근 및 근무 시간 현황", moduleId: "hr", keywords: ["출퇴근", "근태", "출근", "퇴근", "지각", "근무"] },
      { name: "급여 명세", path: "/hr?tab=payroll", desc: "매월 직원 급여 대장 작성 및 명세서 전송", moduleId: "hr", keywords: ["급여", "명세서", "월급", "명세"] },
      { name: "휴가 관리", path: "/hr?tab=leave", desc: "연차/휴가 신청 및 부서별 연차 관리", moduleId: "hr", keywords: ["휴가", "연차", "월차", "반차", "조퇴", "신청"] },
      { name: "직원 관리", path: "/hr?tab=staff", desc: "조직 내 임직원 인사카드 및 권한 설정", moduleId: "hr", keywords: ["직원", "인사", "인사카드", "사원", "멤버"] },
      { name: "다목적 전자결재", path: "/approval", desc: "기안 상신 및 지점별 결재 처리", moduleId: "approval", keywords: ["결재", "결제", "전자결재", "기안", "상신", "사인", "도장"] },
      { name: "내 결재 문서", path: "/approval?tab=mine", desc: "내가 기안한 상신 문서 진행도 조회", moduleId: "approval", keywords: ["내결재", "기안문서", "상신문서", "진행"] },
      { name: "결재 대기함", path: "/approval?tab=pending", desc: "내가 승인해야 할 수신 문서 결재 처리", moduleId: "approval", keywords: ["대기함", "승인대기", "수신", "결재대기"] },
      { name: "창고 재고이동", path: "/branch-transfer", desc: "창고 간 원부자재/상품 이동 이동표 작성", moduleId: "core", keywords: ["이동", "재고이동", "이동표", "창고이동", "자재이동"] },
      { name: "입출고 내역", path: "/transactions", desc: "회사 내 전체 창고의 수불 내역 리스트 조회", moduleId: "core", keywords: ["입출고", "수불", "내역", "히스토리", "자재내역", "기록"] },
      { name: "거래처 관리", path: "/clients", desc: "영업/구매 거래처 마스터 정보", moduleId: "core", keywords: ["거래처", "회사", "파트너", "고객", "처"] },
      { name: "구독 및 결제 관리", path: "/settings/billing", desc: "서비스 플랜 변경 및 결제 정보", moduleId: "core", keywords: ["구독", "결제", "요금", "플랜", "돈", "billing"] },
      { name: "게시판 / 공지사항", path: "/board/notice", desc: "회사 소통 게시판 및 공지사항", moduleId: "core", keywords: ["게시판", "공지", "공지사항", "글", "소통"] },
      { name: "시스템 도움말", path: "/manual", desc: "코빌 사용 설명서 및 PWA 가이드", moduleId: "core", keywords: ["도움말", "매뉴얼", "설명서", "가이드", "사용법", "manual"] },
      { name: "고객센터", path: "/support", desc: "1:1 문의 게시판 및 고객 문의 접수", moduleId: "core", keywords: ["문의", "접수", "고객", "센터", "질문", "support"] },
      { name: "시스템 공지", path: "/system-notices", desc: "전체 시스템 공지사항 조회", moduleId: "core", keywords: ["공지", "시스템공지", "공지사항", "공고"] },
      { name: "환경 설정", path: "/settings", desc: "회사 정보 및 사용자 권한 설정", moduleId: "core", keywords: ["설정", "환경", "옵션", "권한", "회사정보", "settings"] }
    ]

    const listShortcuts = lists.map(l => ({
      name: `[창고] ${l.list_name}`,
      path: `/lists/${l.list_id}`,
      desc: "실시간 자재 내역 및 재고 등록",
      moduleId: "core",
      keywords: ["창고", "자재", "재고", l.list_name]
    }))

    return [...defaultShortcuts, ...listShortcuts]
  }, [lists])

  const matchedShortcuts = useMemo(() => {
    if (!searchQuery.trim()) {
      return allShortcuts.slice(0, 3)
    }
    const queryLower = searchQuery.toLowerCase().trim()
    const matches = allShortcuts.filter(s => {
      const nameMatch = s.name.toLowerCase().includes(queryLower)
      const descMatch = s.desc.toLowerCase().includes(queryLower)
      const keywordMatch = s.keywords?.some(k => k.toLowerCase().includes(queryLower)) || false
      
      return nameMatch || descMatch || keywordMatch
    })

    if (matches.length >= 3) return matches

    let result = [...matches]
    if (matches.length > 0) {
      const activeModuleIds = Array.from(new Set(matches.map(m => m.moduleId)))
      const relatedShortcuts = allShortcuts.filter(s => 
        !result.some(r => r.name === s.name) && 
        activeModuleIds.includes(s.moduleId)
      )
      const relatedPadding = relatedShortcuts.slice(0, 3 - result.length)
      result = [...result, ...relatedPadding]
    }

    if (result.length < 3) {
      const priorityFallbacks = ["대시보드 홈 / AI 검색", "일정 / 캘린더", "재고 대시보드"]
      const fallbacks = allShortcuts.filter(s => !result.some(r => r.name === s.name))
      
      fallbacks.sort((a, b) => {
        const aIdx = priorityFallbacks.indexOf(a.name)
        const bIdx = priorityFallbacks.indexOf(b.name)
        if (aIdx !== -1 && bIdx !== -1) return aIdx - bIdx
        if (aIdx !== -1) return -1
        if (bIdx !== -1) return 1
        return 0
      })

      const finalPadding = fallbacks.slice(0, 3 - result.length)
      result = [...result, ...finalPadding]
    }

    return result
  }, [searchQuery, allShortcuts])

  // 3. Track search query to trigger mascot walk & repositioning
  useEffect(() => {
    if (searchQuery.trim() !== "") {
      setIsSearching(true)
      setMascotMood('walk')
      setMascotBubble("대표님, 검색 결과를 요기 찾아보러 가요! 🐾")
      
      const t = setTimeout(() => {
        if (matchedShortcuts.length > 0) {
          setMascotMood('wave')
          setMascotBubble("요기 있어요! 🐶💛")
        } else {
          setMascotMood('idle')
          setMascotBubble("그건 아직 준비중이에요... 😢")
        }
      }, 1300)
      return () => clearTimeout(t)
    } else {
      setIsSearching(false)
    }
  }, [searchQuery, matchedShortcuts, setMascotBubble, setIsSearching])

  // 4. Mascot Idle Mood Cycler
  useEffect(() => {
    if (isDraggingMascot || isSearching) return
    const MOODS: { mood: MascotMood; bubble: string; duration: number }[] = [
      { mood: 'idle',  bubble: '안녕하세요! 오늘도 파이팅! 🤖',         duration: 3500 },
      { mood: 'dance', bubble: '신나는 하루예요~ 같이 춰요! 💃',          duration: 2800 },
      { mood: 'jump',  bubble: '야호! 창고 데이터 연동 완료! 🎉',         duration: 2200 },
      { mood: 'wave',  bubble: '반갑습니다 대표님! 뭐든지 찾아드려요~ 👋', duration: 3000 },
      { mood: 'spin',  bubble: '빙글빙글~ 어디 가고 싶으세요? 🌀',        duration: 2000 },
    ]

    let idx = 0
    const cycle = () => {
      idx = (idx + Math.floor(Math.random() * MOODS.length - 1) + 1) % MOODS.length
      const next = MOODS[idx]
      setMascotMood(next.mood)
      setMascotBubble(next.bubble)
      return next.duration
    }
    let t: ReturnType<typeof setTimeout>
    const run = () => { const d = cycle(); t = setTimeout(run, d + 400) }
    t = setTimeout(run, 2000)
    return () => clearTimeout(t)
  }, [isDraggingMascot, isSearching, setMascotBubble])

  // 5. Draggable Mascot pointer handlers
  const handlePointerDown = (e: React.PointerEvent) => {
    e.preventDefault()
    setIsDraggingMascot(true)
    dragStartRef.current = { x: e.clientX - mascotDrag.x, y: e.clientY - mascotDrag.y }
    setMascotBubble("앗, 늘어나기 직전이에요! 😮")
    if (animFrameIdRef.current) {
      cancelAnimationFrame(animFrameIdRef.current)
    }
    const container = dragContainerRef.current
    if (container) {
      container.setPointerCapture(e.pointerId)
    }
  }

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDraggingMascot) return
    const dx = e.clientX - dragStartRef.current.x
    const dy = e.clientY - dragStartRef.current.y
    setMascotDrag({ x: dx, y: dy })

    const dist = Math.hypot(dx, dy)
    if (dist > 120) {
      setMascotBubble("으아아~ 늘어나요!! 🤪")
    } else {
      setMascotBubble("당겨지네요! 끈적해요! 💥")
    }
  }

  const handlePointerUp = (e: React.PointerEvent) => {
    if (!isDraggingMascot) return
    setIsDraggingMascot(false)
    const container = dragContainerRef.current
    if (container) {
      container.releasePointerCapture(e.pointerId)
    }

    setMascotBubble("통~ 🏐")
    let x = mascotDrag.x
    let y = mascotDrag.y
    let vx = 0
    let vy = 0
    const spring = 0.12
    const friction = 0.82

    const tick = () => {
      vx += -x * spring
      vy += -y * spring
      vx *= friction
      vy *= friction
      x += vx
      y += vy
      
      setMascotDrag({ x, y })

      if (Math.hypot(x, y) > 0.3 || Math.hypot(vx, vy) > 0.3) {
        animFrameIdRef.current = requestAnimationFrame(tick)
      } else {
        setMascotDrag({ x: 0, y: 0 })
        setMascotBubble("후유... 안전하게 돌아왔어요! 😵")
      }
    }
    animFrameIdRef.current = requestAnimationFrame(tick)
  }

  const handleShortcutClick = (shortcut: typeof allShortcuts[0]) => {
    if (shortcut.path.startsWith("/dashboard?tab=")) {
      const tabName = shortcut.path.split("tab=")[1]
      if (tabName === "calendar" || tabName === "inventory" || tabName === "ai") {
        setDashboardTab(tabName as any)
        setSearchQuery("")
        if (typeof window !== 'undefined') {
          window.history.pushState(null, '', shortcut.path)
        }
        return
      }
    }

    if (shortcut.moduleId === "core") {
      router.push(shortcut.path)
    } else {
      const activeModules = appUser?.activeModules || {}
      const isActive = activeModules[shortcut.moduleId]?.status === "ACTIVE"
      if (isActive) {
        router.push(shortcut.path)
      } else {
        setLockedModule({ id: shortcut.moduleId, name: shortcut.name })
      }
    }
  }

  const handlePrint = () => {
    let itemsToPrint = allItems
    let title = "전체 창고 재고 내역"
    
    if (printSelectedList !== "all") {
      itemsToPrint = allItems.filter(item => item.list_id === printSelectedList)
      const listName = lists.find(l => l.list_id === printSelectedList)?.list_name || "알 수 없는 창고"
      title = `[${listName}] 창고 재고 내역`
    }

    if (itemsToPrint.length === 0) {
      toast.error("인쇄할 재고 데이터가 없습니다.")
      return
    }
    
    toast.info("인쇄 준비 중입니다...")
    printItems(title, itemsToPrint, true)
    setIsPrintModalOpen(false)
  }

  const SortIcon = ({ col }: { col: typeof sortColumn }) => {
    if (sortColumn !== col) return <span className="ml-1 text-neutral-300 dark:text-neutral-600"><ArrowUp className="w-3 h-3 inline-block" /></span>
    return sortDirection === "asc"
      ? <ArrowUp className="w-3.5 h-3.5 inline-block ml-1 text-blue-500" />
      : <ArrowDown className="w-3.5 h-3.5 inline-block ml-1 text-blue-500" />
  }

  if (appUser?.role === "personal" || !appUser?.company_code) {
    return (
      <main className="w-full min-h-[80vh] flex flex-col items-center justify-center p-4">
        <div className="bg-white dark:bg-neutral-900 rounded-3xl p-10 max-w-lg w-full text-center shadow-xl border border-neutral-200 dark:border-neutral-800">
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
                if (auth) auth.signOut()
                window.location.href = '/login'
              }}
              className="w-full flex justify-center items-center gap-2 py-3 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl transition-colors"
            >
              <LogOut className="w-4 h-4" />
              로그아웃 후 다시 시작하기
            </button>
            <p className="text-xs text-neutral-400 mt-2">※ 문의처: support@cobuild.com</p>
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className={`p-4 md:p-6 w-full max-w-none min-h-[calc(100vh-32px)] flex flex-col space-y-6 select-none transition-all duration-[650ms] ease-out ${
      mounted ? "opacity-100 translate-y-0" : "opacity-0 translate-y-3"
    }`}>
      <style dangerouslySetInnerHTML={{__html: `
        @keyframes rainFall { 0% { transform: translateY(-100px); } 100% { transform: translateY(600px); } }
        @keyframes snowFall { 0% { transform: translateY(-20px) rotate(0deg); } 100% { transform: translateY(600px) rotate(360deg); } }
        @keyframes mistDrift { 0% { transform: translateX(-150px) translateY(50px); } 50% { transform: translateX(350px) translateY(20px); } 100% { transform: translateX(-150px) translateY(50px); } }
        @keyframes sparkleFloat { 0% { transform: translateY(80px) scale(0.6); opacity: 0; } 25% { opacity: 0.75; } 75% { opacity: 0.75; } 100% { transform: translateY(-80px) scale(1.1); opacity: 0; } }
        @keyframes textFadeIn { 0% { opacity: 0.4; transform: translateY(2px); } 100% { opacity: 1; transform: translateY(0); } }
        
        .weather-text-fade { animation: textFadeIn 0.6s cubic-bezier(0.16, 1, 0.3, 1) forwards; display: inline-flex; align-items: center; gap: 4px; }
        
        /* Light Mode Default Weather Particles */
        .rain-line { position: absolute; width: 1.5px; height: 35px; background: linear-gradient(transparent, rgba(37, 99, 235, 0.28)); animation: rainFall 0.8s linear infinite; mix-blend-mode: multiply; pointer-events: none; }
        .snow-dot { position: absolute; width: 6px; height: 6px; background: rgba(56, 189, 248, 0.45); border-radius: 50%; animation: snowFall 3s linear infinite; mix-blend-mode: multiply; pointer-events: none; }
        .mist-cloud-layer { position: absolute; background: radial-gradient(circle, rgba(148, 163, 184, 0.16) 0%, transparent 70%); filter: blur(15px); border-radius: 50%; animation: mistDrift 15s ease-in-out infinite; pointer-events: none; }
        .sun-sparkle { position: absolute; width: 8px; height: 8px; background: radial-gradient(circle, rgba(245, 158, 11, 0.75) 0%, rgba(217, 119, 6, 0.4) 50%, rgba(217, 119, 6, 0) 100%); border-radius: 50%; animation: sparkleFloat 4.5s ease-in-out infinite; mix-blend-mode: multiply; pointer-events: none; filter: drop-shadow(0 0 3.5px rgba(245, 158, 11, 0.35)); }
        
        /* Dark Mode Override Weather Particles */
        .dark .rain-line { background: linear-gradient(transparent, rgba(96, 165, 250, 0.22)); mix-blend-mode: overlay; }
        .dark .snow-dot { background: rgba(255, 255, 255, 0.45); mix-blend-mode: overlay; }
        .dark .mist-cloud-layer { background: radial-gradient(circle, rgba(220, 225, 235, 0.12) 0%, transparent 70%); }
        .dark .sun-sparkle { background: radial-gradient(circle, rgba(253, 224, 71, 0.85) 0%, rgba(251, 191, 36, 0.45) 50%, rgba(251, 191, 36, 0) 100%); mix-blend-mode: screen; filter: drop-shadow(0 0 3.5px rgba(251, 191, 36, 0.55)); }
      `}} />

      {/* Header controls and Tab Switcher */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white dark:bg-neutral-900 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
        <div className="flex items-center gap-2">
          <Sparkles className="w-6 h-6 text-blue-500 animate-pulse" />
          <h1 className="text-xl font-bold text-neutral-900 dark:text-white">
            {appUser?.company_name || "COBIL"} 대시보드
          </h1>
          {weather && (
            <span className="ml-2 px-3 py-1 bg-blue-50/70 dark:bg-neutral-800 text-blue-600 dark:text-blue-400 font-bold rounded-full text-xs flex items-center gap-1 shadow-sm border border-blue-100/50 dark:border-neutral-700">
              <Navigation className="w-3 h-3 text-blue-500 rotate-45 shrink-0" />
              <span key={`${weather.location}_${weather.temp}_${weather.status}`} className="weather-text-fade">
                현지 {weather.temp}°C ({weather.status})
              </span>
            </span>
          )}
        </div>
        
        {/* Modern Tabs */}
        <div className="flex gap-1.5 bg-neutral-100 dark:bg-neutral-950 p-1.5 rounded-xl border border-neutral-200 dark:border-neutral-800">
          {[
            { id: 'ai', label: '🔍 AI 검색 홈', icon: Sparkles },
            { id: 'calendar', label: '📅 일정/캘린더', icon: CalendarIcon },
            { id: 'inventory', label: '📦 재고 대시보드', icon: LayoutDashboard },
          ].map(tabItem => {
            const ActiveIcon = tabItem.icon
            const isTabActive = dashboardTab === tabItem.id
            return (
              <button
                key={tabItem.id}
                onClick={() => setDashboardTab(tabItem.id as any)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold transition-all ${
                  isTabActive 
                    ? "bg-white dark:bg-neutral-900 text-blue-600 dark:text-blue-400 shadow-md scale-105" 
                    : "text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-300"
                }`}
              >
                <ActiveIcon className="w-3.5 h-3.5" />
                {tabItem.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* 1. TAB: AI 검색 홈 */}
      {dashboardTab === 'ai' && (
        <div className="relative w-full flex-1 flex flex-col items-center justify-start p-8 pt-16 transition-all duration-300">
          
          {/* Weather Animated Backgrounds */}
          <div className="absolute inset-0 pointer-events-none overflow-hidden z-0">
            {weather?.status === '비' && rainParticles.map((p, i) => (
              <div key={`rain-${i}`} className="rain-line" style={{ left: `${p.left}%`, top: `${p.top}px`, animationDelay: `${p.delay}s`, animationDuration: `${p.duration}s` }} />
            ))}
            {weather?.status === '눈' && snowParticles.map((p, i) => (
              <div key={`snow-${i}`} className="snow-dot" style={{ left: `${p.left}%`, top: `${p.top}px`, animationDelay: `${p.delay}s`, animationDuration: `${p.duration}s`, transform: `scale(${p.scale})` }} />
            ))}
            {weather?.status === '흐림' && mistLayers.map((p, i) => (
              <div key={`mist-${i}`} className="mist-cloud-layer" style={{ left: `${p.left}%`, top: `${p.top}%`, width: `${p.width}px`, height: `${p.height}px`, animationDelay: `${p.delay}s` }} />
            ))}
            {weather?.status === '맑음' && (
              <>
                <div className="absolute top-10 right-10 w-64 h-64 bg-orange-200/15 dark:bg-orange-500/5 rounded-full filter blur-3xl animate-pulse" />
                {sunSparkles.map((p, i) => (
                  <div 
                    key={`sparkle-${i}`} 
                    className="sun-sparkle" 
                    style={{ 
                      left: `${p.left}%`, 
                      top: `${p.top}%`, 
                      animationDelay: `${p.delay}s`, 
                      animationDuration: `${p.duration}s`, 
                      transform: `scale(${p.scale})` 
                    }} 
                  />
                ))}
              </>
            )}
          </div>

          <div className="w-full max-w-4xl flex flex-col items-center justify-center space-y-3 z-10">
            {weather && (
              <div className="z-10 flex items-center gap-2 bg-white/60 dark:bg-neutral-900/60 backdrop-blur-md px-4 py-2 rounded-full border border-neutral-200/50 dark:border-neutral-800 text-xs font-bold text-neutral-800 dark:text-neutral-200 shadow-sm">
                <span key={`${weather.location}_${weather.temp}_${weather.status}`} className="weather-text-fade">
                  {weather.status === '비' && <CloudRain className="w-4 h-4 text-blue-500 animate-bounce" />}
                  {weather.status === '눈' && <CloudSnow className="w-4 h-4 text-sky-400 animate-spin" style={{ animationDuration: '6s' }} />}
                  {weather.status === '흐림' && <Cloud className="w-4 h-4 text-neutral-400 animate-pulse" />}
                  {weather.status === '맑음' && <Sun className="w-4 h-4 text-orange-500 animate-spin" style={{ animationDuration: '10s' }} />}
                  <span className="ml-1">{weather.location || "서울시 중구"} • {weather.status} {weather.temp}°C</span>
                </span>
              </div>
            )}

            <div className="text-center space-y-2">
              <h2 className="text-2xl font-black text-neutral-800 dark:text-white flex items-center justify-center gap-2">
                무엇이든 검색해 보세요
              </h2>
              <p className="text-xs text-neutral-400 dark:text-neutral-500">
                창고 지점, 자재 목록, 인사/회계 사이드바 메뉴 등 코빌원의 모든 위치로 이동할 수 있습니다.
              </p>
            </div>

            <div className={`relative flex flex-col items-center justify-center w-full max-w-md mt-1 -mb-[72px] transition-all duration-[1300ms] ease-in-out z-20 ${
              isSearching ? "translate-y-[390px] translate-x-0 scale-90" : "translate-x-0 translate-y-0"
            }`}>
              
              <svg className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-40 h-40 pointer-events-none overflow-visible">
                {(mascotDrag.x !== 0 || mascotDrag.y !== 0) && (
                  <path
                    d={`M 80 80 Q ${80 + mascotDrag.x / 2} ${80 + mascotDrag.y / 2} ${80 + mascotDrag.x} ${80 + mascotDrag.y}`}
                    stroke="#3b82f6"
                    strokeWidth="3.5"
                    strokeDasharray="4 4"
                    fill="transparent"
                    className="opacity-70"
                  />
                )}
              </svg>

              <div 
                ref={dragContainerRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                style={{
                  transform: `translate(${mascotDrag.x}px, ${mascotDrag.y}px) scale(${1 + Math.min(0.2, Math.hypot(mascotDrag.x, mascotDrag.y) / 450)})`,
                  touchAction: 'none'
                }}
                className="relative cursor-grab active:cursor-grabbing select-none flex flex-col items-center justify-center"
              >
                <div className="relative -mb-4 bg-white dark:bg-neutral-800 px-4 py-2.5 rounded-2xl shadow-lg text-xs font-bold text-neutral-800 dark:text-neutral-100 border border-neutral-100 dark:border-neutral-700 text-center leading-snug max-w-[340px] select-none pointer-events-none whitespace-normal break-keep">
                  {mascotBubble}
                  <div className="absolute -bottom-[7px] left-1/2 -translate-x-1/2 w-3 h-3 bg-white dark:bg-neutral-800 border-r border-b border-neutral-100 dark:border-neutral-700 rotate-45" />
                </div>

                <Mascot3D 
                  mascotMood={mascotMood} 
                  isDraggingMascot={isDraggingMascot} 
                  isSearching={isSearching} 
                />
              </div>
            </div>

            {/* AI Search Bar */}
            <div className="w-full max-w-4xl space-y-2.5">
              <div className="relative bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-lg p-2.5 flex items-center gap-3 focus-within:ring-2 focus-within:ring-blue-500/50 transition-all">
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  className="hidden" 
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) toast.success(`파일 "${file.name}"이 선택되었습니다.`);
                  }}
                />
                <button 
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors shrink-0 text-neutral-500 hover:text-neutral-700"
                  title="파일 첨부"
                >
                  <Paperclip className="w-5.5 h-5.5" />
                </button>

                <input 
                  type="text" 
                  placeholder="지점명, 자재 창고명, 메뉴이름(회계/BOM/급여 등)을 입력하세요..." 
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="flex-1 bg-transparent p-2 text-sm text-neutral-800 dark:text-neutral-100 focus:outline-none"
                />

                {searchQuery.trim() !== "" && (
                  <button 
                    onClick={() => setSearchQuery("")}
                    className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors shrink-0 text-neutral-400 hover:text-neutral-600"
                    title="지우기"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}

                <button 
                  onClick={() => {
                    if (matchedShortcuts.length > 0) {
                      handleShortcutClick(matchedShortcuts[0]);
                    }
                  }}
                  className="p-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl transition-colors shrink-0 shadow-md shadow-blue-500/20"
                  title="검색"
                >
                  <Search className="w-4 h-4" />
                </button>
              </div>

              {/* Suggestions */}
              <div className="space-y-2 w-full">
                <span className="text-[11px] font-bold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider block text-center sm:text-left">
                  {searchQuery.trim() ? "검색 결과" : "추천 빠른 가기"}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 w-full">
                  {matchedShortcuts.slice(0, 6).map((shortcut) => {
                    const isLocked = shortcut.moduleId !== "core" && !(appUser?.activeModules?.[shortcut.moduleId]?.status === "ACTIVE")
                    return (
                      <button
                        key={shortcut.name}
                        onClick={() => handleShortcutClick(shortcut)}
                        className="bg-white/80 dark:bg-neutral-900/60 hover:bg-white dark:hover:bg-neutral-900 border border-neutral-200/60 dark:border-neutral-800 p-3 rounded-xl text-left transition-all hover:scale-[1.02] flex items-center justify-between gap-2 shadow-sm"
                      >
                        <div className="min-w-0">
                          <span className="text-xs font-bold text-neutral-850 dark:text-neutral-200 truncate block">
                            {shortcut.name}
                          </span>
                          <span className="text-[10px] text-neutral-400 dark:text-neutral-500 truncate block mt-0.5">
                            {shortcut.desc}
                          </span>
                        </div>
                        {isLocked ? (
                          <Lock className="w-3.5 h-3.5 text-orange-500 shrink-0 bg-orange-100 dark:bg-orange-950/50 p-0.5 rounded" />
                        ) : (
                          <ArrowDown className="w-3 h-3 text-blue-500 -rotate-90 shrink-0" />
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. TAB: 일정 및 캘린더 */}
      {dashboardTab === 'calendar' && (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-sm animate-in fade-in duration-300">
          <DashboardCalendar />
        </div>
      )}

      {/* 3. TAB: 재고 대시보드 */}
      {dashboardTab === 'inventory' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          {/* Greeting Box */}
          {isCEO && greetingMessage && (
            <div className="bg-gradient-to-r from-blue-500 to-indigo-600 rounded-2xl p-6 text-white shadow-md relative overflow-hidden flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="z-10 space-y-2">
                <h2 className="text-xl font-bold flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-yellow-300" />
                  {greetingMessage}
                </h2>
                <p className="text-xs text-blue-100">
                  실시간 회사 재고 상태 분석을 시작합니다. 전체 {lists.length}개 창고 정보가 연동되었습니다.
                </p>
              </div>
              <div className="z-10 flex gap-2 shrink-0">
                <button
                  onClick={() => setIsPrintModalOpen(true)}
                  className="flex items-center gap-2 bg-white/10 hover:bg-white/20 text-white border border-white/20 px-4 py-2.5 rounded-xl text-xs font-bold transition-all"
                >
                  <Printer className="w-4 h-4" />
                  창고 인쇄하기
                </button>
                <button
                  onClick={handleDownloadBackup}
                  disabled={isDownloading}
                  className="flex items-center gap-2 bg-white text-blue-600 hover:bg-blue-50 px-4 py-2.5 rounded-xl text-xs font-black transition-all shadow-md disabled:opacity-50"
                >
                  <Download className="w-4 h-4" />
                  {isDownloading ? "다운로드 중..." : "전체 창고 백업"}
                </button>
              </div>
            </div>
          )}

          {/* CEO Statistics */}
          {isCEO && (
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm flex flex-col justify-between space-y-6">
                <div>
                  <h2 className="text-lg font-bold text-neutral-900 dark:text-white">실시간 창고 데이터 종합</h2>
                  <p className="text-xs text-neutral-400">지점별 인벤토리 및 모니터링 현황</p>
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-neutral-50 dark:bg-neutral-950 p-4 rounded-xl border border-neutral-200/50 dark:border-neutral-850">
                    <span className="text-xs text-neutral-400 block mb-1">총 창고 수</span>
                    <span className="text-2xl font-black text-neutral-800 dark:text-white">{lists.length}개</span>
                  </div>
                  <div className="bg-neutral-50 dark:bg-neutral-950 p-4 rounded-xl border border-neutral-200/50 dark:border-neutral-850">
                    <span className="text-xs text-neutral-400 block mb-1">총 자재 종류</span>
                    <span className="text-2xl font-black text-neutral-800 dark:text-white">{allItems.length}종</span>
                  </div>
                </div>

                <div className="space-y-3">
                  <label className="text-xs font-bold text-neutral-400 block uppercase">보유 자재 수량 분포</label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {lists.map(list => {
                      const count = listCounts[list.list_id] || 0
                      return (
                        <div key={list.list_id} className="p-3 bg-neutral-50 dark:bg-neutral-950/50 rounded-lg border border-neutral-100 dark:border-neutral-850 flex items-center justify-between text-xs">
                          <span className="font-semibold text-neutral-600 dark:text-neutral-400 truncate max-w-[80px]">{list.list_name}</span>
                          <span className="font-mono text-neutral-800 dark:text-white font-bold">{count}종</span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>

              <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm flex flex-col justify-between">
                <div>
                  <h2 className="text-lg font-bold text-neutral-900 dark:text-white">자재 재고 상태 비율</h2>
                  <p className="text-xs text-neutral-400">품절/부족/유통기한 상태 분석</p>
                </div>
                {(() => {
                  const today = new Date(); today.setHours(0,0,0,0)
                  let normalCount = 0
                  let lowOnlyCount = 0
                  let expOnlyCount = 0
                  let overlapCount = 0
                  let expiredCount = 0
                  
                  allItems.forEach(item => {
                    const isLow = item.status === "부족" || item.status === "품절"
                    const isExpired = item.expiration_date && new Date(item.expiration_date) < today
                    const isExpiring = item.expiration_date && !isExpired && Math.ceil((new Date(item.expiration_date).getTime() - today.getTime()) / 86400000) <= 30
                    
                    if (isExpired) expiredCount++
                    else if (isLow && isExpiring) overlapCount++
                    else if (isLow) lowOnlyCount++
                    else if (isExpiring) expOnlyCount++
                    else normalCount++
                  })

                  const chartData = [
                    { name: '정상 재고', value: normalCount, color: '#3b82f6' },
                    { name: '재고 부족', value: lowOnlyCount, color: '#f97316' },
                    { name: '유통기한 임박', value: expOnlyCount, color: '#ef4444' },
                    { name: '부족 및 임박', value: overlapCount, color: '#9333ea' },
                    { name: '유통기한 만료', value: expiredCount, color: '#374151' },
                  ]

                  return <DashboardPieChart data={chartData} total={allItems.length} />
                })()}
              </div>
            </section>
          )}

          {/* CEO All Items Table */}
          {isCEO && (
            <section className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm overflow-hidden">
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
                    className="w-full pl-9 pr-4 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50 text-neutral-800 dark:text-white"
                  />
                </div>
              </div>

              <div className="hidden md:block overflow-x-auto h-[600px] overflow-y-auto">
                <table className="w-full text-left text-sm whitespace-nowrap">
                  <thead className="bg-neutral-50 dark:bg-neutral-900/80 sticky top-0 z-10 border-b border-neutral-200 dark:border-neutral-800 font-bold text-neutral-500">
                    <tr>
                      <th className="py-3 px-4 cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200" onClick={() => handleSort("item_name")}>자재명 <SortIcon col="item_name" /></th>
                      <th className="py-3 px-4 cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200" onClick={() => handleSort("sku_code")}>바코드(SKU) <SortIcon col="sku_code" /></th>
                      <th className="py-3 px-4 cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200" onClick={() => handleSort("status")}>상태 <SortIcon col="status" /></th>
                      <th className="py-3 px-4 text-right cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200" onClick={() => handleSort("quantity")}>수량 <SortIcon col="quantity" /></th>
                      <th className="py-3 px-4 text-right cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200" onClick={() => handleSort("safety_stock")}>안전재고 <SortIcon col="safety_stock" /></th>
                      <th className="py-3 px-4 cursor-pointer select-none hover:text-neutral-800 dark:hover:text-neutral-200" onClick={() => handleSort("list_name")}>창고 <SortIcon col="list_name" /></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 font-medium">
                    {paginatedItems.map(item => {
                      const listName = lists.find(l => l.list_id === item.list_id)?.list_name || "-"
                      const today = new Date(); today.setHours(0,0,0,0)
                      const isExpired = item.expiration_date && new Date(item.expiration_date) < today
                      const isExpiring = item.expiration_date && !isExpired && Math.ceil((new Date(item.expiration_date).getTime() - today.getTime()) / (1000 * 60 * 60 * 24)) <= 30
                      const displayStatus = isExpired ? "만료됨" : (isExpiring ? "임박" : (item.status || "정상"))
                      const statusColor =
                        displayStatus === "정상" ? "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400" :
                        displayStatus === "부족" ? "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-400 animate-pulse" :
                        displayStatus === "임박" ? "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400 animate-pulse" :
                        displayStatus === "만료됨" ? "bg-slate-100 text-slate-600 dark:bg-slate-800/40 dark:text-slate-400" :
                        "bg-gray-100 text-gray-700 dark:bg-gray-900/40 dark:text-gray-400"
                      return (
                        <tr key={`${item.list_id}_${item.item_id}`} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors">
                          <td className="py-3 px-4 font-semibold text-neutral-900 dark:text-neutral-100">{item.item_name}</td>
                          <td className="py-3 px-4 text-neutral-500 text-xs font-mono">{item.sku_code || "-"}</td>
                          <td className="py-3 px-4">
                            <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${statusColor}`}>{displayStatus}</span>
                          </td>
                          <td className="py-3 px-4 text-right font-bold text-neutral-900 dark:text-neutral-100">{item.quantity} <span className="text-xs font-normal text-neutral-400">{item.unit}</span></td>
                          <td className="py-3 px-4 text-right text-neutral-500">{item.safety_stock}</td>
                          <td className="py-3 px-4 text-xs text-neutral-500 dark:text-neutral-400 font-semibold">{listName}</td>
                        </tr>
                      )
                    })}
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
                  paginatedItems.map(item => {
                    const listName = lists.find(l => l.list_id === item.list_id)?.list_name || "-"
                    const today = new Date(); today.setHours(0,0,0,0)
                    const isExpired = item.expiration_date && new Date(item.expiration_date) < today
                    const isExpiring = item.expiration_date && !isExpired && Math.ceil((new Date(item.expiration_date).getTime() - today.getTime()) / (1000 * 60 * 60 * 24)) <= 30
                    const displayStatus = isExpired ? "만료됨" : (isExpiring ? "임박" : (item.status || "정상"))
                    const statusColor =
                      displayStatus === "정상" ? "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400" :
                      displayStatus === "부족" ? "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-400 animate-pulse" :
                      displayStatus === "임박" ? "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400 animate-pulse" :
                      displayStatus === "만료됨" ? "bg-slate-100 text-slate-600 dark:bg-slate-800/40 dark:text-slate-400" :
                      "bg-gray-100 text-gray-700 dark:bg-gray-900/40 dark:text-gray-400"
                    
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
                            <span className="font-semibold text-neutral-700 dark:text-neutral-300">{item.safety_stock} {item.unit}</span>
                          </div>
                          <div className="flex flex-col">
                            <span className="text-[10px] font-bold text-neutral-400 mb-0.5">창고</span>
                            <span className="font-semibold text-neutral-700 dark:text-neutral-300 truncate">{listName}</span>
                          </div>
                        </div>

                        <div className="flex items-baseline justify-end gap-1 mt-1">
                          <span className="text-2xl font-black text-neutral-900 dark:text-white">{item.quantity}</span>
                          <span className="text-sm font-bold text-neutral-500">{item.unit}</span>
                        </div>
                      </div>
                    )
                  })
                )}
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="border-t border-neutral-200 dark:border-neutral-800 p-4 flex items-center justify-between bg-neutral-50 dark:bg-neutral-900">
                  <span className="text-sm text-neutral-500 dark:text-neutral-400">
                    총 {sortedAllItems.length}개 중 {(currentPage - 1) * itemsPerPage + 1}-{Math.min(currentPage * itemsPerPage, sortedAllItems.length)}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                      disabled={currentPage === 1}
                      className="px-3 py-1.5 text-xs font-bold border border-neutral-200 dark:border-neutral-700 rounded-md bg-white dark:bg-neutral-850 text-neutral-700 dark:text-neutral-350 disabled:opacity-50 hover:bg-neutral-50"
                    >
                      이전
                    </button>
                    <span className="text-xs font-bold text-neutral-900 dark:text-white px-2">
                      {currentPage} / {totalPages}
                    </span>
                    <button
                      onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                      disabled={currentPage === totalPages}
                      className="px-3 py-1.5 text-xs font-bold border border-neutral-200 dark:border-neutral-700 rounded-md bg-white dark:bg-neutral-850 text-neutral-700 dark:text-neutral-350 disabled:opacity-50 hover:bg-neutral-50"
                    >
                      다음
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Alert Widgets */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <LowStockAlerts lowStockItems={lowStockItems} lists={lists} />
            <ExpiringItemsAlerts expiringItems={expiringItems} lists={lists} />
          </div>
        </div>
      )}

      {/* Locked Module Popup */}
      {lockedModule && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-sm rounded-2xl shadow-2xl border border-neutral-100 dark:border-neutral-800 overflow-hidden transform scale-95 animate-in zoom-in-95 duration-200">
            <div className="p-6 text-center space-y-4">
              <div className="w-16 h-16 bg-orange-100 dark:bg-orange-950/40 rounded-full flex items-center justify-center mx-auto text-orange-500">
                <Lock className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-black text-neutral-950 dark:text-white">잠겨있는 모듈입니다</h3>
                <p className="text-xs text-neutral-500">"{lockedModule.name}" 모듈은 현재 구독되지 않았습니다.</p>
              </div>
              <div className="bg-neutral-50 dark:bg-neutral-950 p-4 rounded-xl text-left border border-neutral-100 dark:border-neutral-850">
                <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed font-semibold">
                  {lockedModule.id === "finance" && "스마트 회계 & 자금: 실시간 전표 등록, 대부/차입금 상환 분개 통제, 세무 통계 자동 추출 시스템"}
                  {lockedModule.id === "sales" && "영업 & 구매 사이클: 거래처 수금 관리, 외상매출금/미수금 자동 정산, 확정 발주 이메일 일괄 전송"}
                  {lockedModule.id === "production" && "생산 & 다단계 BOM: 자재 명세서(BOM) 설계 및 1-2단계 가공 공정 제어, 공정 완료 실시간 보고"}
                  {lockedModule.id === "hr" && "인사 & 급여 관리: 소속 직원 인사 대장, 급여 대장 명세표 자동 생성 및 4대보험 원천징수 계산기"}
                  {lockedModule.id === "approval" && "다목적 전자결재: 기안 상신서 등록, 다자간 승인/반려 제어, 전 지점별 결재 이력 모니터링"}
                </p>
              </div>
            </div>
            <div className="p-4 bg-neutral-50 dark:bg-neutral-950 border-t border-neutral-100 dark:border-neutral-800 flex gap-3">
              <button
                onClick={() => setLockedModule(null)}
                className="flex-1 py-2.5 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-750 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl text-xs transition-colors"
              >
                닫기
              </button>
              <button
                onClick={() => {
                  setLockedModule(null)
                  router.push("/settings/billing")
                }}
                className="flex-1 py-2.5 bg-orange-500 hover:bg-orange-600 text-white font-bold rounded-xl text-xs transition-colors shadow-lg shadow-orange-500/20"
              >
                구독 해제하러 가기
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Print Option Modal */}
      {isPrintModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-2xl shadow-xl overflow-hidden animate-in zoom-in-95">
            <div className="p-5 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/30">
              <h3 className="text-lg font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                <Printer className="w-5 h-5 text-blue-500" />
                창고 자재대장 인쇄 선택
              </h3>
            </div>
            
            <div className="p-6 space-y-4">
              <div>
                <label className="block text-sm font-bold text-neutral-750 dark:text-neutral-300 mb-2">인쇄할 창고 대상</label>
                <select 
                  value={printSelectedList} 
                  onChange={e => setPrintSelectedList(e.target.value)}
                  className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-blue-500 transition-colors font-bold text-neutral-850 dark:text-neutral-100"
                >
                  <option value="all">전체 창고 자재대장 통합 인쇄</option>
                  {lists.map(list => (
                    <option key={list.list_id} value={list.list_id}>{list.list_name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="p-4 bg-neutral-50 dark:bg-neutral-900/50 border-t border-neutral-200 dark:border-neutral-800 flex gap-3">
              <button 
                onClick={() => setIsPrintModalOpen(false)}
                className="flex-1 py-3 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl transition-colors text-xs"
              >
                취소
              </button>
              <button 
                onClick={handlePrint}
                className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition-colors shadow-lg shadow-blue-500/20 text-xs"
              >
                인쇄 실행
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
