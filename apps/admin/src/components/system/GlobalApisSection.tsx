'use client'

import React from 'react'
import KillSwitchPanel from './KillSwitchPanel'
import CodefSettingsPanel from './CodefSettingsPanel'
import IntegrationLimitsPanel from './IntegrationLimitsPanel'
import ParcelProviderCard from './ParcelProviderCard'
import { EdiRelayCard } from './EdiRelayCard'
import DocAiKeyCard from './DocAiKeyCard'

export default function GlobalApisSection() {
  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <KillSwitchPanel />
      <CodefSettingsPanel />
      <IntegrationLimitsPanel />
      <ParcelProviderCard />
      <EdiRelayCard />
      <DocAiKeyCard />
    </div>
  )
}
