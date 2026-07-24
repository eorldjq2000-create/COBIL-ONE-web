"use client"

import React, { useEffect, useRef } from "react"
import { useRouter, usePathname } from "next/navigation"

interface DashboardItem {
  id: string
  path: string
  content: React.ReactNode
}

interface ScmClientWrapperProps {
  targetIndex: number
  items: DashboardItem[]
  children: React.ReactNode
}

export default function ScmClientWrapper({ targetIndex, items, children }: ScmClientWrapperProps) {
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

  // 2. Scrollend 이벤트를 통한 Shallow Routing 동기화 (Layout Thrashing 방지)
  useEffect(() => {
    let scrollTimeout: NodeJS.Timeout

    const handleScroll = () => {
      clearTimeout(scrollTimeout)
      
      // scrollend 폴리필/대안 (스크롤이 멈추고 150ms 후)
      scrollTimeout = setTimeout(() => {
        // 현재 스크롤 위치를 기반으로 활성화된 인덱스 계산
        const currentIndex = Math.round(window.scrollY / window.innerHeight)
        
        if (currentIndex >= 0 && currentIndex < items.length) {
          const targetPath = items[currentIndex].path
          // 현재 주소와 다를 때만 Shallow Replace State 실행
          if (window.location.search !== targetPath.substring(targetPath.indexOf('?')) && window.location.pathname === targetPath.split('?')[0]) {
            // 세부내역 모달 등이 열려있어 URL에 detail 쿼리가 있는 경우, 
            // 스크롤 이벤트로 인해 URL이 초기화되어 모달이 닫히는 현상(SCM 대시보드로 튕김) 방지
            if (window.location.search.includes('detail=')) {
              return;
            }
            
            // Next.js 라우터를 우회하여 브라우저 히스토리만 살짝 변경 (리렌더링 방지)
            window.history.replaceState(null, "", targetPath)
            // 사이드바 등 전역 UI 동기화를 위한 이벤트 브로드캐스트
            window.dispatchEvent(new CustomEvent('snap-route-changed'))
          }
        }
      }, 150)
    }

    window.addEventListener("scroll", handleScroll, { passive: true })
    return () => {
      window.removeEventListener("scroll", handleScroll)
      clearTimeout(scrollTimeout)
    }
  }, [items, pathname])

  return (
    <div ref={containerRef} className="w-full relative">
      {children}
    </div>
  )
}
