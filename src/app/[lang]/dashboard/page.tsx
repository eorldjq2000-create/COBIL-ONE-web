"use client"

import { useEffect, useState, useRef, useMemo } from "react"
import { useMydbDashboard } from "@/hooks/useMydbDashboard"
import { useAuth } from "@/contexts/AuthContext"
import { useRouter } from "next/navigation"
import { printItems } from "@/lib/printUtils"
import { toast } from "sonner"
import { auth } from "@/lib/firebase"
import { useLocalAi } from "@/hooks/useLocalAi"
import { hasPermission } from "@/utils/permissions"

import { 
  Sparkles, Calendar as CalendarIcon, LayoutDashboard, LogOut, ShieldAlert, Package
} from "lucide-react"

// Standalone Granular Components
import DashboardHeader from "@/components/dashboard/DashboardHeader"
import AiSearchTab from "@/components/dashboard/AiSearchTab"
import LockedModuleModal from "@/components/dashboard/LockedModuleModal"
import DashboardCalendar from "@/components/DashboardCalendar"
import WeatherParticles from "@/components/dashboard/WeatherParticles"
import InventoryTab from "@/components/dashboard/InventoryTab"

import CustomDashboardTab from "@/components/dashboard/CustomDashboardTab"
import { MascotMood } from "@/components/dashboard/Mascot3D"
import { useLanguage } from "@/contexts/LanguageContext"

export default function Dashboard() {
  const router = useRouter()
  const { appUser } = useAuth()
  const localAi = useLocalAi()
  const { t } = useLanguage()
  
  const {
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
    listCounts,
    allItems,
    isDownloading,
    isPrintModalOpen,
    setIsPrintModalOpen,
    handleDownloadBackup,
    lowStockItems,
    expiringItems,
    allItemsSearch,
    setAllItemsSearch,
    paginatedItems,
    handleSort,
    sortColumn,
    sortDirection,
    totalPages,
    currentPage,
    setCurrentPage,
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
          t("대표님, 오늘 하루도 화이팅입니다~!! 🌟"),
          t("좋은 아침입니다! 오늘 하루도 순조롭게 풀리길 바랍니다. 🚀"),
          t("활기찬 하루의 시작, 오늘도 멋진 성과 기대하겠습니다! 💪"),
          t("새로운 아침입니다. 오늘도 긍정적인 에너지로 가득 채워보세요! ✨"),
          t("대표님의 리더십으로 오늘도 성공적인 하루가 될 것입니다! 👏")
        ]
      } else {
        messages = [
          t("오늘도 고생하셨습니다~!!! 푹 쉬시고 내일 뵙겠습니다. 🌙"),
          t("수고 많으셨습니다. 편안한 저녁 시간 보내세요. 🍷"),
          t("오늘 하루도 수많은 결정 내리시느라 고생하셨습니다! 👍"),
          t("대표님의 노고에 감사드립니다. 평안한 밤 되세요. 🌌"),
          t("바쁜 하루 마무리 잘 하시고, 재충전의 시간 가지시길 바랍니다. 💤")
        ]
      }
      setGreetingMessage(messages[Math.floor(Math.random() * messages.length)])
    }
  }, [isCEO, t])

  // 2. Shortcuts list & fuzzy matching (Local fallback)
  const allShortcuts = useMemo(() => {
    type ShortcutItem = { name: string; path: string; desc: string; moduleId: string; keywords: string[]; permissionKey?: string };
    const defaultShortcuts: ShortcutItem[] = [
      { name: "대시보드 홈 / AI 검색", path: "/dashboard?tab=ai", desc: "메인 대시보드 홈 및 AI 검색", moduleId: "core", keywords: ["홈", "메인", "home", "main"] },
      { name: "일정 / 캘린더", path: "/dashboard?tab=calendar", desc: "회사 일정 및 캘린더", moduleId: "core", keywords: ["달력", "스케줄", "스케쥴", "일정", "약속", "calendar", "schedule"] },
      { name: "재고 대시보드", path: "/dashboard?tab=inventory", desc: "자재 총괄 현황 및 요약 대시보드", moduleId: "core", keywords: ["재고", "수량", "자재현황", "현황판", "대시보드", "요약"] },
      { name: "스마트 회계 & 자금", path: "/finance", desc: "전표 분개 및 총계정원장", moduleId: "finance", permissionKey: "canViewFinance", keywords: ["돈", "장부", "회계", "자금", "지출", "매출", "재무", "금융", "전표", "원장"] },
      { name: "일반전표 관리", path: "/finance/journal-entries", desc: "회계 전표 입력 및 전표 내역 조회", moduleId: "finance", permissionKey: "canViewFinance", keywords: ["전표", "분개", "장부", "회계", "전표입력"] },
      { name: "총계정원장", path: "/finance/general-ledger", desc: "계정과목별 장부 확인 및 조회", moduleId: "finance", permissionKey: "canViewFinance", keywords: ["원장", "장부", "계정", "회계"] },
      { name: "금융/세무 통합관리", path: "/finance/tax-finance", desc: "세금계산서, 신용카드, 계좌 내역 연동", moduleId: "finance", permissionKey: "canViewFinance", keywords: ["세금", "카드", "계좌", "은행", "통장", "통합", "세무"] },
      { name: "영업 & 구매 사이클", path: "/sales", desc: "주문 및 수금/미수금 관리", moduleId: "sales", permissionKey: "canViewSales", keywords: ["영업", "구매", "발주", "수주", "주문", "납품", "판매"] },
      { name: "수금 관리", path: "/sales?tab=collections", desc: "거래처별 매출 수금 등록 및 미수금 현황", moduleId: "sales", permissionKey: "canViewSales", keywords: ["수금", "미수금", "수금액", "수금등록", "돈", "매출수금"] },
      { name: "수주/발주 등록", path: "/sales?tab=sales", desc: "신규 수주 및 발주 건 등록/신청", moduleId: "sales", permissionKey: "canViewSales", keywords: ["수주", "발주", "등록", "주문등록", "발주등록"] },
      { name: "주문서 현황", path: "/sales?tab=orders", desc: "영업 주문서 조회 및 진행 상태 확인", moduleId: "sales", permissionKey: "canViewSales", keywords: ["주문서", "현황", "주문현황", "오더", "조회"] },
      { name: "발주 결재함", path: "/sales?tab=order-approvals", desc: "직원이 신청한 구매 발주서 승인/반려", moduleId: "sales", permissionKey: "canViewSales", keywords: ["결재", "승인", "반려", "발주결재", "결재함"] },
      { name: "확정 발주 관리", path: "/sales?tab=approved-orders", desc: "결재가 승인 완료된 확정 발주 목록 관리", moduleId: "sales", permissionKey: "canViewSales", keywords: ["확정", "발주", "관리", "확정발주"] },
      { name: "MES 생산 & 다단계 BOM", path: "/production", desc: "자재 명세서 및 공정 제어", moduleId: "production", permissionKey: "canViewProduction", keywords: ["생산", "공정", "BOM", "자재명세서", "제조"] },
      { name: "BOM 목록", path: "/production?tab=bom", desc: "다단계 자재 명세서(Bill of Materials) 설정", moduleId: "production", permissionKey: "canViewProduction", keywords: ["BOM", "봄", "명세서", "자재명세서", "목록"] },
      { name: "생산지시 현황", path: "/production?tab=orders", desc: "공정 지시 등록 및 실시간 진행률 관리", moduleId: "production", permissionKey: "canViewProduction", keywords: ["지시", "생산지시", "현황", "공정지시"] },
      { name: "인사 & 급여 관리", path: "/hr", desc: "직원 급여 및 인사 정보 관리", moduleId: "hr", permissionKey: "canViewHR", keywords: ["인사", "급여", "월급", "직원", "사람", "인적"] },
      { name: "근태 기록", path: "/hr?tab=attendance", desc: "직원별 출퇴근 및 근무 시간 현황", moduleId: "hr", permissionKey: "canViewHR", keywords: ["출퇴근", "근태", "출근", "퇴근", "지각", "근무"] },
      { name: "급여 명세", path: "/hr?tab=payroll", desc: "매월 직원 급여 대장 작성 및 명세서 전송", moduleId: "hr", permissionKey: "canViewHR", keywords: ["급여", "명세서", "월급", "명세"] },
      { name: "연차및휴가", path: "/hr?tab=leave", desc: "연차/휴가 신청 및 부서별 연차 관리", moduleId: "hr", permissionKey: "canViewHR", keywords: ["휴가", "연차", "월차", "반차", "조퇴", "신청"] },
      { name: "임직원권한", path: "/hr?tab=staff", desc: "조직 내 임직원 인사카드 및 권한 설정", moduleId: "hr", permissionKey: "canViewHR", keywords: ["직원", "인사", "인사카드", "사원", "멤버"] },
      { name: "다목적 전자결재", path: "/approval", desc: "기안 상신 및 지점별 결재 처리", moduleId: "approval", permissionKey: "canViewApproval", keywords: ["결재", "결제", "전자결재", "기안", "상신", "사인", "도장"] },
      { name: "내 결재 문서", path: "/approval?tab=mine", desc: "내가 기안한 상신 문서 진행도 조회", moduleId: "approval", permissionKey: "canViewApproval", keywords: ["내결재", "기안문서", "상신문서", "진행"] },
      { name: "결재 대기함", path: "/approval?tab=pending", desc: "내가 승인해야 할 수신 문서 결재 처리", moduleId: "approval", permissionKey: "canViewApproval", keywords: ["대기함", "승인대기", "수신", "결재대기"] },
      { name: "창고 재고이동", path: "/warehouse/branch-transfer", desc: "창고 간 원부자재/상품 이동 이동표 작성", moduleId: "core", permissionKey: "canViewWarehouse", keywords: ["이동", "재고이동", "이동표", "창고이동", "자재이동"] },

      { name: "입출고 내역", path: "/warehouse/transactions", desc: "회사 내 전체 창고의 수불 내역 리스트 조회", moduleId: "core", keywords: ["입출고", "수불", "내역", "히스토리", "자재내역", "기록"] },
      { name: "거래처 관리", path: "/warehouse/clients", desc: "영업/구매 거래처 마스터 정보", moduleId: "core", keywords: ["거래처", "회사", "파트너", "고객", "처"] },
      { name: "구독 및 결제 관리", path: "/settings/billing", desc: "서비스 플랜 변경 및 결제 정보", moduleId: "core", keywords: ["구독", "결제", "요금", "플랜", "돈", "billing"] },
      { name: "회사 공지사항", path: "/board/notice", desc: "회사 소통 게시판 및 공지사항", moduleId: "core", keywords: ["게시판", "공지", "공지사항", "글", "소통"] },
      { name: "시스템 도움말", path: "/manual", desc: "코빌 사용 설명서 및 PWA 가이드", moduleId: "core", keywords: ["도움말", "매뉴얼", "설명서", "가이드", "사용법", "manual"] },
      { name: "고객센터", path: "/support", desc: "1:1 문의 게시판 및 고객 문의 접수", moduleId: "core", keywords: ["문의", "접수", "고객", "센터", "질문", "support"] },
      { name: "시스템 공지", path: "/system-notices", desc: "전체 시스템 공지사항 조회", moduleId: "core", keywords: ["공지", "시스템공지", "공지사항", "공고"] },
      { name: "시스템설정", path: "/settings", desc: "회사 정보 및 사용자 권한 설정", moduleId: "core", keywords: ["설정", "환경", "옵션", "권한", "회사정보", "settings"] },
      { name: "채용교육 컴플라이언스", path: "/hr/recruiting", desc: "채용, 교육 및 규정 준수 관리", moduleId: "hr", keywords: ["채용", "교육", "컴플라이언스", "규정"] }
    ]

    const listShortcuts: ShortcutItem[] = lists.map(l => ({
      name: `[창고] ${l.list_name}`,
      path: `/warehouse/lists/${l.list_id}`,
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
      const nameMatch = s.name.toLowerCase().includes(queryLower) || queryLower.includes(s.name.toLowerCase())
      const descMatch = s.desc.toLowerCase().includes(queryLower) || queryLower.includes(s.desc.toLowerCase())
      // 검색어가 키워드를 포함하는지 또는 키워드가 검색어를 포함하는지 쌍방향 매칭 처리
      const keywordMatch = s.keywords?.some(k => {
        const kLower = k.toLowerCase()
        return queryLower.includes(kLower) || kLower.includes(queryLower)
      }) || false
      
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
      const priorityFallbacks = ["대시보드 홈 / AI 검색", "일정 / 캘린더"]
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

  // 3. Track search query to trigger mascot walk & repositioning (디바운스 적용)
  useEffect(() => {
    if (searchQuery.trim() !== "") {
      setIsSearching(true)
      
      const t = setTimeout(() => {
        if (localAi.isAiActive) {
          if (localAi.isGenerating) {
            setMascotMood('walk')
            setMascotBubble("AI 비서가 답변을 생각 중이에요... 🤖💭")
          } else if (localAi.response) {
            setMascotMood('idle')
            setMascotBubble("코빌원 AI 비서가 답변을 드렸어요! 🐶💙")
          } else {
            setMascotMood('walk')
            setMascotBubble("엔터를 쳐서 AI에게 물어보세요! 🐾")
          }
        } else {
          if (matchedShortcuts.length > 0) {
            setMascotMood('wave')
            setMascotBubble("빠른 메뉴를 찾았어요! 🐶💛")
          } else {
            setMascotMood('idle')
            setMascotBubble("일치하는 메뉴가 없네요... 😢\n엔터를 쳐서 AI에게 물어보세요!")
          }
        }
      }, 600) // 타이핑 중에는 0.6초간 대기 후 최종 결과만 대답
      
      return () => {
        clearTimeout(t)
        // 타이핑 중일 때의 임시 상태
        setMascotMood('walk')
        setMascotBubble("메뉴 검색 중... 🐾")
      }
    } else {
      setIsSearching(false)
    }
  }, [searchQuery, matchedShortcuts, localAi.isAiActive, localAi.isGenerating, localAi.response])

  // 4. Mascot Idle Mood Cycler
  useEffect(() => {
    if (isDraggingMascot || isSearching) return

    // AI 버튼이 꺼져있을 때는 AI ON 활성화를 유도하도록 안내 고정
    if (!localAi.isAiActive) {
      setMascotMood('wave')
      setMascotBubble(t("AI 비서 기능을 이용하시려면 우측의 'AI ON' 버튼을 클릭해 주세요! 🤖💙"))
      return
    }

    const MOODS: { mood: MascotMood; bubble: string; duration: number }[] = [
      { mood: 'idle',  bubble: t('안녕하세요! 오늘도 파이팅! 🤖'),         duration: 3500 },
      { mood: 'dance', bubble: t('신나는 하루예요~ 같이 춰요! 💃'),          duration: 2800 },
      { mood: 'jump',  bubble: t('야호! 창고 데이터 연동 완료! 🎉'),         duration: 2200 },
      { mood: 'wave',  bubble: t('반갑습니다 대표님! 뭐든지 찾아드려요~ 👋'), duration: 3000 },
      { mood: 'spin',  bubble: t('빙글빙글~ 어디 가고 싶으세요? 🌀'),        duration: 2000 },
    ]

    let idx = 0
    const cycle = () => {
      idx = (idx + Math.floor(Math.random() * MOODS.length - 1) + 1) % MOODS.length
      const next = MOODS[idx]
      setMascotMood(next.mood)
      setMascotBubble(next.bubble)
      return next.duration
    }
    let timerId: ReturnType<typeof setTimeout>
    const run = () => { const d = cycle(); timerId = setTimeout(run, d + 400) }
    timerId = setTimeout(run, 2000)
    return () => clearTimeout(timerId)
  }, [isDraggingMascot, isSearching, localAi.isAiActive, setMascotBubble])

  // 5. Draggable Mascot pointer handlers
  const handlePointerDown = (e: React.PointerEvent) => {
    e.preventDefault()
    setIsDraggingMascot(true)
    dragStartRef.current = { x: e.clientX - mascotDrag.x, y: e.clientY - mascotDrag.y }
    setMascotBubble("앗, 늘어나기 직전이에요! 😮")
    if (animFrameIdRef.current) {
      cancelAnimationFrame(animFrameIdRef.current)
    }
    e.currentTarget.setPointerCapture(e.pointerId)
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
    e.currentTarget.releasePointerCapture(e.pointerId)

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
    const isAllowed = !shortcut.permissionKey || hasPermission(appUser as any, shortcut.permissionKey as any)
    if (!isAllowed) {
      toast.error("해당 모듈 접근 권한이 없습니다.")
      return
    }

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
        toast.error(`"${shortcut.name}" 모듈은 현재 구독되어 있지 않습니다.`)
      }
    }
  }


  if (appUser?.role === "personal" || !appUser?.company_code) {
    return (
      <main className="w-full min-h-[80vh] flex flex-col items-center justify-center p-4">
        <div className="bg-white dark:bg-neutral-900 rounded-3xl p-10 max-w-lg w-full text-center shadow-xl border border-neutral-200 dark:border-neutral-800">
          <div className="w-20 h-20 bg-blue-50 dark:bg-blue-900/30 rounded-full flex items-center justify-center mx-auto mb-6">
            <ShieldAlert className="w-10 h-10 text-blue-600 dark:text-blue-500" />
          </div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white mb-4">{t('소속된 회사가 없습니다')}</h1>
          <p className="text-neutral-500 dark:text-neutral-400 mb-8 leading-relaxed">
            {t('현재 개인(무소속) 상태입니다.')}<br />
            {t('직원으로 참여하시려면 대표님께')}<strong>{t('초대 코드')}</strong>{t('를 받아 다시 가입해주시고,')}<br />
            {t('새로운 회사 개설(대표 권한)이 필요하신 경우')}<strong>{t('고객센터')}</strong>{t('에 문의해 주세요.')}</p>
          <div className="flex flex-col gap-3">
            <button 
              onClick={() => {
                if (auth) auth.signOut()
                window.location.href = '/login'
              }}
              className="w-full flex justify-center items-center gap-2 py-3 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl transition-colors"
            >
              <LogOut className="w-4 h-4" />
              {t('로그아웃 후 다시 시작하기')}</button>
            <p className="text-xs text-neutral-400 mt-2">{t('※ 문의처: support@cobuild.com')}</p>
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

      {weather && <WeatherParticles status={weather.status} />}

      {/* Header controls and Tab Switcher */}
      <DashboardHeader companyName={appUser?.company_name || ""} weather={weather} aiTokens={appUser?.ai_token_balance ?? 10000} />
      
      {/* Modern Tabs */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="flex gap-1.5 bg-neutral-100 dark:bg-neutral-950 p-1.5 rounded-xl border border-neutral-200 dark:border-neutral-800">
          {[
            { id: 'ai', label: `🔍 ${t('tab.aiSearch') || 'AI 검색 홈'}`, icon: Sparkles },
            { id: 'custom', label: `🎛️ ${t('tab.customDashboard') || '커스텀 대시보드'}`, icon: LayoutDashboard },
            { id: 'calendar', label: `📅 ${t('tab.calendar') || '일정/캘린더'}`, icon: CalendarIcon },
          ].map(tabItem => {
            const Icon = tabItem.icon
            const active = dashboardTab === tabItem.id
            return (
              <button
                key={tabItem.id}
                onClick={() => {
                  setDashboardTab(tabItem.id as any)
                  if (typeof window !== 'undefined') {
                    window.history.pushState(null, '', `/dashboard?tab=${tabItem.id}`)
                  }
                }}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold transition-all ${
                  active
                    ? "bg-white dark:bg-neutral-900 text-blue-600 dark:text-blue-400 shadow-sm border border-neutral-200/50 dark:border-neutral-800"
                    : "text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-350"
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? "text-blue-500" : ""}`} />
                {tabItem.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Main Tabs Container */}
      {dashboardTab === 'ai' && (
        <AiSearchTab
          weather={weather}
          isSearching={isSearching}
          mascotDrag={mascotDrag}
          dragContainerRef={dragContainerRef}
          handlePointerDown={handlePointerDown}
          handlePointerMove={handlePointerMove}
          handlePointerUp={handlePointerUp}
          mascotBubble={mascotBubble}
          mascotMood={mascotMood}
          isDraggingMascot={isDraggingMascot}
          fileInputRef={fileInputRef}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          matchedShortcuts={matchedShortcuts}
          handleShortcutClick={handleShortcutClick}
          appUser={appUser}
          localAi={localAi}
          lists={lists}
        />
      )}

      {dashboardTab === 'custom' && (
        <CustomDashboardTab
          inventoryTabProps={{
            isCEO,
            greetingMessage,
            lists,
            listCounts,
            allItems,
            isDownloading,
            setIsPrintModalOpen,
            handleDownloadBackup,
            lowStockItems,
            expiringItems,
            allItemsSearch,
            setAllItemsSearch,
            paginatedItems,
            handleSort,
            sortColumn,
            sortDirection,
            totalPages,
            currentPage,
            setCurrentPage,
            totalCount: allItems.length,
            itemsPerPage: 50
          }}
        />
      )}

      {dashboardTab === 'inventory' && (
        <InventoryTab
          isCEO={isCEO}
          greetingMessage={greetingMessage}
          lists={lists}
          listCounts={listCounts}
          allItems={allItems}
          isDownloading={isDownloading}
          setIsPrintModalOpen={setIsPrintModalOpen}
          handleDownloadBackup={handleDownloadBackup}
          lowStockItems={lowStockItems}
          expiringItems={expiringItems}
          allItemsSearch={allItemsSearch}
          setAllItemsSearch={setAllItemsSearch}
          paginatedItems={paginatedItems}
          handleSort={handleSort}
          sortColumn={sortColumn}
          sortDirection={sortDirection}
          totalPages={totalPages}
          currentPage={currentPage}
          setCurrentPage={setCurrentPage}
          totalCount={allItems.length}
          itemsPerPage={50}
        />
      )}

      {dashboardTab === 'calendar' && (
        <DashboardCalendar />
      )}





      {/* Subscription Lock Warning Modal */}
      <LockedModuleModal
        lockedModule={lockedModule}
        onClose={() => setLockedModule(null)}
        routerPush={router.push}
      />


    </main>
  )
}
