"use client"

import React, { useMemo, RefObject } from "react"

interface UseSnapScrollLogicProps {
  containerRef: RefObject<HTMLDivElement | null>
  children: React.ReactNode
  initialId?: string
  onSnapChange?: (id: string) => void
}

/**
 * 스크롤 기반 모듈/탭 전환(Snap Scroll) 영구 폐지:
 * - 마우스 휠·터치 오버스크롤 시 다음 모듈로 강제 점프하거나 URL을 바꾸지 않음
 * - initialId가 주어지면 해당 탭(프레임)만 단독 렌더링하고, 없으면 전체를 일반 흐름으로 렌더링
 */
export function useSnapScrollLogic({
  children,
  initialId,
}: UseSnapScrollLogicProps) {
  const childrenArray = useMemo(() => React.Children.toArray(children), [children])

  const renderedChildren = useMemo(() => {
    if (!initialId) return childrenArray
    const matched = childrenArray.filter((child) => {
      if (!React.isValidElement(child)) return false
      const childId = (child.props as { id?: string })?.id
      return childId === initialId || (typeof childId === "string" && childId.endsWith("-footer"))
    })
    return matched.length > 0 ? matched : childrenArray
  }, [childrenArray, initialId])

  return {
    userPrefersSnap: false,
    snapEnabled: false,
    renderedChildren,
  }
}
