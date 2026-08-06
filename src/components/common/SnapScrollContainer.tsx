"use client"

import React, { useEffect, useRef, useState, useMemo } from "react"
import { useRouter, usePathname, useSearchParams } from "next/navigation"

interface SnapScrollContainerProps {
  children: React.ReactNode
  onSnapChange?: (id: string) => void
  initialId?: string
  className?: string
}

export default function SnapScrollContainer({ children, onSnapChange, initialId, className }: SnapScrollContainerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [activeId, setActiveId] = useState<string | null>(initialId || null)
  const [snapEnabled, setSnapEnabled] = useState(true)
  const [userPrefersSnap, setUserPrefersSnap] = useState(true)
  
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const lastScrollTime = useRef(0)

  // Virtualization: 현재 활성화된 슬라이드와 앞뒤 슬라이드만 렌더링
  const childrenArray = useMemo(() => React.Children.toArray(children), [children])

  const activeIndex = useMemo(() => {
    return childrenArray.findIndex(
      (child) => React.isValidElement(child) && (child.props as any)?.id === activeId
    )
  }, [childrenArray, activeId])

  // 활성 슬라이드 기준 앞뒤 1개까지만 실제 콘텐츠 마운트, 나머지는 껍데기(높이/id/스냅정렬만 유지)로 대체
  const renderedChildren = useMemo(() => {
    return childrenArray.map((child, index) => {
      if (!React.isValidElement(child)) return child
      const isNear = activeIndex === -1 || Math.abs(index - activeIndex) <= 1
      if (isNear) return child
      // 원래 section의 id/className/style(h-[100dvh], scrollSnapAlign 등)은 그대로 두고 내부 콘텐츠만 비움
      return React.cloneElement(child, { key: (child as any).key ?? (child.props as any)?.id }, null)
    })
  }, [childrenArray, activeIndex])

  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("enable_scroll_snap")
      setUserPrefersSnap(saved !== "false")

      const handlePrefChange = () => {
        const updated = localStorage.getItem("enable_scroll_snap")
        setUserPrefersSnap(updated !== "false")
      }
      window.addEventListener("scrollSnapChanged", handlePrefChange)
      return () => window.removeEventListener("scrollSnapChanged", handlePrefChange)
    }
  }, [])

  const hasHydrated = useRef(false);

  useEffect(() => {
    if (!initialId) return;
    const targetElement = document.getElementById(initialId)
    if (targetElement) {
      targetElement.scrollIntoView({ behavior: hasHydrated.current ? "smooth" : "instant" })
      setActiveId(initialId)
    }
    hasHydrated.current = true;
  }, [initialId])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const observer = new IntersectionObserver(
      (entries) => {
        let maxRatio = 0
        let targetId = null
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio > maxRatio) {
            maxRatio = entry.intersectionRatio
            targetId = entry.target.id
          }
        })
        if (targetId) {
          setActiveId(targetId)
        }
      },
      {
        root: container,
        threshold: 0.7,
      }
    )

    const childNodes = Array.from(container.children)
    childNodes.forEach((child) => observer.observe(child))

    return () => {
      childNodes.forEach((child) => observer.unobserve(child))
      observer.disconnect()
    }
  }, [initialId, childrenArray.length])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const handleScrollEnd = () => {
      if (activeId) {
        onSnapChange?.(activeId)
        setSnapEnabled(true) // 스크롤 안착 시 스냅 재활성화
      }
    }

    container.addEventListener("scrollend", handleScrollEnd)
    return () => container.removeEventListener("scrollend", handleScrollEnd)
  }, [activeId, onSnapChange])

  const overscrollAccumulator = useRef(0)
  const overscrollTimeout = useRef<NodeJS.Timeout | null>(null)

  // Overscroll Protection (Wheel & Touch)
  useEffect(() => {
    const container = containerRef.current
    if (!container) return // 스크롤 이벤트 핸들러: userPrefersSnap이 꺼져있으면 아예 작동하지 않음
    const handleWheel = (e: WheelEvent) => {
      if (!userPrefersSnap) return // 사용자가 스냅 모드를 껐으면 브라우저 기본 스크롤에 온전히 맡김
      
      const target = e.target as HTMLElement;
      const isScrollingDown = e.deltaY > 0
      const isScrollingUp = e.deltaY < 0

      // 내부 스크롤이 가능한 컨텐츠 찾기 (마우스가 올라간 곳 기준)
      let scrollable = target.closest('.overflow-y-auto, .overflow-auto') as HTMLElement
      
      // 스크롤 타겟이 바깥 껍데기거나 없으면, 현재 활성화된 슬라이드의 내부 스크롤 영역을 강제로 찾음
      if (!scrollable || scrollable === container) {
        if (activeId) {
          const activeSlide = document.getElementById(activeId)
          if (activeSlide) {
            const innerScrollable = activeSlide.querySelector('.overflow-y-auto, .overflow-auto') as HTMLElement
            if (innerScrollable) {
              scrollable = innerScrollable
            }
          }
        }
      }

      if (scrollable && scrollable !== container) {
        const hasOverflow = scrollable.scrollHeight > scrollable.clientHeight + 10;
        if (!hasOverflow) {
          return;
        }

        const isAtBottom = Math.ceil(scrollable.scrollTop + scrollable.clientHeight) >= Math.floor(scrollable.scrollHeight) - 10 // 오차 보정 (서브픽셀 10px 확충)
        const isAtTop = scrollable.scrollTop <= 10

        // 바닥을 뚫고 내려가거나 천장을 뚫고 올라가는 상황이 아니라면, 자연스럽게 내부 스크롤
        if (!((isAtBottom && isScrollingDown) || (isAtTop && isScrollingUp))) {
          // 마우스가 바깥 여백에 있어도 내부를 스크롤시키기 위해 deltaY 만큼 이동
          if (!target.closest('.overflow-y-auto, .overflow-auto') || target.closest('.overflow-y-auto, .overflow-auto') === container) {
            e.preventDefault()
            scrollable.scrollTop += e.deltaY
          }
          overscrollAccumulator.current = 0
          return
        }

        // --- 여기서부터는 바닥(또는 천장)에 닿은 상태에서 더 스크롤하려는 경우 ---
        overscrollAccumulator.current += Math.abs(e.deltaY)
        
        if (overscrollTimeout.current) clearTimeout(overscrollTimeout.current)
        overscrollTimeout.current = setTimeout(() => {
          overscrollAccumulator.current = 0
        }, 300) // 0.3초간 추가 스크롤이 없으면 누적값 초기화 (더 짧게 설정하여 확실하게 멈췄을 때만 리셋)

        // 스크롤 방향에 관계없이 임계치(Threshold) 200으로 고정
        // - 한 번 굴리면 100이 차오르며 대기(바닥에 닿는 느낌), 한 번 더 굴려야 200을 돌파하며 넘어감
        const threshold = 200;

        // 누적 스크롤 델타가 임계치 이상이어야만 락 해제
        if (overscrollAccumulator.current > threshold) {
           // 락 해제: 브라우저 기본 스크롤(Snap)을 허용하여 다음 슬라이드로 넘어가게 함
        } else {
           // 락 유지: 임계치를 넘기 전까지는 스크롤 이벤트를 차단하여 절대 안 넘어가게 막음
           e.preventDefault()
        }
      }
    }

    if (userPrefersSnap) {
      container.addEventListener("wheel", handleWheel, { passive: false })
      return () => container.removeEventListener("wheel", handleWheel)
    }
  }, [activeId, userPrefersSnap])

  const [isEditing, setIsEditing] = useState(false)

  const isSnapDisabledByClass = Boolean(className?.includes('snap-none'))

  return (
    <div
      ref={containerRef}
      className={`w-full overflow-y-auto no-scrollbar ${userPrefersSnap ? 'h-[100dvh]' : 'h-full'} ${className || ''}`}
      style={{
        scrollSnapType: (userPrefersSnap && snapEnabled && !isEditing && !isSnapDisabledByClass) ? "y mandatory" : "none",
        touchAction: "pan-y",
        scrollBehavior: "smooth",
        WebkitOverflowScrolling: "touch",
      }}
      onFocusCapture={(e) => {
        // Only trigger for input/textarea elements
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') {
          setIsEditing(true)
        }
      }}
      onBlurCapture={(e) => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') {
          setIsEditing(false)
        }
      }}
    >
      {renderedChildren}
    </div>
  )
}
