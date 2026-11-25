"use client"

import { useState } from "react"
import { toast } from "sonner"
import { auth, db } from "@/lib/firebase"
import { isLocalInstallMode } from "@/lib/local/localMode"

export function useProductionPin() {
  // 생산 승인 PIN 관련 상태
  const [pinCurrent, setPinCurrent] = useState("")
  const [pinNew, setPinNew] = useState("")
  const [pinConfirm, setPinConfirm] = useState("")
  const [isChangingPin, setIsChangingPin] = useState(false)

  const handleChangePin = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isLocalInstallMode() || !db) {
      toast.info("로컬 설치형에서는 로그인 계정 비밀번호로 통합 인증합니다.")
      return
    }
    if (pinNew !== pinConfirm) {
      toast.error("새 PIN 번호가 일치하지 않습니다.")
      return
    }
    if (!/^\d{4,6}$/.test(pinNew)) {
      toast.error("PIN은 4~6자리 숫자만 가능합니다.")
      return
    }

    setIsChangingPin(true)
    try {
      const user = auth.currentUser
      if (!user) throw new Error("로그인이 필요합니다.")
      const token = await user.getIdToken()

      const res = await fetch("/api/production/set-pin", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          currentPin: pinCurrent,
          newPin: pinNew
        })
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "PIN 설정 실패")

      toast.success("생산 승인 PIN이 설정되었습니다.")
      setPinCurrent("")
      setPinNew("")
      setPinConfirm("")
    } catch (error: any) {
      console.error(error)
      toast.error(error.message || "PIN 설정에 실패했습니다.")
    } finally {
      setIsChangingPin(false)
    }
  }

  return {
    pinCurrent, setPinCurrent,
    pinNew, setPinNew,
    pinConfirm, setPinConfirm,
    isChangingPin, handleChangePin
  }
}
