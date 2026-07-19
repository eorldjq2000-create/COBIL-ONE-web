"use client"

import React, { useEffect, useRef, useState, useMemo } from "react"
import { useRouter, usePathname, useSearchParams } from "next/navigation"

interface SnapScrollContainerProps {
  children: React.ReactNode
  onSnapChange?: (id: string) => void
  initialId?: string
}

export default function SnapScrollContainer({ children, onSnapChange, initialId }: SnapScrollContainerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [activeId, setActiveId] = useState<string | null>(initialId || null)
  const [snapEnabled, setSnapEnabled] = useState(true)
  
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const lastScrollTime = useRef(0)

  // Virtualization: 현재 활성화된 슬라이드와 앞뒤 슬라이드만 렌더링
  const childrenArray = useMemo(() => React.Children.toArray(children), [children])
  
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    // 초기 활성화된 슬라이드로 즉시 스크롤 (Hydration Auto-scroll)
    if (initialId) {
      const targetElement = document.getElementById(initialId)
      if (targetElement) {
        targetElement.scrollIntoView({ behavior: "instant" })
      }
    }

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
        threshold: [0.1, 0.5, 0.9],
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
    if (!container) return

    const handleWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement
      // 내부 스크롤이 가능한 컨텐츠 찾기
      let scrollable = target.closest('.overflow-y-auto, .overflow-auto') as HTMLElement
      
      // 만약 스크롤 타겟이 컨테이너 자신이거나 외부 여백인 경우, 활성화된 슬라이드의 내부 스크롤 영역을 찾아서 연결 (Scroll routing)
      if (!scrollable || scrollable === container) {
        if (activeId) {
          const activeSlide = document.getElementById(activeId)
          if (activeSlide) {
            const innerScrollable = activeSlide.querySelector('.overflow-y-auto, .overflow-auto') as HTMLElement
            if (innerScrollable) {
              scrollable = innerScrollable
              
              const isAtBottom = scrollable.scrollTop + scrollable.clientHeight >= scrollable.scrollHeight - 1
              const isAtTop = scrollable.scrollTop <= 1
              const isScrollingDown = e.deltaY > 0
              const isScrollingUp = e.deltaY < 0

              // 바닥을 뚫고 내려가거나 천장을 뚫고 올라가는 상황이 아니라면, 내부 스크롤을 프로그램적으로 이동시킴
              if (!((isAtBottom && isScrollingDown) || (isAtTop && isScrollingUp))) {
                e.preventDefault() // 바깥 껍데기(SnapContainer)가 스냅되는 것을 방지
                scrollable.scrollTop += e.deltaY
                overscrollAccumulator.current = 0
                return
              }
            }
          }
        }
      }

      if (scrollable && scrollable !== container) {
        const isAtBottom = scrollable.scrollTop + scrollable.clientHeight >= scrollable.scrollHeight - 1
        const isAtTop = scrollable.scrollTop <= 1
        const isScrollingDown = e.deltaY > 0
        const isScrollingUp = e.deltaY < 0

        // 바닥에서 밑으로 내리거나, 천장에서 위로 올릴 때 락을 건다
        if ((isAtBottom && isScrollingDown) || (isAtTop && isScrollingUp)) {
          // Accumulate the wheel delta
          overscrollAccumulator.current += Math.abs(e.deltaY)
          
          if (overscrollTimeout.current) clearTimeout(overscrollTimeout.current)
          overscrollTimeout.current = setTimeout(() => {
            overscrollAccumulator.current = 0
          }, 500)

          // 300px 이상의 스크롤 델타가 누적되어야만 다음 슬라이드로 넘어갈 수 있도록 락(Lock)
          if (overscrollAccumulator.current > 300) {
             // 락 해제: 브라우저 기본 스크롤(Snap) 허용
          } else {
             // 락 유지: 스크롤 이벤트 차단하여 스냅 방지
             e.preventDefault()
          }
        } else {
          overscrollAccumulator.current = 0
        }
      }
    }

    container.addEventListener("wheel", handleWheel, { passive: false })
    return () => container.removeEventListener("wheel", handleWheel)
  }, [activeId])

  return (
    <div
      ref={containerRef}
      className="w-full h-[100dvh] overflow-y-auto no-scrollbar"
      style={{
        scrollSnapType: snapEnabled ? "y mandatory" : "none",
        touchAction: "pan-y",
      }}
    >
      {/* 윈도잉/가상화: 현재 화면과 그 전후 요소만 렌더링 (나머지는 빈 높이 유지) */}
      {childrenArray.map((child: any, index) => {
        const activeIndex = childrenArray.findIndex(
          (c: any) => c.props.id === activeId
        )
        const isVisible =
          activeIndex === -1 || Math.abs(activeIndex - index) <= 1

        if (isVisible) {
          return child
        }

        // 보이지 않는 슬라이드는 스켈레톤(빈 공간)만 렌더링하여 높이와 ID 유지
        return (
          <div
            key={child.props.id || index}
            id={child.props.id}
            className="w-full h-[100dvh] shrink-0"
            style={{ scrollSnapAlign: "start" }}
          />
        )
      })}
    </div>
  )
}
