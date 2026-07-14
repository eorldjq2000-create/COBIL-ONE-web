"use client"

import { useEffect, useState, useDeferredValue, useMemo, useRef } from "react"
import * as THREE from "three"
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js"
import { MTLLoader } from "three/examples/jsm/loaders/MTLLoader.js"
import { collectionGroup, query, onSnapshot, where, collection, getDocs, doc } from "firebase/firestore"
import { db, auth } from "@/lib/firebase"
import { 
  AlertTriangle, Package, ShieldAlert, Download, Search, Printer, X, LogOut, 
  ArrowUp, ArrowDown, Sparkles, Calendar as CalendarIcon, LayoutDashboard, 
  Coins, Lock, HelpCircle, AlertCircle, Sun, CloudRain, CloudSnow, Cloud, Navigation,
  Paperclip
} from "lucide-react"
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
  const { appUser } = useAuth()
  
  const [lowStockItems, setLowStockItems] = useState<Item[]>([])
  
  // 3D Mascot Calibration State (Synced from Firestore)
  const [debugRotX, setDebugRotXState] = useState(1.57)
  const [debugRotY, setDebugRotYState] = useState(0.0)
  const [debugRotZ, setDebugRotZState] = useState(3.14)
  const [debugScale, setDebugScaleState] = useState(1.0)
  const [debugOffsetY, setDebugOffsetYState] = useState(0.1)

  // Fetch and subscribe to 3D Mascot Calibration settings from Firestore
  useEffect(() => {
    const docRef = doc(db, 'SystemConfig', 'Mascot')
    const unsubscribe = onSnapshot(docRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data()
        const rotX = data.rotX ?? 1.57
        const rotY = data.rotY ?? 0.0
        const rotZ = data.rotZ ?? 3.14
        const scale = data.scale ?? 1.0
        const offsetY = data.offsetY ?? 0.1

        setDebugRotXState(rotX)
        setDebugRotYState(rotY)
        setDebugRotZState(rotZ)
        setDebugScaleState(scale)
        setDebugOffsetYState(offsetY)

        if (typeof window !== 'undefined') {
          (window as any).debugRotX = rotX;
          (window as any).debugRotY = rotY;
          (window as any).debugRotZ = rotZ;
          (window as any).debugScale = scale;
          (window as any).debugOffsetY = offsetY;
        }
      }
    }, (error) => {
      console.warn("마스코트 원격 설정 조회 실패 (오프라인 폴백):", error)
    })
    return () => unsubscribe()
  }, [])
  const [expiringItems, setExpiringItems] = useState<Item[]>([])
  const [lists, setLists] = useState<InventoryList[]>([])

  // AI Search input & matched options (Hoisted to top to avoid Temporal Dead Zone ReferenceError)
  const [searchQuery, setSearchQuery] = useState("")
  const [isSearching, setIsSearching] = useState(false)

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
      return allShortcuts.slice(0, 3) // default top 3
    }
    const queryLower = searchQuery.toLowerCase().trim()
    const matches = allShortcuts.filter(s => {
      const nameMatch = s.name.toLowerCase().includes(queryLower)
      const descMatch = s.desc.toLowerCase().includes(queryLower)
      const keywordMatch = s.keywords?.some(k => k.toLowerCase().includes(queryLower)) || false
      
      return nameMatch || descMatch || keywordMatch
    })

    if (matches.length >= 3) {
      return matches
    }

    let result = [...matches]

    // Step 2: If we have direct matches, first pad with shortcuts having the same moduleId (related module functions)
    if (matches.length > 0) {
      const activeModuleIds = Array.from(new Set(matches.map(m => m.moduleId)))
      const relatedShortcuts = allShortcuts.filter(s => 
        !result.some(r => r.name === s.name) && 
        activeModuleIds.includes(s.moduleId)
      )
      const relatedPadding = relatedShortcuts.slice(0, 3 - result.length)
      result = [...result, ...relatedPadding]
    }

    // Step 3: If still under 3 items, pad with general top priority fallbacks (dashboard, calendar, inventory)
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
  const [indexError, setIndexError] = useState<string | null>(null)
  const [listCounts, setListCounts] = useState<Record<string, number>>({})
  const [isDownloading, setIsDownloading] = useState(false)
  const [allItems, setAllItems] = useState<Item[]>([])
  const [allItemsSearch, setAllItemsSearch] = useState("")
  
  const [sortColumn, setSortColumn] = useState<"item_name" | "sku_code" | "status" | "quantity" | "safety_stock" | "list_name">("item_name")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc")
  const [currentPage, setCurrentPage] = useState(1)
  const itemsPerPage = 50

  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false)
  const [printSelectedList, setPrintSelectedList] = useState<string>("all")

  // Dashboard Tabs: 'ai' | 'calendar' | 'inventory'
  const [dashboardTab, setDashboardTab] = useState<'ai' | 'calendar' | 'inventory'>('ai')

  // Weather States
  const [weather, setWeather] = useState<{ temp: number; status: string; location: string } | null>(null)
  const [weatherLoading, setWeatherLoading] = useState(false)

  // Mascot Elastic Drag States
  const [mascotDrag, setMascotDrag] = useState({ x: 0, y: 0 })
  const [isDraggingMascot, setIsDraggingMascot] = useState(false)
  const [mascotBubble, setMascotBubble] = useState("반가워요! 코빌 로봇입니다. 🤖")
  const dragStartRef = useRef({ x: 0, y: 0 })
  const dragContainerRef = useRef<HTMLDivElement>(null)
  const animFrameIdRef = useRef<number | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Mascot source — keep original to preserve colors
  const mascotSrc = "/cobil_mascot.png"

  // === Mascot Animation State Machine ===
  type MascotMood = 'idle' | 'dance' | 'jump' | 'wave' | 'spin' | 'walk'
  const [mascotMood, setMascotMood] = useState<MascotMood>('idle')


  // === Three.js WebGL 3D Clay Mascot Render Engine ===
  const mascotCanvasRef = useRef<HTMLCanvasElement>(null)
  const mousePosRef = useRef({ x: 0, y: 0 })

  // Capture mouse move to make the 3D mascot look at the cursor without re-rendering the scene
  useEffect(() => {
    const handleMove = (e: MouseEvent) => {
      if (typeof window === 'undefined') return
      mousePosRef.current = {
        x: (e.clientX / window.innerWidth) * 2 - 1,
        y: -(e.clientY / window.innerHeight) * 2 + 1
      }
    }
    window.addEventListener('mousemove', handleMove)
    return () => window.removeEventListener('mousemove', handleMove)
  }, [])

  useEffect(() => {
    const canvas = mascotCanvasRef.current
    if (!canvas) return

    if (typeof window !== 'undefined') {
      (window as any).debugRotX = (window as any).debugRotX ?? 1.57;
      (window as any).debugRotY = (window as any).debugRotY ?? 0.0;
      (window as any).debugRotZ = (window as any).debugRotZ ?? 3.14;
      (window as any).debugScale = (window as any).debugScale ?? 1.0;
      (window as any).debugOffsetY = (window as any).debugOffsetY ?? 0.1;
    }

    // 1. Scene & Camera (with proper deep 3D perspective)
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100)
    camera.position.set(0, -0.15, 3.8)

    // 2. WebGL Renderer
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true })
    renderer.setSize(150, 150)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setClearColor(0x000000, 0)

    // 3. Volumetric Lights for 3D depth enhancement
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.95)
    scene.add(ambientLight)

    const mainLight = new THREE.DirectionalLight(0xffffff, 1.2)
    mainLight.position.set(3, 5, 3)
    scene.add(mainLight)

    // 3.5. Volumetric Contact Shadows (Radial shadow gradient via CanvasTexture)
    const createShadowTexture = () => {
      const shadowCanvas = document.createElement('canvas')
      shadowCanvas.width = 64
      shadowCanvas.height = 64
      const ctx = shadowCanvas.getContext('2d')
      if (ctx) {
        const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 30)
        gradient.addColorStop(0, 'rgba(0, 0, 0, 0.45)')
        gradient.addColorStop(0.3, 'rgba(0, 0, 0, 0.25)')
        gradient.addColorStop(1, 'rgba(0, 0, 0, 0)')
        ctx.fillStyle = gradient
        ctx.fillRect(0, 0, 64, 64)
      }
      return new THREE.CanvasTexture(shadowCanvas)
    }

    const shadowGeom = new THREE.PlaneGeometry(1.35, 1.35)
    const shadowMat = new THREE.MeshBasicMaterial({
      map: createShadowTexture(),
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    })
    const shadowMesh = new THREE.Mesh(shadowGeom, shadowMat)
    shadowMesh.rotation.x = -Math.PI / 2
    shadowMesh.position.set(0, -0.92, 0) // Floor alignment
    scene.add(shadowMesh)

    // 4. 3D Cross-Plate Assembly Model (True 3D physical volume simulation using multi-view projection)
    const fallbackGroup = new THREE.Group()

    const textureLoader = new THREE.TextureLoader()

    // Helper to build MeshBasicMaterial for each side with independent opacity
    const createMascotMat = (url: string, initialOpacity = 0.0) => {
      const mat = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: initialOpacity,
        depthWrite: false,
        alphaTest: 0.05, // Lowered threshold to support smooth opacity cross-fade blends
        side: THREE.DoubleSide,
      })
      textureLoader.load(url, (t) => {
        t.colorSpace = THREE.SRGBColorSpace
        mat.map = t
        mat.needsUpdate = true
      })
      return mat
    }

    const matFront = createMascotMat('/cobil_puppy_front.png', 1.0)
    const matBack = createMascotMat('/cobil_puppy_back.png', 0.0)
    const matSide = createMascotMat('/cobil_puppy_side.png', 0.0)
    const matTop = createMascotMat('/cobil_puppy_top.png', 0.0)
    const matBottom = createMascotMat('/cobil_puppy_bottom.png', 0.0)

    const geom = new THREE.PlaneGeometry(2.35, 2.35)

    // Stack all multi-view plates at the exact same location (Flat billboard stack)
    const meshFront = new THREE.Mesh(geom, matFront)
    meshFront.position.set(0, 0.08, 0)
    fallbackGroup.add(meshFront)

    const meshBack = new THREE.Mesh(geom, matBack)
    meshBack.position.set(0, 0.08, 0)
    fallbackGroup.add(meshBack)

    const meshSide = new THREE.Mesh(geom, matSide)
    meshSide.position.set(0, 0.08, 0)
    fallbackGroup.add(meshSide)

    const meshTop = new THREE.Mesh(geom, matTop)
    meshTop.position.set(0, 0.08, 0)
    fallbackGroup.add(meshTop)

    const meshBottom = new THREE.Mesh(geom, matBottom)
    meshBottom.position.set(0, 0.08, 0)
    fallbackGroup.add(meshBottom)

    const mascotGroup = new THREE.Group()
    mascotGroup.add(fallbackGroup)

    // 5. MTLLoader & OBJLoader for Canaan Dog 3D Model Asset (Canaan Dog)
    let loadedModel: THREE.Group | null = null
    const mtlLoader = new MTLLoader()
    mtlLoader.setPath('/dog/')

    mtlLoader.load(
      '13466_Canaan_Dog_v1_L3.mtl',
      (materials) => {
        materials.preload()
        console.log('3D 재질 파일(MTL) 로드 성공!')

        const objLoader = new OBJLoader()
        objLoader.setMaterials(materials)
        objLoader.setPath('/dog/')

        objLoader.load(
          '13466_Canaan_Dog_v1_L3.obj',
          (obj) => {
            console.log('3D 가나안 개(OBJ) 로드 성공!')
            // Hide fallback flat multi-views
            fallbackGroup.visible = false

            // Rotate the OBJ model to stand upright (Z-up to Y-up translation & face forward via Z-rotation)
            obj.rotation.x = (window as any).debugRotX ?? (Math.PI / 2)
            obj.rotation.y = (window as any).debugRotY ?? 0
            obj.rotation.z = (window as any).debugRotZ ?? Math.PI

            // Compute automatic scaling and centering offsets for Canaan Dog
            const box = new THREE.Box3().setFromObject(obj)
            const size = box.getSize(new THREE.Vector3())
            const maxDim = Math.max(size.x, size.y, size.z)
            
            // Normalize scale so it fits nicely inside canvas
            let targetScale = 1.8 / maxDim
            // Safeguard against abnormal bounding box calculations
            if (targetScale < 0.0001 || targetScale > 100) {
              targetScale = 0.015
            }
            obj.scale.set(targetScale, targetScale, targetScale)
            obj.userData.baseScale = targetScale

            // Adjust position offset so it centers nicely at origin
            const center = box.getCenter(new THREE.Vector3())
            const defaultOffsetY = -center.y * targetScale
            obj.userData.defaultOffsetY = defaultOffsetY
            
            obj.position.set(
              -center.x * targetScale,
              defaultOffsetY + 0.1, // Lift slightly above origin
              -center.z * targetScale
            )

            loadedModel = obj as unknown as THREE.Group

            // Add smooth cast/receive shadow settings and material properties
            obj.traverse((child: any) => {
              if (child.isMesh) {
                child.castShadow = true
                child.receiveShadow = true
                
                // Fail-safe to prevent invisible pitch-black material rendering
                if (!child.material || child.material.opacity === 0 || (child.material.color && child.material.color.getHex() === 0x000000)) {
                  child.material = new THREE.MeshStandardMaterial({
                    color: 0xdfab7a, // Warm Canaan Dog golden brown color
                    roughness: 0.85,
                    metalness: 0.05,
                    side: THREE.DoubleSide
                  })
                } else {
                  child.material.roughness = 0.85
                  child.material.metalness = 0.05
                  child.material.side = THREE.DoubleSide
                  if (child.material.map) {
                    child.material.map.colorSpace = THREE.SRGBColorSpace
                  }
                }
              }
            })

            mascotGroup.add(obj)
          },
          undefined,
          (err) => {
            console.error('3D OBJ 로드 실패:', err)
          }
        )
      },
      undefined,
      (err) => {
        console.error('3D MTL 로드 실패:', err)
      }
    )

    scene.add(mascotGroup)



    // 8. Animation & Elastic Physics Loop
    let animId: number
    const clock = new THREE.Clock()

    // Physics state for squishy drag release
    let targetScaleX = 1
    let targetScaleY = 1
    let scaleX = 1
    let scaleY = 1
    let velX = 0
    let velY = 0
    let virtualYaw = 0
    let virtualPitch = 0
    const stiffness = 160  // Spring constants
    const damping = 12

    const animate = () => {
      animId = requestAnimationFrame(animate)
      const elapsedTime = clock.getElapsedTime()
      const delta = Math.min(clock.getDelta(), 0.1)

      const canvasEl = mascotCanvasRef.current
      if (!canvasEl) return

      const currentMood = canvasEl.getAttribute('data-mood') || 'idle'
      const isDragging = canvasEl.getAttribute('data-dragging') === 'true'

      if (!isDragging) {
        // 3D Rotational Parallax Virtual Tracking
        const targetVirtualYaw = mousePosRef.current.x * Math.PI * 0.85 // Max ±150 degrees virtual rotation
        const targetVirtualPitch = -mousePosRef.current.y * Math.PI * 0.4 // Max ±72 degrees virtual pitch
        
        virtualYaw += (targetVirtualYaw - virtualYaw) * 0.08
        virtualPitch += (targetVirtualPitch - virtualPitch) * 0.08

        // Safe 3D Billboard Tilt (No cardboard edge is shown, volumetric tilt only)
        mascotGroup.rotation.y = virtualYaw * 0.12
        mascotGroup.rotation.x = virtualPitch * 0.08
        mascotGroup.rotation.z = virtualYaw * -0.05 // Cute waddle
        mascotGroup.position.x = virtualYaw * 0.22

        // Smooth Opacity Cross-Fading engine calculations
        let targetFront = 0
        let targetBack = 0
        let targetSide = 0
        let targetTop = 0
        let targetBottom = 0

        if (virtualPitch > 0.45) {
          targetTop = 1.0
        } else if (virtualPitch < -0.45) {
          targetBottom = 1.0
        } else {
          const absYaw = Math.abs(virtualYaw)
          if (absYaw < 0.35) {
            targetFront = 1.0
          } else if (absYaw >= 0.35 && absYaw < 1.05) {
            targetSide = 1.0
            // Flip meshSide scale X depending on direction
            meshSide.scale.x = virtualYaw < 0 ? -1 : 1
          } else {
            targetBack = 1.0
          }
        }

        // Apply smooth cross-fade interpolation to materials
        matFront.opacity += (targetFront - matFront.opacity) * 0.18
        matBack.opacity += (targetBack - matBack.opacity) * 0.18
        matSide.opacity += (targetSide - matSide.opacity) * 0.18
        matTop.opacity += (targetTop - matTop.opacity) * 0.18
        matBottom.opacity += (targetBottom - matBottom.opacity) * 0.18

        // Reset stretch/squash targets
        targetScaleX = 1
        targetScaleY = 1

        switch (currentMood) {
          case 'idle':
            // Breathing float & soft squash
            mascotGroup.position.y = Math.sin(elapsedTime * 1.6) * 0.12 + 0.1
            targetScaleY = 1 + Math.sin(elapsedTime * 1.6) * 0.02
            targetScaleX = 1 - Math.sin(elapsedTime * 1.6) * 0.015
            break
          case 'dance':
            // Wiggle sway side to side
            mascotGroup.position.y = Math.sin(elapsedTime * 4.8) * 0.06 + 0.1
            mascotGroup.rotation.z = Math.sin(elapsedTime * 4.8) * 0.09
            targetScaleX = 1 + Math.sin(elapsedTime * 4.8) * 0.04
            targetScaleY = 1 - Math.sin(elapsedTime * 4.8) * 0.02
            break
          case 'jump':
            // Jump vertical force
            const jumpProgress = Math.sin(elapsedTime * 6.5)
            mascotGroup.position.y = Math.max(0, jumpProgress) * 0.65 + 0.1
            if (jumpProgress < 0) {
              targetScaleY = 0.88 // Squash on land
              targetScaleX = 1.08
            } else {
              targetScaleY = 1.08 // Stretch in air
              targetScaleX = 0.94
            }
            break
          case 'walk':
            // High fidelity waddle walk: 3D hip sway, head bobbing, and cute rhythmic bounces
            const walkFreq = 8.5
            const walkCycle = elapsedTime * walkFreq
            
            // 1. Vertical bounce (resembles lift-off and landing steps)
            mascotGroup.position.y = Math.abs(Math.sin(walkCycle)) * 0.16 + 0.1
            
            // 2. Rhythmic rotation roll (side-to-side body sway)
            mascotGroup.rotation.z = Math.sin(walkCycle) * 0.16
            
            // 3. Rhythmic pitch (head bobbing back and forth like a real walk)
            mascotGroup.rotation.x = Math.cos(walkCycle * 2) * 0.05 + (virtualPitch * 0.08)
            
            // 4. Directional turn (slightly angle body in coordinate direction for volumetric depth)
            mascotGroup.rotation.y = Math.sin(walkCycle) * 0.08 + (virtualYaw * 0.12)
            
            // 5. Volumetric squashing sync'd to stepping impact
            targetScaleX = 1 + Math.sin(walkCycle * 2) * 0.05
            targetScaleY = 1 - Math.sin(walkCycle * 2) * 0.04
            break
          case 'wave':
            // Soft float and cute roll
            mascotGroup.position.y = Math.sin(elapsedTime * 2.2) * 0.08 + 0.1
            mascotGroup.rotation.z = Math.sin(elapsedTime * 2.2) * 0.05
            break
          case 'spin':
            // Smooth 3D spin flip
            mascotGroup.rotation.y = elapsedTime * 6.2
            mascotGroup.position.y = Math.sin(elapsedTime * 3.1) * 0.1 + 0.1
            break
        }

        // Apply Spring Physics for Volumetric Squash & Stretch with Substepping for numerical stability
        const substeps = 8
        const subDelta = delta / substeps
        for (let i = 0; i < substeps; i++) {
          const forceX = (targetScaleX - scaleX) * stiffness
          const forceY = (targetScaleY - scaleY) * stiffness
          velX += (forceX - velX * damping) * subDelta
          velY += (forceY - velY * damping) * subDelta
          scaleX += velX * subDelta
          scaleY += velY * subDelta
        }

        // Hard clamping to prevent model flip/distortion (e.g. going negative or blowing up)
        scaleX = Math.max(0.5, Math.min(1.8, scaleX))
        scaleY = Math.max(0.5, Math.min(1.8, scaleY))
        
        // Prevent velocity building up to infinity when clamped
        if (scaleX === 0.5 || scaleX === 1.8) velX = 0
        if (scaleY === 0.5 || scaleY === 1.8) velY = 0

        if (fallbackGroup.visible) {
          fallbackGroup.scale.set(scaleX, scaleY, 1)
        }
        if (loadedModel) {
          // Keep the original normalized scale dynamically and apply spring squash multipliers
          const baseScale = (loadedModel as any).userData.baseScale || 0.015;
          const dScale = (window as any).debugScale ?? 1.0;
          (loadedModel as THREE.Group).scale.set(scaleX * baseScale * dScale, scaleY * baseScale * dScale, baseScale * dScale)

          if (typeof window !== 'undefined') {
            loadedModel.rotation.x = (window as any).debugRotX ?? (Math.PI / 2)
            loadedModel.rotation.y = (window as any).debugRotY ?? 0
            loadedModel.rotation.z = (window as any).debugRotZ ?? Math.PI
            
            const defaultOffsetY = (loadedModel as any).userData.defaultOffsetY ?? 0
            const baseOffsetY = (window as any).debugOffsetY ?? 0.1
            loadedModel.position.y = defaultOffsetY + baseOffsetY
          }
        }

        // Sync Contact Shadow to mascot height
        const heightFactor = Math.max(0, mascotGroup.position.y - 0.1)
        shadowMat.opacity = Math.max(0, 0.45 - heightFactor * 0.5)
        shadowMesh.scale.set(1 + heightFactor * 0.35, 1 + heightFactor * 0.35, 1)

      } else {
        // Dragging state: stretches character physically in the direction of drag
        mascotGroup.rotation.set(0, 0, 0)
        mascotGroup.position.set(0, 0.1, 0)
        
        // Keep a semi-transparent contact shadow during drag for volumetric connection
        shadowMat.opacity = 0.22
        
        // Stretch based on drag offsets
        scaleX = 1.15
        scaleY = 0.92
        if (fallbackGroup.visible) {
          fallbackGroup.scale.set(scaleX, scaleY, 1)
        }
        if (loadedModel) {
          const baseScale = (loadedModel as any).userData.baseScale || 0.015;
          (loadedModel as THREE.Group).scale.set(scaleX * baseScale, scaleY * baseScale, baseScale)
        }
      }

      renderer.render(scene, camera)
    }

    animate()

    // 9. Cleanup
    return () => {
      cancelAnimationFrame(animId)
      renderer.dispose()
    }
  }, [])

  // (searchQuery state is hoisted to top)

  // Track search query to trigger mascot walk & repositioning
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
  }, [searchQuery, matchedShortcuts])

  const MOODS: { mood: MascotMood; bubble: string; duration: number }[] = [
    { mood: 'idle',  bubble: '안녕하세요! 오늘도 파이팅! 🤖',         duration: 3500 },
    { mood: 'dance', bubble: '신나는 하루예요~ 같이 춰요! 💃',          duration: 2800 },
    { mood: 'jump',  bubble: '야호! 창고 데이터 연동 완료! 🎉',         duration: 2200 },
    { mood: 'wave',  bubble: '반갑습니다 대표님! 뭐든지 찾아드려요~ 👋', duration: 3000 },
    { mood: 'spin',  bubble: '빙글빙글~ 어디 가고 싶으세요? 🌀',        duration: 2000 },
  ]

  useEffect(() => {
    if (isDraggingMascot || isSearching) return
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
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDraggingMascot, isSearching])

  const [lockedModule, setLockedModule] = useState<{ id: string; name: string } | null>(null)

  const [greetingMessage, setGreetingMessage] = useState("")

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

  // Prefetch pages for offline capability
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

  // Geolocation and Weather inquiry
  useEffect(() => {
    const fetchWeather = async (lat: number, lon: number, locationName?: string) => {
      setWeatherLoading(true)
      try {
        let finalLocation = locationName || "서울시 중구"
        
        // If locationName is not passed, try to reverse geocode via Nominatim
        if (!locationName) {
          try {
            const geoRes = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&accept-language=ko`, {
              headers: {
                'User-Agent': 'CobilDashboard/1.0 (eorldjq2000@gmail.com)'
              }
            })
            if (geoRes.ok) {
              const geoData = await geoRes.json()
              const addr = geoData.address || {}
              const city = addr.city || addr.town || addr.village || ""
              const borough = addr.borough || addr.suburb || addr.city_district || ""
              const province = addr.province || addr.state || ""
              
              const parts = []
              if (province) parts.push(province.replace(/특별시|광역시|특별자치시|특별자치도/g, "시"))
              if (city && city !== province) parts.push(city)
              if (borough) parts.push(borough)
              
              if (parts.length > 0) {
                finalLocation = parts.join(" ")
              } else {
                finalLocation = geoData.display_name?.split(',')[0] || "현 위치"
              }
            }
          } catch (geoErr) {
            console.error("Reverse geocoding failed, fallback to default name", geoErr)
          }
        }

        const res = await fetch(`/api/finance/weather?lat=${lat}&lon=${lon}`)
        if (res.ok) {
          const data = await res.json()
          setWeather({ temp: data.temp, status: data.status, location: finalLocation })
          
          if (data.status === '비') {
            setMascotBubble(`${finalLocation}에 비가 내리고 있어요! 자재창고 침수 유입을 철저하게 대비해 주세요! ☔`)
          } else if (data.status === '눈') {
            setMascotBubble(`${finalLocation}에 눈이 옵니다! 납품 차량 및 통행로 결빙에 주의하세요! ❄️`)
          } else if (data.status === '흐림') {
            setMascotBubble(`${finalLocation} 하늘이 다소 흐리네요. 오늘 하루도 기운 내세요! ☁️`)
          } else {
            setMascotBubble(`${finalLocation} 날씨가 참 맑습니다! 오늘도 안전하고 활기찬 하루 되세요! ☀️`)
          }
        } else {
          // Failsafe Mock Weather fallback
          const hour = new Date().getHours()
          const temp = hour >= 9 && hour < 18 ? 24 : 18
          setWeather({ temp, status: '맑음', location: finalLocation })
          setMascotBubble(`${finalLocation} 날씨가 참 맑습니다! 오늘도 안전하고 활기찬 하루 되세요! ☀️`)
        }
      } catch (err) {
        console.error("Failed to load KMA weather data", err)
        const hour = new Date().getHours()
        const temp = hour >= 9 && hour < 18 ? 24 : 18
        setWeather({ temp, status: '맑음', location: "서울시 중구" })
        setMascotBubble("날씨가 참 맑습니다! 오늘도 안전하고 활기찬 하루 되세요! ☀️")
      } finally {
        setWeatherLoading(false)
      }
    }

    const tryIpLocation = async () => {
      try {
        // Fetch location details using free IP-API (fallback for desktop browser limitation)
        const ipRes = await fetch('http://ip-api.com/json/?fields=status,city,regionName,lat,lon')
        if (ipRes.ok) {
          const ipData = await ipRes.json()
          if (ipData.status === 'success') {
            const locName = `${ipData.regionName || ''} ${ipData.city || ''}`.trim() || '현 위치'
            fetchWeather(ipData.lat, ipData.lon, locName)
            return
          }
        }
      } catch (ipErr) {
        console.error("IP geolocation failed", ipErr)
      }
      // Ultimate fallback to Seoul
      fetchWeather(37.5665, 126.9780, "서울시 중구")
    }

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          fetchWeather(pos.coords.latitude, pos.coords.longitude)
        },
        () => {
          // Fallback to IP Geolocation if HTML5 Geolocation fails or denied
          tryIpLocation()
        },
        { timeout: 7000 } // Add timeout to not freeze on pending permission
      )
    } else {
      tryIpLocation()
    }
  }, [])

  // Draggable Mascot Spring simulation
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

    // Spring return animation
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
    // Intercept dashboard inner tab changes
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
      // Check subscription
      const activeModules = appUser?.activeModules || {}
      const isActive = activeModules[shortcut.moduleId]?.status === "ACTIVE"
      if (isActive) {
        router.push(shortcut.path)
      } else {
        // Show Locked scale-in Modal ("뿅" 팝업)
        setLockedModule({ id: shortcut.moduleId, name: shortcut.name })
      }
    }
  }

  // Synchronize dashboardTab from URL query params on mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      const tab = params.get('tab')
      if (tab === 'calendar' || tab === 'inventory' || tab === 'ai') {
        setDashboardTab(tab as any)
      }
    }
  }, [])

  // Fetch lists
  useEffect(() => {
    if (!db || !appUser?.company_code) return
    const companyCode = appUser.company_code
    const listsQuery = query(collection(db, "Companies", companyCode, "Inventory_Lists"))
    const unsubscribeLists = onSnapshot(listsQuery, (snapshot) => {
      const fetchedLists = snapshot.docs.map(doc => ({ list_id: doc.id, list_name: doc.data().list_name }))
      fetchedLists.sort((a, b) => a.list_name.localeCompare(b.list_name))
      setLists(fetchedLists)
    }, (error) => {
      console.error("Lists load error:", error)
    })
    return () => unsubscribeLists()
  }, [appUser?.company_code])

  // Fetch all items count for CEO (Avoids collectionGroup index error by querying per list)
  useEffect(() => {
    if (!db || !isCEO || lists.length === 0 || !appUser?.company_code) return
    const companyCode = appUser.company_code
    
    const unsubscribes = lists.map(list => {
      const listItemsQuery = query(collection(db, "Companies", companyCode, "Lists", list.list_id, "Items"))
      return onSnapshot(listItemsQuery, (snapshot) => {
        const items = snapshot.docs.map(doc => ({ item_id: doc.id, list_id: list.list_id, ...doc.data() })) as Item[]
        setListCounts(prev => ({
          ...prev,
          [list.list_id]: snapshot.size
        }))
        setAllItems(prev => {
          const filtered = prev.filter(i => i.list_id !== list.list_id)
          return [...filtered, ...items].sort((a, b) => a.item_name.localeCompare(b.item_name))
        })
      }, (error) => {
        console.error(`Items load error for list ${list.list_id}:`, error)
      })
    })
    
    return () => {
      unsubscribes.forEach(unsub => unsub())
    }
  }, [lists, isCEO, appUser?.company_code])

  // Fetch low stock & expiring items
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
        ;(item as any)._diffDays = diffDays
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

  // CEO Search and Sorting calculations
  const deferredAllItemsSearch = useDeferredValue(allItemsSearch)

  const filteredAllItems = useMemo(() => {
    return allItems.filter(item =>
      item.item_name.toLowerCase().includes(deferredAllItemsSearch.toLowerCase()) ||
      (item.sku_code || "").toLowerCase().includes(deferredAllItemsSearch.toLowerCase())
    )
  }, [allItems, deferredAllItemsSearch])

  const sortedAllItems = useMemo(() => {
    return [...filteredAllItems].sort((a, b) => {
      const getListName = (it: Item) => lists.find(l => l.list_id === it.list_id)?.list_name || "-"
      const getStatus = (it: Item) => {
        const today = new Date(); today.setHours(0,0,0,0)
        const isExpired = it.expiration_date && new Date(it.expiration_date) < today
        const isExpiring = it.expiration_date && !isExpired && Math.ceil((new Date(it.expiration_date).getTime() - today.getTime()) / (1000 * 60 * 60 * 24)) <= 30
        return isExpired ? "만료됨" : (isExpiring ? "임박" : (it.status || "정상"))
      }

      let aVal: any = a.item_name
      let bVal: any = b.item_name
      
      if (sortColumn === "item_name") { aVal = a.item_name; bVal = b.item_name; }
      else if (sortColumn === "sku_code") { aVal = a.sku_code || ""; bVal = b.sku_code || ""; }
      else if (sortColumn === "quantity") { aVal = a.quantity; bVal = b.quantity; }
      else if (sortColumn === "safety_stock") { aVal = a.safety_stock; bVal = b.safety_stock; }
      else if (sortColumn === "list_name") { aVal = getListName(a); bVal = getListName(b); }
      else if (sortColumn === "status") { aVal = getStatus(a); bVal = getStatus(b); }

      if (typeof aVal === "number" && typeof bVal === "number") {
        return sortDirection === "asc" ? aVal - bVal : bVal - aVal
      }
      return sortDirection === "asc"
        ? String(aVal).localeCompare(String(bVal))
        : String(bVal).localeCompare(String(aVal))
    })
  }, [filteredAllItems, sortColumn, sortDirection, lists])

  const paginatedItems = useMemo(() => {
    return sortedAllItems.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)
  }, [sortedAllItems, currentPage])

  const totalPages = Math.max(1, Math.ceil(sortedAllItems.length / itemsPerPage))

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

  const handleDownloadBackup = async () => {
    if (!db || !appUser?.company_code) return
    setIsDownloading(true)
    try {
      if (!(window as any).ExcelJS) {
        toast.loading("고급 엑셀 엔진을 불러오는 중입니다...", { id: "excel-load" })
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement("script")
          script.src = "https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.3.0/exceljs.min.js"
          script.onload = () => resolve()
          script.onerror = () => reject(new Error("엑셀 엔진 로드 실패"))
          document.head.appendChild(script)
        })
        toast.dismiss("excel-load")
      }

      const ExcelJS = (window as any).ExcelJS
      if (!ExcelJS) throw new Error("ExcelJS 라이브러리를 찾을 수 없습니다.")

      const workbook = new ExcelJS.Workbook()
      let hasData = false
      
      const companyCode = appUser.company_code
      for (let i = 0; i < lists.length; i++) {
        const list = lists[i]
        const q = query(collection(db, "Companies", companyCode, "Lists", list.list_id, "Items"))
        const snapshot = await getDocs(q)
        const listItems: any[] = []
        
        const safeNum = (val: any) => {
          if (typeof val === 'string' && val.trim() !== '') {
            const num = Number(val)
            if (!isNaN(num) && String(num) === val.trim()) return num
          }
          return val || ""
        }
        
        snapshot.forEach(doc => {
          const data = doc.data()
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
          ])
        })

        let safeName = list.list_name.replace(/[\[\]\*\\\?\/\:]/g, "").substring(0, 31)
        if (!safeName) safeName = `Sheet${i + 1}`

        const worksheet = workbook.addWorksheet(safeName)

        if (listItems.length > 0) {
          hasData = true
          const headerRow = worksheet.addRow(['품명', '바코드/SKU', '분류', '단위', '재고수량', '입고단가', '상태', '유통기한', '등록일', '최근수정일', '담당자'])
          headerRow.eachCell((cell) => {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4F81BD' } }
            cell.font = { color: { argb: 'FFFFFFFF' }, bold: true }
            cell.alignment = { vertical: 'middle', horizontal: 'center' }
          })
          worksheet.addRows(listItems)
          worksheet.eachRow((row, rowNumber) => {
            if (rowNumber > 1) {
              row.eachCell((cell) => { cell.alignment = { vertical: 'middle', horizontal: 'left' } })
            }
          })
          worksheet.autoFilter = `A1:K${listItems.length + 1}`
          worksheet.columns = [
            { width: 25 }, { width: 15 }, { width: 12 }, { width: 8 }, { width: 10 }, 
            { width: 12 }, { width: 10 }, { width: 15 }, { width: 20 }, { width: 20 }, { width: 15 }
          ]
        } else {
          worksheet.addRow(["이 창고에는 재고 데이터가 없습니다."])
          worksheet.columns = [{ width: 40 }]
        }
      }

      if (!hasData && workbook.worksheets.length === 0) {
        toast.error("다운로드할 창고가 없습니다.")
        setIsDownloading(false)
        return
      }

      const buffer = await workbook.xlsx.writeBuffer()
      const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
      const url = window.URL.createObjectURL(blob)
      const anchor = document.createElement("a")
      anchor.href = url
      anchor.download = `재고데이터_창고별백업_${new Date().toISOString().slice(0, 10)}.xlsx`
      anchor.click()
      window.URL.revokeObjectURL(url)
      toast.success("전체 재고 데이터가 성공적으로 다운로드되었습니다.")
    } catch (e) {
      console.error(e)
      toast.error("데이터 백업 다운로드 중 오류가 발생했습니다.")
    } finally {
      setIsDownloading(false)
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
                if (auth) auth.signOut()
                window.location.href = '/login'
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
    )
  }

  return (
    <main className="p-4 md:p-6 w-full max-w-none min-h-[calc(100vh-32px)] flex flex-col space-y-6 select-none">
      {/* Weather animations inject directly */}
      <style dangerouslySetInnerHTML={{__html: `
        @keyframes rainFall {
          0% { transform: translateY(-100px); }
          100% { transform: translateY(600px); }
        }
        @keyframes snowFall {
          0% { transform: translateY(-20px) rotate(0deg); }
          100% { transform: translateY(600px) rotate(360deg); }
        }
        @keyframes mistDrift {
          0% { transform: translateX(-150px) translateY(50px); }
          50% { transform: translateX(350px) translateY(20px); }
          100% { transform: translateX(-150px) translateY(50px); }
        }
        @keyframes mascotIdle {
          0%   { transform: translateY(0px)   scale(1)    rotate(0deg); }
          30%  { transform: translateY(-8px)  scale(1.03) rotate(-1deg); }
          60%  { transform: translateY(-12px) scale(1.04) rotate(1deg); }
          100% { transform: translateY(0px)   scale(1)    rotate(0deg); }
        }
        @keyframes mascotDance {
          0%   { transform: translateY(0)    rotate(0deg)   scaleX(1);    }
          12%  { transform: translateY(-5px)  rotate(-9deg)  scaleX(0.94); }
          28%  { transform: translateY(-2px)  rotate(9deg)   scaleX(1.06); }
          44%  { transform: translateY(-7px)  rotate(-7deg)  scaleX(0.96); }
          60%  { transform: translateY(-3px)  rotate(7deg)   scaleX(1.04); }
          76%  { transform: translateY(-8px)  rotate(-5deg)  scaleX(0.97); }
          90%  { transform: translateY(-2px)  rotate(5deg)   scaleX(1.03); }
          100% { transform: translateY(0)    rotate(0deg)   scaleX(1);    }
        }
        @keyframes mascotJump {
          0%   { transform: translateY(0)     scaleY(1)    scaleX(1);   }
          10%  { transform: translateY(4px)   scaleY(0.88) scaleX(1.12);}
          30%  { transform: translateY(-45px) scaleY(1.08) scaleX(0.93);}
          50%  { transform: translateY(-60px) scaleY(1.05) scaleX(0.96);}
          70%  { transform: translateY(-40px) scaleY(1.08) scaleX(0.93);}
          85%  { transform: translateY(4px)   scaleY(0.88) scaleX(1.12);}
          95%  { transform: translateY(-6px)  scaleY(1.02) scaleX(0.99);}
          100% { transform: translateY(0)     scaleY(1)    scaleX(1);   }
        }
        @keyframes mascotWave {
          0%   { transform: rotate(0deg)   translateY(0);    }
          18%  { transform: rotate(-7deg)  translateY(-4px); }
          36%  { transform: rotate(12deg)  translateY(-2px); }
          52%  { transform: rotate(-11deg) translateY(-6px); }
          68%  { transform: rotate(13deg)  translateY(-3px); }
          84%  { transform: rotate(-5deg)  translateY(-2px); }
          100% { transform: rotate(0deg)   translateY(0);    }
        }
        @keyframes mascotSpin {
          0%   { transform: rotateY(0deg)   scale(1);   }
          25%  { transform: rotateY(90deg)  scale(1.1); }
          50%  { transform: rotateY(180deg) scale(1);   }
          75%  { transform: rotateY(270deg) scale(1.1); }
          100% { transform: rotateY(360deg) scale(1);   }
        }
        .mascot-idle       { animation: mascotIdle  2.5s ease-in-out infinite; }
        .mascot-dance      { animation: mascotDance 1.3s ease-in-out infinite; }
        .mascot-jump       { animation: mascotJump  0.85s cubic-bezier(0.36,0.07,0.19,0.97) infinite; }
        .mascot-wave       { animation: mascotWave  1.1s ease-in-out infinite; transform-origin: bottom center; }
        .mascot-spin       { animation: mascotSpin  0.95s linear infinite; }
        .mascot-transition { transition: animation 0.3s ease; }

        /* === Eyelid synchronized blinking === */
        @keyframes eyeBlinkOverlay {
          0%, 90%, 100% { transform: scaleY(0); }
          93%            { transform: scaleY(1.15); }
          95%            { transform: scaleY(0); }
          97%            { transform: scaleY(1.15); }
          99%            { transform: scaleY(0); }
        }
        @keyframes shadowPulse {
          0%   { transform: translateX(-50%) scaleX(1);    opacity: 0.25; }
          50%  { transform: translateX(-50%) scaleX(0.75); opacity: 0.12; }
          100% { transform: translateX(-50%) scaleX(1);    opacity: 0.25; }
        }
        .rain-line {
          position: absolute;
          width: 1.5px;
          height: 35px;
          background: linear-gradient(transparent, rgba(59, 130, 246, 0.4));
          animation: rainFall 0.8s linear infinite;
        }
        .snow-dot {
          position: absolute;
          width: 6px;
          height: 6px;
          background: rgba(255, 255, 255, 0.7);
          border-radius: 50%;
          animation: snowFall 3s linear infinite;
        }
        .mist-cloud-layer {
          position: absolute;
          background: radial-gradient(circle, rgba(220, 225, 235, 0.25) 0%, transparent 70%);
          filter: blur(15px);
          border-radius: 50%;
          animation: mistDrift 15s ease-in-out infinite;
        }
      `}} />

      {/* Header controls and Tab Switcher */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white dark:bg-neutral-900 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
        <div className="flex items-center gap-2">
          <Sparkles className="w-6 h-6 text-blue-500 animate-pulse" />
          <h1 className="text-xl font-bold text-neutral-900 dark:text-white">
            {appUser?.company_name || "COBIL"} 대시보드
          </h1>
          {weather && (
            <span className="ml-2 px-3 py-1 bg-blue-50 dark:bg-neutral-800 text-blue-600 dark:text-blue-400 font-bold rounded-full text-xs flex items-center gap-1 shadow-sm border border-blue-100 dark:border-neutral-700">
              <Navigation className="w-3 h-3 text-blue-500 rotate-45" />
              현지 {weather.temp}°C ({weather.status})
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

      {/* ============================================================== */}
      {/* 1. TAB: AI 검색 홈 */}
      {/* ============================================================== */}
      {dashboardTab === 'ai' && (
        <div className="relative w-full flex-1 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-xl overflow-hidden flex flex-col items-center justify-start p-8 pt-16 bg-gradient-to-b from-neutral-50 to-neutral-100 dark:from-neutral-950 dark:to-neutral-900 transition-all duration-300">
          
          {/* Weather Animated Backgrounds */}
          <div className="absolute inset-0 pointer-events-none overflow-hidden z-0">
            {weather?.status === '비' && Array.from({ length: 40 }).map((_, i) => (
              <div 
                key={`rain-${i}`} 
                className="rain-line" 
                style={{
                  left: `${Math.random() * 100}%`,
                  top: `${Math.random() * -50}px`,
                  animationDelay: `${Math.random() * 1.5}s`,
                  animationDuration: `${0.6 + Math.random() * 0.4}s`
                }}
              />
            ))}
            {weather?.status === '눈' && Array.from({ length: 45 }).map((_, i) => (
              <div 
                key={`snow-${i}`} 
                className="snow-dot" 
                style={{
                  left: `${Math.random() * 100}%`,
                  top: `${Math.random() * -30}px`,
                  animationDelay: `${Math.random() * 3}s`,
                  animationDuration: `${2.5 + Math.random() * 1.5}s`,
                  transform: `scale(${0.5 + Math.random()})`
                }}
              />
            ))}
            {weather?.status === '흐림' && Array.from({ length: 6 }).map((_, i) => (
              <div 
                key={`mist-${i}`} 
                className="mist-cloud-layer" 
                style={{
                  left: `${Math.random() * 80}%`,
                  top: `${Math.random() * 80}%`,
                  width: `${180 + Math.random() * 220}px`,
                  height: `${120 + Math.random() * 120}px`,
                  animationDelay: `${i * 2.5}s`
                }}
              />
            ))}
            {weather?.status === '맑음' && (
              <div className="absolute top-10 right-10 w-64 h-64 bg-orange-200/20 dark:bg-orange-500/5 rounded-full filter blur-3xl animate-pulse" />
            )}
          </div>

          {/* Group Content Stack in vertical center */}
          <div className="w-full max-w-4xl flex flex-col items-center justify-center space-y-3 z-10">
            {/* Weather status line */}
            {weather && (
              <div className="absolute top-6 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 bg-white/60 dark:bg-neutral-900/60 backdrop-blur-md px-4 py-2 rounded-full border border-neutral-200/50 dark:border-neutral-800 text-xs font-bold text-neutral-800 dark:text-neutral-200 shadow-sm animate-in fade-in">
                {weather.status === '비' && <CloudRain className="w-4 h-4 text-blue-500 animate-bounce" />}
                {weather.status === '눈' && <CloudSnow className="w-4 h-4 text-sky-400 animate-spin" style={{ animationDuration: '6s' }} />}
                {weather.status === '흐림' && <Cloud className="w-4 h-4 text-neutral-400 animate-pulse" />}
                {weather.status === '맑음' && <Sun className="w-4 h-4 text-orange-500 animate-spin" style={{ animationDuration: '10s' }} />}
                <span>{weather.location || "서울시 중구"} • {weather.status} {weather.temp}°C</span>
              </div>
            )}

            {/* Title */}
            <div className="text-center space-y-2">
              <h2 className="text-2xl font-black text-neutral-800 dark:text-white flex items-center justify-center gap-2">
                무엇이든 검색해 보세요
              </h2>
              <p className="text-xs text-neutral-400 dark:text-neutral-500">
                창고 지점, 자재 목록, 인사/회계 사이드바 메뉴 등 코빌원의 모든 위치로 이동할 수 있습니다.
              </p>
            </div>

            {/* Draggable Mascot and Rubber Band Speech bubble with dynamic walk-repositioning */}
            <div className={`relative flex flex-col items-center justify-center w-full max-w-md mt-1 -mb-[72px] transition-all duration-[1300ms] ease-in-out z-20 ${
              isSearching 
                ? "translate-y-[320px] translate-x-0 scale-90" 
                : "translate-x-0 translate-y-0"
            }`}>
              
              {/* Rubber Band SVG centered dynamically */}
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

              {/* Draggable Mascot Container — moves bubble & mascot together */}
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
                {/* Speech bubble tightly attached above character */}
                <div className="relative -mb-4 bg-white dark:bg-neutral-800 px-4 py-2.5 rounded-2xl shadow-lg text-xs font-bold text-neutral-800 dark:text-neutral-100 border border-neutral-100 dark:border-neutral-700 text-center leading-snug max-w-[340px] select-none pointer-events-none whitespace-normal break-keep transition-all duration-300">
                  {mascotBubble}
                  {/* Speech bubble tail pointing down toward mascot */}
                  <div className="absolute -bottom-[7px] left-1/2 -translate-x-1/2 w-3 h-3 bg-white dark:bg-neutral-800 border-r border-b border-neutral-100 dark:border-neutral-700 rotate-45" />
                </div>

                {/* ===== Original 3D Mascot Image with Synchronized Eye-Blinking Overlay ===== */}
                {/* ===== Real-Time WebGL 3D Mascot Canvas (Three.js Engine) ===== */}
                <canvas
                  ref={mascotCanvasRef}
                  width={150}
                  height={150}
                  data-mood={mascotMood}
                  data-dragging={isDraggingMascot ? 'true' : 'false'}
                  className="select-none pointer-events-none cursor-grab active:cursor-grabbing"
                  style={{ display: 'block', outline: 'none' }}
                />
              </div>
            </div>

            {/* ChatGPT/Gemini Style Search Bar */}
            <div className="w-full max-w-4xl space-y-2.5">
              <div className="relative bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-lg p-2.5 flex items-center gap-3 focus-within:ring-2 focus-within:ring-blue-500/50 transition-all">
                {/* File Attachment Button */}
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
                  className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-850 rounded-xl transition-colors shrink-0 text-neutral-500 hover:text-neutral-700"
                  title="파일 첨부"
                >
                  <Paperclip className="w-5.5 h-5.5" />
                </button>

                {/* Search Input */}
                <input 
                  type="text" 
                  placeholder="지점명, 자재 창고명, 메뉴이름(회계/BOM/급여 등)을 입력하세요..." 
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="flex-1 bg-transparent p-2 text-sm text-neutral-850 dark:text-neutral-100 focus:outline-none"
                />

                {/* Cancel Button */}
                {searchQuery.trim() !== "" && (
                  <button 
                    onClick={() => setSearchQuery("")}
                    className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-850 rounded-xl transition-colors shrink-0 text-neutral-400 hover:text-neutral-600"
                    title="지우기"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}

                {/* Search execution button */}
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

              {/* Search Suggestions & Shortcuts */}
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
                          <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200 truncate block">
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
                  {(() => {
                    if (!searchQuery.trim()) return null;
                    const queryLower = searchQuery.toLowerCase().trim();
                    const hasRealMatch = allShortcuts.some(s => 
                      s.name.toLowerCase().includes(queryLower) || 
                      s.desc.toLowerCase().includes(queryLower) || 
                      (s.keywords && s.keywords.some(k => k.toLowerCase().includes(queryLower)))
                    );
                    
                    if (!hasRealMatch) {
                      return (
                        <p className="text-xs text-red-500/80 dark:text-red-400/80 text-center col-span-3 py-1.5 font-bold">
                          일치하는 직접 검색 결과가 없습니다. 연관 추천 메뉴를 대신 띄워 드릴게요!
                        </p>
                      );
                    }
                    return null;
                  })()}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 2. TAB: 일정 및 캘린더 */}
      {/* ============================================================== */}
      {dashboardTab === 'calendar' && (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 shadow-sm animate-in fade-in duration-300">
          <DashboardCalendar />
        </div>
      )}

      {/* ============================================================== */}
      {/* 3. TAB: 재고 대시보드 (기존 내용 전체 보존) */}
      {/* ============================================================== */}
      {dashboardTab === 'inventory' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          
          {/* Greeting Box for CEO */}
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

          {/* CEO Statistics and Pie Chart */}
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
                    <span className="text-2xl font-black text-neutral-850 dark:text-white">{lists.length}개</span>
                  </div>
                  <div className="bg-neutral-50 dark:bg-neutral-950 p-4 rounded-xl border border-neutral-200/50 dark:border-neutral-850">
                    <span className="text-xs text-neutral-400 block mb-1">총 자재 종류</span>
                    <span className="text-2xl font-black text-neutral-850 dark:text-white">{allItems.length}종</span>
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
                    
                    if (isExpired) {
                      expiredCount++
                    } else if (isLow && isExpiring) {
                      overlapCount++
                    } else if (isLow) {
                      lowOnlyCount++
                    } else if (isExpiring) {
                      expOnlyCount++
                    } else {
                      normalCount++
                    }
                  })

                  const chartData = [
                    { name: '정상 재고', value: normalCount, color: '#3b82f6' },
                    { name: '재고 부족 (정상 유통기한)', value: lowOnlyCount, color: '#f97316' },
                    { name: '유통기한 임박 (정상 수량)', value: expOnlyCount, color: '#ef4444' },
                    { name: '부족 및 임박', value: overlapCount, color: '#9333ea' },
                    { name: '유통기한 만료', value: expiredCount, color: '#374151' },
                  ]

                  return <DashboardPieChart data={chartData} total={allItems.length} />
                })()}
              </div>
            </section>
          )}

          {/* CEO Real-time All Items Table */}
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
                      className="px-3 py-1.5 text-xs font-bold border border-neutral-200 dark:border-neutral-700 rounded-md bg-white dark:bg-neutral-850 text-neutral-705 dark:text-neutral-300 disabled:opacity-50 hover:bg-neutral-50"
                    >
                      이전
                    </button>
                    <span className="text-xs font-bold text-neutral-900 dark:text-white px-2">
                      {currentPage} / {totalPages}
                    </span>
                    <button
                      onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                      disabled={currentPage === totalPages}
                      className="px-3 py-1.5 text-xs font-bold border border-neutral-200 dark:border-neutral-700 rounded-md bg-white dark:bg-neutral-850 text-neutral-705 dark:text-neutral-300 disabled:opacity-50 hover:bg-neutral-50"
                    >
                      다음
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Alert Widgets Container (For Staff & General overview) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Low Stock Alert Widget */}
            {lowStockItems.length > 0 ? (
              <section className="animate-in fade-in slide-in-from-bottom-4 duration-500">
                <div className="bg-orange-50/50 dark:bg-orange-950/20 border border-orange-200/60 dark:border-orange-900/40 rounded-2xl p-6 shadow-sm relative overflow-hidden h-full">
                  <div className="absolute top-0 left-0 w-1 h-full bg-orange-500"></div>
                  <div className="flex items-center gap-3 mb-4">
                    <div className="p-2 bg-orange-100 dark:bg-orange-900/50 rounded-full">
                      <AlertTriangle className="w-6 h-6 text-orange-600 dark:text-orange-400" />
                    </div>
                    <h2 className="text-lg font-black text-orange-800 dark:text-orange-300">
                      재고 부족 알림
                    </h2>
                    <span className="ml-auto px-3 py-1 bg-orange-600 text-white text-xs font-bold rounded-full shadow-sm">
                      총 {lowStockItems.length}개
                    </span>
                  </div>
                  
                  <div className="flex flex-col gap-3 max-h-[380px] overflow-y-auto pr-2 custom-scrollbar">
                    {lowStockItems.map((item) => {
                      const locationName = lists.find(l => l.list_id === item.list_id)?.list_name || "알 수 없는 창고"
                      const maxStock = item.max_stock || Math.max(item.safety_stock * 2, item.quantity + 10)
                      const percent = Math.min(100, Math.max(0, (item.quantity / maxStock) * 100))
                      
                      return (
                        <div key={item.item_id} className="bg-white dark:bg-neutral-900 p-4 rounded-xl border border-orange-100 dark:border-orange-900/20 flex justify-between items-center shrink-0">
                          <div className="min-w-0 flex-1">
                            <h3 className="font-bold text-neutral-850 dark:text-neutral-200 truncate text-base">{item.item_name}</h3>
                            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5 flex items-center gap-2 truncate">
                              <span className="bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-400 px-2 py-0.5 rounded font-bold">
                                {locationName}
                              </span>
                              <span className="font-medium">안전재고: {item.safety_stock}</span>
                            </p>
                            <div className="mt-2 flex items-baseline gap-2">
                              <span className="text-base font-black text-orange-600 dark:text-orange-400">
                                {Math.max(0, item.safety_stock - item.quantity)}<span className="text-xs font-bold ml-0.5">{item.unit} 부족</span>
                              </span>
                              <span className="text-xs font-medium text-neutral-400 dark:text-neutral-500">(현재 {item.quantity}{item.unit})</span>
                            </div>
                          </div>
                          
                          {/* Circular Progress */}
                          <div className="shrink-0 relative w-14 h-14 ml-4 flex items-center justify-center">
                            <svg className="w-14 h-14 transform -rotate-90">
                              <circle className="text-neutral-200 dark:text-neutral-800" strokeWidth="4.5" stroke="currentColor" fill="transparent" r="24" cx="28" cy="28" />
                              <circle className="text-orange-500 dark:text-orange-400 transition-all duration-1000" strokeWidth="4.5" strokeDasharray={2 * Math.PI * 24} strokeDashoffset={2 * Math.PI * 24 - (percent / 100) * (2 * Math.PI * 24)} strokeLinecap="round" stroke="currentColor" fill="transparent" r="24" cx="28" cy="28" />
                            </svg>
                            <div className="absolute inset-0 flex items-center justify-center">
                              <span className="text-[10px] font-black text-orange-600 dark:text-orange-400">{Math.round(percent)}%</span>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </section>
            ) : (
              <section className="flex flex-col items-center justify-center p-8 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl h-full min-h-[220px]">
                <Package className="w-12 h-12 text-neutral-300 dark:text-neutral-600 mb-3" />
                <h3 className="text-base font-bold text-neutral-600 dark:text-neutral-400">부족한 자재 없음</h3>
              </section>
            )}

            {/* Expiring Alert Widget */}
            {expiringItems.length > 0 ? (
              <section className="animate-in fade-in slide-in-from-bottom-4 duration-500 delay-100">
                <div className="bg-red-50/50 dark:bg-red-950/20 border border-red-200/60 dark:border-red-900/40 rounded-2xl p-6 shadow-sm relative overflow-hidden h-full">
                  <div className="absolute top-0 left-0 w-1 h-full bg-red-500"></div>
                  <div className="flex items-center gap-3 mb-4">
                    <div className="p-2 bg-red-100 dark:bg-red-900/50 rounded-full">
                      <AlertTriangle className="w-6 h-6 text-red-600 dark:text-red-400" />
                    </div>
                    <h2 className="text-lg font-black text-red-800 dark:text-red-300">
                      유통기한 임박/만료
                    </h2>
                    <span className="ml-auto px-3 py-1 bg-red-600 text-white text-xs font-bold rounded-full shadow-sm">
                      총 {expiringItems.length}개
                    </span>
                  </div>
                  <div className="flex flex-col gap-3 max-h-[380px] overflow-y-auto pr-2 custom-scrollbar">
                    {expiringItems.map((item) => {
                      const locationName = lists.find(l => l.list_id === item.list_id)?.list_name || "알 수 없는 창고"
                      const diffDays = (item as any)._diffDays
                      const isExpired = diffDays < 0
                      const riskPercent = isExpired ? 100 : Math.max(0, Math.min(100, ((30 - diffDays) / 30) * 100))
                      
                      return (
                        <div key={item.item_id} className="bg-white dark:bg-neutral-900 p-4 rounded-xl border border-red-100 dark:border-red-900/20 flex justify-between items-center shrink-0">
                          <div className="min-w-0 flex-1">
                            <h3 className="font-bold text-neutral-850 dark:text-neutral-200 truncate text-base">{item.item_name}</h3>
                            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5 flex items-center gap-2 truncate">
                              <span className="bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400 px-2 py-0.5 rounded font-bold">
                                {locationName}
                              </span>
                              <span className="font-medium">재고: {item.quantity}{item.unit}</span>
                            </p>
                            <div className="mt-2 flex items-baseline gap-2">
                              <span className={`text-base font-black ${isExpired ? 'text-red-600 dark:text-red-400' : 'text-yellow-600 dark:text-yellow-400'}`}>
                                {isExpired ? '만료됨' : `D-${diffDays}`}
                              </span>
                              <span className="text-xs font-medium text-neutral-450">({item.expiration_date})</span>
                            </div>
                          </div>
                          
                          {/* Circular Progress for Expiration */}
                          <div className="shrink-0 relative w-14 h-14 ml-4 flex items-center justify-center">
                            <svg className="w-14 h-14 transform -rotate-90">
                              <circle className="text-neutral-200 dark:text-neutral-800" strokeWidth="4.5" stroke="currentColor" fill="transparent" r="24" cx="28" cy="28" />
                              <circle className={`${isExpired ? 'text-red-500 dark:text-red-400' : 'text-yellow-500 dark:text-yellow-455'} transition-all duration-1000`} strokeWidth="4.5" strokeDasharray={2 * Math.PI * 24} strokeDashoffset={2 * Math.PI * 24 - (riskPercent / 100) * (2 * Math.PI * 24)} strokeLinecap="round" stroke="currentColor" fill="transparent" r="24" cx="28" cy="28" />
                            </svg>
                            <div className="absolute inset-0 flex items-center justify-center">
                              <span className={`text-[10px] font-black ${isExpired ? 'text-red-600 dark:text-red-400' : 'text-yellow-600 dark:text-yellow-400'}`}>{Math.round(riskPercent)}%</span>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </section>
            ) : (
              <section className="flex flex-col items-center justify-center p-8 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl h-full min-h-[220px]">
                <ShieldAlert className="w-12 h-12 text-neutral-300 dark:text-neutral-600 mb-3" />
                <h3 className="text-base font-bold text-neutral-600 dark:text-neutral-400">유통기한 위험 없음</h3>
              </section>
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 4. MODALS & POPUPS */}
      {/* ============================================================== */}

      {/* Locked Module Popup (뿅! scale-in 팝업) */}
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
                className="flex-1 py-2.5 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-50 dark:hover:bg-neutral-750 text-neutral-700 dark:text-neutral-350 font-bold rounded-xl text-xs transition-colors"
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
                  className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-blue-500 transition-colors font-bold text-neutral-800 dark:text-neutral-100"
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
