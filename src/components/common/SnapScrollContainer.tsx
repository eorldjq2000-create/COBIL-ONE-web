"use client"

import React, { useRef, useState } from "react"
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
  const [isEditing, setIsEditing] = useState(false)

  const { userPrefersSnap, snapEnabled, renderedChildren } = useSnapScrollLogic({
    containerRef,
    children,
    initialId,
    onSnapChange,
  })

  const isSnapDisabledByClass = Boolean(className?.includes("snap-none"))

  return (
    <div
      ref={containerRef}
      className={`w-full overflow-y-auto no-scrollbar ${userPrefersSnap ? "h-[100dvh]" : "h-full"} ${className || ""}`}
      style={{
        scrollSnapType:
          userPrefersSnap && snapEnabled && !isEditing && !isSnapDisabledByClass
            ? "y mandatory"
            : "none",
        touchAction: "pan-y",
        scrollBehavior: "smooth",
        WebkitOverflowScrolling: "touch",
      }}
      onFocusCapture={(e) => {
        // Only trigger for input/textarea elements
        if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT") {
          setIsEditing(true)
        }
      }}
      onBlurCapture={(e) => {
        if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT") {
          setIsEditing(false)
        }
      }}
    >
      {renderedChildren}
    </div>
  )
}
