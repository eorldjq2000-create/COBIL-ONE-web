"use client"

import { useTheme } from "next-themes"
import { useAuth } from "@/contexts/AuthContext"
import { useRouter } from "next/navigation"
import { usePricingSettings } from "./usePricingSettings"
import { useCompanyMembershipSettings } from "./useCompanyMembershipSettings"
import { usePasswordSettings } from "./usePasswordSettings"

export function useCobilSettings() {
  const { theme, setTheme } = useTheme()
  const { appUser } = useAuth()
  const router = useRouter()

  const pricing = usePricingSettings(appUser)
  const membership = useCompanyMembershipSettings(appUser)
  const password = usePasswordSettings()

  return {
    theme,
    setTheme,
    appUser,
    router,
    ...pricing,
    ...membership,
    ...password
  }
}
