import React from 'react'
import PwaInstallSection from "@/components/settings/PwaInstallSection"
import GestureSettingsSection from "@/components/settings/GestureSettingsSection"

interface DeviceTabContentProps {
  isInstallModalOpen: boolean
  setIsInstallModalOpen: (val: boolean) => void
  handleInstallClick: () => void
  swipeSensitivity: string
  handleSaveSwipeSensitivity: (val: string) => void
  enableScrollSnap: boolean
  handleToggleScrollSnap: (val: boolean) => void
}

export function DeviceTabContent({
  isInstallModalOpen,
  setIsInstallModalOpen,
  handleInstallClick,
  swipeSensitivity,
  handleSaveSwipeSensitivity,
  enableScrollSnap,
  handleToggleScrollSnap
}: DeviceTabContentProps) {
  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      <PwaInstallSection
        isInstallModalOpen={isInstallModalOpen}
        setIsInstallModalOpen={setIsInstallModalOpen}
        handleInstallClick={handleInstallClick}
      />
      <div className="block md:hidden">
        <GestureSettingsSection
          swipeSensitivity={swipeSensitivity}
          handleSaveSwipeSensitivity={handleSaveSwipeSensitivity}
          enableScrollSnap={enableScrollSnap}
          handleToggleScrollSnap={handleToggleScrollSnap}
        />
      </div>
    </div>
  )
}
