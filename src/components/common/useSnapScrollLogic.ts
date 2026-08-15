"use client"

import React, { useEffect, useRef, useState, useMemo, RefObject } from "react"

interface UseSnapScrollLogicProps {
  containerRef: RefObject<HTMLDivElement | null>
  children: React.ReactNode
  initialId?: string
  onSnapChange?: (id: string) => void
}

export function useSnapScrollLogic({
  containerRef,
  children,
  initialId,
  onSnapChange,
}: UseSnapScrollLogicProps) {
  const [activeId, setActiveId] = useState<string | null>(initialId || null)
  const [snapEnabled, setSnapEnabled] = useState(true)
  const [userPrefersSnap, setUserPrefersSnap] = useState(true)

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

  const hasHydrated = useRef(false)

  useEffect(() => {
    if (!initialId) return
    const targetElement = document.getElementById(initialId)
    if (targetElement) {
      targetElement.scrollIntoView({ behavior: hasHydrated.current ? "smooth" : "instant" })
      setActiveId(initialId)
    }
    hasHydrated.current = true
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
  }, [containerRef, initialId, childrenArray.length])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const handleScrollEnd = () => {
      if (activeId) {
        onSnapChange?.(activeId)
        setSnapEnabled(true)
      }
    }

    container.addEventListener("scrollend", handleScrollEnd)
    return () => container.removeEventListener("scrollend", handleScrollEnd)
  }, [containerRef, activeId, onSnapChange])

  const overscrollAccumulator = useRef(0)
  const overscrollTimeout = useRef<NodeJS.Timeout | null>(null)

  // Overscroll Protection (Wheel & Touch)
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const handleWheel = (e: WheelEvent) => {
      if (!userPrefersSnap) return
      
      const target = e.target as HTMLElement
      const isScrollingDown = e.deltaY > 0
      const isScrollingUp = e.deltaY < 0

      let scrollable = target.closest('.overflow-y-auto, .overflow-auto') as HTMLElement
      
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
        const hasOverflow = scrollable.scrollHeight > scrollable.clientHeight + 10
        if (!hasOverflow) {
          return
        }

        const isAtBottom = Math.ceil(scrollable.scrollTop + scrollable.clientHeight) >= Math.floor(scrollable.scrollHeight) - 10
        const isAtTop = scrollable.scrollTop <= 10

        if (!((isAtBottom && isScrollingDown) || (isAtTop && isScrollingUp))) {
          if (!target.closest('.overflow-y-auto, .overflow-auto') || target.closest('.overflow-y-auto, .overflow-auto') === container) {
            e.preventDefault()
            scrollable.scrollTop += e.deltaY
          }
          overscrollAccumulator.current = 0
          return
        }

        overscrollAccumulator.current += Math.abs(e.deltaY)
        
        if (overscrollTimeout.current) clearTimeout(overscrollTimeout.current)
        overscrollTimeout.current = setTimeout(() => {
          overscrollAccumulator.current = 0
        }, 300)

        const threshold = 200

        if (overscrollAccumulator.current > threshold) {
           // 락 해제: 브라우저 기본 스크롤(Snap)을 허용하여 다음 슬라이드로 넘어가게 함
        } else {
           // 락 유지
           e.preventDefault()
        }
      }
    }

    if (userPrefersSnap) {
      container.addEventListener("wheel", handleWheel, { passive: false })
      return () => container.removeEventListener("wheel", handleWheel)
    }
  }, [containerRef, activeId, userPrefersSnap])

  return {
    userPrefersSnap,
    snapEnabled,
    renderedChildren,
  }
}
