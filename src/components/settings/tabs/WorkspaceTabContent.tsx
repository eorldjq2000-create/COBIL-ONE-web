import React from 'react'
import CompanyCodeSection from "@/components/settings/CompanyCodeSection"
import SubscriptionSection from "@/components/settings/SubscriptionSection"

interface WorkspaceTabContentProps {
  appUser: any
  copied: boolean
  handleCopyCode: () => void
  scheduledPlan: any
  router: any
}

export function WorkspaceTabContent({
  appUser,
  copied,
  handleCopyCode,
  scheduledPlan,
  router
}: WorkspaceTabContentProps) {
  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      <CompanyCodeSection
        appUser={appUser}
        copied={copied}
        handleCopyCode={handleCopyCode}
        router={router}
      />
      <SubscriptionSection
        appUser={appUser}
        scheduledPlan={scheduledPlan}
        router={router}
      />
    </div>
  )
}
