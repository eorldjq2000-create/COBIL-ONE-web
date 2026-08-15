import React from 'react'

export interface TabItem {
  id: string
  label: string
}

interface SettingsTabNavProps {
  tabs: TabItem[]
  currentTab: string
  onTabChange: (tabId: string) => void
}

export function SettingsTabNav({ tabs, currentTab, onTabChange }: SettingsTabNavProps) {
  return (
    <div className="md:w-64 flex-shrink-0">
      <div className="flex overflow-x-auto whitespace-nowrap md:flex-col gap-2 pb-2 md:pb-0 scrollbar-hide">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => onTabChange(tab.id)}
            className={`text-left px-4 py-3 rounded-xl transition-all duration-200 font-medium ${
              currentTab === tab.id
                ? "bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400"
                : "text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
    </div>
  )
}
