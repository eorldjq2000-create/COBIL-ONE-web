"use client";

import React from "react"
import { useLanguage } from "@/contexts/LanguageContext";

interface RelationItem {
  id: string
  title: string
  subtitle?: string
  value?: string | number
  type?: "file" | "material" | "link" | "default"
}

interface RelationWidgetProps {
  title?: string
  items: RelationItem[]
  onItemClick?: (item: RelationItem) => void
}

export default function RelationWidget({ title = "연관 항목", items, onItemClick }: RelationWidgetProps) {
    const { t } = useLanguage();
  return (
    <div className="w-full flex flex-col p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-sm transition-opacity duration-300 hover:opacity-95">
      <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 mb-3">{title}</h3>
      
      {/* 
        CRITICAL: 
        1. overflow-y-auto : 내부 스크롤 허용
        2. overscroll-contain : 바닥/천장에 닿아도 부모(SnapScrollContainer)로 스크롤 이벤트가 전파되지 않도록 완벽 격리 (Scroll Jank 방어)
      */}
      <div className="flex flex-col gap-2 max-h-[250px] overflow-y-auto overscroll-contain custom-scrollbar pr-1">
        {items.length === 0 ? (
          <div className="text-sm text-neutral-500 py-4 text-center">{t('연관된 항목이 없습니다.')}</div>
        ) : (
          items.map((item) => (
            <div 
              key={item.id} 
              onClick={() => onItemClick?.(item)}
              className={`flex items-center justify-between p-3 rounded-lg border border-neutral-100 dark:border-neutral-800 transition-colors group ${
                onItemClick ? "hover:bg-neutral-50 dark:hover:bg-neutral-800/50 cursor-pointer" : ""
              }`}
            >
              <div className="flex flex-col gap-0.5 overflow-hidden">
                <span className={`text-sm font-medium text-neutral-900 dark:text-neutral-200 truncate transition-colors ${
                  onItemClick ? "group-hover:text-blue-600 dark:group-hover:text-blue-400" : ""
                }`}>
                  {item.title}
                </span>
                {item.subtitle && (
                  <span className="text-xs text-neutral-500 truncate">{item.subtitle}</span>
                )}
              </div>
              {item.value && (
                <span className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 whitespace-nowrap ml-3">
                  {item.value}
                </span>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  )
}
