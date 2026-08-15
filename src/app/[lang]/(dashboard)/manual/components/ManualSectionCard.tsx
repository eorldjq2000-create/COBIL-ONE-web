'use client'

import React from 'react'
import { ChevronDown, ChevronUp, ChevronRight } from 'lucide-react'
import { ManualSection } from '../manualData'

interface ManualSectionCardProps {
  section: ManualSection
  isOpen: boolean
  openItem: string | null
  onToggleSection: (id: string) => void
  onToggleItem: (key: string) => void
  t: (key: string) => string
}

export function ManualSectionCard({
  section,
  isOpen,
  openItem,
  onToggleSection,
  onToggleItem,
  t
}: ManualSectionCardProps) {
  const SectionIcon = section.icon

  return (
    <div className="rounded-2xl border border-gray-200 dark:border-neutral-800 overflow-hidden bg-white dark:bg-neutral-900 shadow-sm">
      <button
        onClick={() => onToggleSection(section.id)}
        className="w-full flex items-center gap-3 px-5 py-4 hover:bg-gray-50 dark:hover:bg-neutral-800/50 transition-colors"
      >
        <span className={`p-2 rounded-lg ${section.color}`}>
          <SectionIcon className="w-4 h-4" />
        </span>
        <span className="flex-1 text-left font-bold text-gray-900 dark:text-white text-sm">
          {section.title}
        </span>
        <span className="text-xs text-gray-400 mr-2">{section.items.length}{t('개 항목')}</span>
        {isOpen
          ? <ChevronUp className="w-4 h-4 text-gray-400 shrink-0" />
          : <ChevronDown className="w-4 h-4 text-gray-400 shrink-0" />}
      </button>

      {isOpen && (
        <div className="border-t border-gray-100 dark:border-neutral-800 divide-y divide-gray-100 dark:divide-neutral-800">
          {section.items.map((item, idx) => {
            const itemKey = `${section.id}-${idx}`
            const isItemOpen = openItem === itemKey

            return (
              <div key={itemKey}>
                <button
                  onClick={() => onToggleItem(itemKey)}
                  className="w-full flex items-center gap-3 px-6 py-3 text-left hover:bg-blue-50/50 dark:hover:bg-blue-900/10 transition-colors group"
                >
                  <ChevronRight
                    className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                      isItemOpen ? 'rotate-90 text-blue-500' : 'text-gray-300 group-hover:text-gray-400'
                    }`}
                  />
                  <span className={`text-sm font-medium flex-1 ${
                    isItemOpen ? 'text-blue-600 dark:text-blue-400' : 'text-gray-700 dark:text-gray-300'
                  }`}>
                    {item.title}
                  </span>
                </button>

                {isItemOpen && (
                  <div className="px-6 pb-4 pt-1 bg-gray-50/80 dark:bg-neutral-800/40">
                    <p className="text-sm text-gray-600 dark:text-gray-400 mb-3 leading-relaxed">
                      {item.desc}
                    </p>
                    <ul className="space-y-1.5">
                      {item.points.map((point, pi) => (
                        <li key={pi} className="flex items-start gap-2 text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
                          <span className="mt-1 w-1.5 h-1.5 rounded-full bg-blue-400 shrink-0" />
                          {point}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
