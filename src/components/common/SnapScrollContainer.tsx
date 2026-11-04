"use client"

import React, { useRef } from "react"
import { useSnapScrollLogic } from "./useSnapScrollLogic"

interface SnapScrollContainerProps {
  children: React.ReactNode
  onSnapChange?: (id: string) => void
  initialId?: string
  className?: string
}

export default function SnapScrollContainer({
  children,
  onSnapChange,
  initialId,
  className,
}: SnapScrollContainerProps) {
  const containerRef = useRef<HTMLDivElement>(null)

  const { renderedChildren } = useSnapScrollLogic({
    containerRef,
    children,
    initialId,
    onSnapChange,
  })

  return (
    <div
      ref={containerRef}
      className={`w-full h-full ${className || ""}`}
    >
      {renderedChildren}
    </div>
  )
}
