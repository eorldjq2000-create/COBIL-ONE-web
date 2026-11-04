'use client'

import React, { useState } from 'react'
import IntegrationHealthSummary from './IntegrationHealthSummary'
import IntegrationSectionCard from './IntegrationSectionCard'
import type { useIntegrations } from '@/hooks/system/useIntegrations'

interface IntegrationCenterSectionProps {
  integrations: ReturnType<typeof useIntegrations>
}

export default function IntegrationCenterSection({ integrations }: IntegrationCenterSectionProps) {
  const {
    sections,
    healthProviders,
    issueCount,
    loading,
    testingProvider,
    savingSection,
    testProvider,
    updateSection,
  } = integrations

  const sectionKeys = Object.keys(sections)
  const [selectedSection, setSelectedSection] = useState<string>('tax_invoice')

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-24 bg-white/40 dark:bg-neutral-900/40 rounded-2xl"></div>
        <div className="h-96 bg-white/40 dark:bg-neutral-900/40 rounded-2xl"></div>
      </div>
    )
  }

  const activeMeta = sections[selectedSection] || sections[sectionKeys[0]]
  const activeKey = selectedSection in sections ? selectedSection : sectionKeys[0]

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <IntegrationHealthSummary
        issueCount={issueCount}
        healthProviders={healthProviders}
      />

      <div className="flex flex-col lg:flex-row gap-6">
        <aside className="w-full lg:w-60 shrink-0">
          <div className="bg-white/60 dark:bg-neutral-900/60 backdrop-blur-xl p-3 rounded-2xl border border-white/40 dark:border-neutral-700/50 shadow-xs space-y-1">
            <span className="text-[11px] font-bold text-neutral-400 px-3 uppercase tracking-wider block mb-2">
              연동 카테고리 (11대 영역)
            </span>
            {sectionKeys.map((secKey) => {
              const sec = sections[secKey]
              const isSelected = activeKey === secKey
              return (
                <button
                  key={secKey}
                  type="button"
                  onClick={() => setSelectedSection(secKey)}
                  className={`w-full text-left px-3 py-2 rounded-xl text-xs font-medium transition flex items-center justify-between ${
                    isSelected
                      ? 'bg-blue-600 text-white font-bold shadow-xs'
                      : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                  }`}
                >
                  <span className="truncate">{sec.title}</span>
                  <span className="text-[10px] opacity-75">{sec.keys?.length ?? 0}</span>
                </button>
              )
            })}
          </div>
        </aside>

        <div className="flex-1 min-w-0">
          {activeMeta && (
            <IntegrationSectionCard
              sectionKey={activeKey}
              title={activeMeta.title}
              description={activeMeta.description}
              keys={activeMeta.keys || []}
              healthRecord={healthProviders[activeKey]}
              onTest={testProvider}
              onSave={updateSection}
              testing={testingProvider === activeKey}
              saving={savingSection === activeKey}
            />
          )}
        </div>
      </div>
    </div>
  )
}
