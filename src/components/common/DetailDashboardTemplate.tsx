import React from "react"

interface DetailDashboardTemplateProps {
  id: string
  children: React.ReactNode
}

export default function DetailDashboardTemplate({ id, children }: DetailDashboardTemplateProps) {
  return (
    <section
      id={id}
      className="w-full flex flex-col p-4 md:p-6 overflow-y-auto custom-scrollbar"
      style={{
        // 1. Dynamic viewport height to prevent cutoff from mobile address bars
        height: "100dvh",
        // 2. Lock scrolling precisely to the start of this section
        scrollSnapAlign: "start",
        // 3. Force scroll to stop at this element instead of skipping past it
        scrollSnapStop: "always",
      }}
    >
      <div className="flex-1 w-full max-w-3xl mx-auto flex flex-col gap-4">
        {children}
        {/* Spacer for bottom scroll padding */}
        <div className="h-[200px] shrink-0 w-full" />
      </div>
    </section>
  )
}
