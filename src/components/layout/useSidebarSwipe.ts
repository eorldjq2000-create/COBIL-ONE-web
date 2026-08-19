"use client"

import React, { useState, useEffect } from "react"
import { getSwipeSensitivityPx } from "@/utils/swipeSensitivity"

interface UseSidebarSwipeProps {
  isSidebarOpen: boolean
  setIsSidebarOpen: (open: boolean) => void
  disabled?: boolean
}

export function useSidebarSwipe({
  isSidebarOpen,
  setIsSidebarOpen,
  disabled = false,
}: UseSidebarSwipeProps) {
  const [sensitivity, setSensitivity] = useState(60)
  const [touchStart, setTouchStart] = useState<{ x: number; y: number } | null>(null)
  const [dragOffset, setDragOffset] = useState<number | null>(null)

  useEffect(() => {
    const loadSensitivity = () => {
      if (typeof window !== "undefined") {
        const saved = localStorage.getItem("swipe_sensitivity") || "medium"
        setSensitivity(getSwipeSensitivityPx(saved))
      }
    }
    loadSensitivity()
    window.addEventListener("swipeSensitivityChanged", loadSensitivity)
    return () => window.removeEventListener("swipeSensitivityChanged", loadSensitivity)
  }, [])

  const handleTouchStart = (e: React.TouchEvent) => {
    if (disabled || (typeof window !== "undefined" && window.innerWidth >= 768)) return
    const touch = e.touches[0]
    if (touch) {
      // 닫혀 있을 때는 화면 좌측 가장자리(28px 이내) 터치만 감지
      if (!isSidebarOpen && touch.clientX > 28) return
      setTouchStart({ x: touch.clientX, y: touch.clientY })
      setDragOffset(0)
    }
  }

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStart || disabled || (typeof window !== "undefined" && window.innerWidth >= 768)) return
    const touch = e.touches[0]
    if (!touch) return

    const diffX = touch.clientX - touchStart.x
    const diffY = touch.clientY - touchStart.y

    if (Math.abs(diffX) > Math.abs(diffY)) {
      if (!isSidebarOpen) {
        const offset = Math.max(0, Math.min(320, diffX))
        setDragOffset(offset)
      } else {
        const offset = Math.max(-320, Math.min(0, diffX))
        setDragOffset(offset)
      }
    }
  }

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStart || disabled || (typeof window !== "undefined" && window.innerWidth >= 768)) return
    const touch = e.changedTouches[0]
    if (touch && dragOffset !== null) {
      const diffX = touch.clientX - touchStart.x
      const diffY = touch.clientY - touchStart.y

      if (Math.abs(diffX) > Math.abs(diffY) && Math.abs(diffX) > sensitivity) {
        if (diffX > 0 && !isSidebarOpen) {
          setIsSidebarOpen(true)
        } else if (diffX < 0 && isSidebarOpen) {
          setIsSidebarOpen(false)
        }
      }
    }
    setTouchStart(null)
    setDragOffset(null)
  }

  return {
    dragOffset,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
  }
}
