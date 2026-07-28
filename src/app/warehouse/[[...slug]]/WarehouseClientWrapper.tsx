"use client"

import React, { useEffect, useRef } from "react"
import { useRouter, usePathname } from "next/navigation"

interface DashboardItem {
  id: string
  path: string
  content: React.ReactNode
}

interface WarehouseClientWrapperProps {
  targetIndex: number
  items: DashboardItem[]
  children: React.ReactNode
}

export default function WarehouseClientWrapper({ targetIndex, items, children }: WarehouseClientWrapperProps) {
  const router = useRouter()
  const pathname = usePathname()
  const isInitialMount = useRef(true)
  const containerRef = useRef<HTMLDivElement>(null)

  // 1. 초기 렌더링 시 타겟 인덱스로 스크롤 이동 (Hydration 직후 1회)
  useEffect(() => {
    if (isInitialMount.current && targetIndex >= 0 && targetIndex < items.length) {
      isInitialMount.current = false
      
      // 약간의 지연을 주어 DOM이 완전히 그려지고 Snap 컨테이너가 준비된 후 이동
      setTimeout(() => {
        window.scrollTo({
          top: targetIndex * window.innerHeight,
          behavior: "smooth"
        })
      }, 100)
    }
  }, [targetIndex, items.length])

  

  return (
    <div ref={containerRef} className="w-full relative">
      {children}
    </div>
  )
}
