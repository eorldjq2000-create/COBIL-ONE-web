"use client"

import { useState, useEffect } from "react"
import { toast } from "sonner"
import { useTheme } from "next-themes"
import { useAuth } from "@/contexts/AuthContext"

export function useAppPreferences() {
  const { theme, setTheme } = useTheme()
  const { appUser } = useAuth()
  const [copied, setCopied] = useState(false)
  const [swipeSensitivity, setSwipeSensitivity] = useState("medium")
  const [enableScrollSnap, setEnableScrollSnap] = useState(true)
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false)

  useEffect(() => {
    // Load preferences from localStorage on mount
    const savedSensitivity = localStorage.getItem('swipe_sensitivity') || "medium"
    setSwipeSensitivity(savedSensitivity)
    
    const savedScrollSnap = localStorage.getItem('enable_scroll_snap')
    if (savedScrollSnap !== null) {
      setEnableScrollSnap(savedScrollSnap !== 'false')
    }
  }, [])

  const handleCopyCode = () => {
    if (appUser?.company_code) {
      navigator.clipboard.writeText(appUser.company_code)
      setCopied(true)
      toast.success("초대 코드가 복사되었습니다.")
      setTimeout(() => setCopied(false), 2000)
    }
  }

  const handleSaveSwipeSensitivity = (value: string) => {
    setSwipeSensitivity(value)
    if (typeof window !== "undefined") {
      localStorage.setItem("swipe_sensitivity", value)
      window.dispatchEvent(new Event("swipeSensitivityChanged"))
      toast.success("스와이프 감도가 변경되었습니다.")
    }
  }

  const handleToggleScrollSnap = (checked: boolean) => {
    setEnableScrollSnap(checked)
    localStorage.setItem('enable_scroll_snap', checked.toString())
    toast.success(checked ? "숏츠 스크롤 모드가 켜졌습니다." : "숏츠 스크롤 모드가 꺼졌습니다.")
  }

  const handleInstallClick = () => {
    setIsInstallModalOpen(true)
  }

  return {
    theme, setTheme,
    copied, handleCopyCode,
    swipeSensitivity, setSwipeSensitivity, handleSaveSwipeSensitivity,
    enableScrollSnap, handleToggleScrollSnap,
    isInstallModalOpen, setIsInstallModalOpen, handleInstallClick
  }
}
