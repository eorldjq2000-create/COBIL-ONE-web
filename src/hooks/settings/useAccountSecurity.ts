"use client"

import { useState } from "react"
import { toast } from "sonner"
import { useAuth } from "@/contexts/AuthContext"
import { updatePassword, updateEmail, reauthenticateWithCredential, EmailAuthProvider } from "firebase/auth"
import { auth, db } from "@/lib/firebase"
import { isLocalInstallMode } from "@/lib/local/localMode"
import { changePassword } from "@/lib/v2/auth"
import { doc, updateDoc, deleteDoc, writeBatch } from "firebase/firestore"
import { useRouter } from "next/navigation"

export function useAccountSecurity() {
  const { appUser } = useAuth()
  const router = useRouter()
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [newEmail, setNewEmail] = useState("")
  const [withdrawPassword, setWithdrawPassword] = useState("")
  
  const [isChangingPassword, setIsChangingPassword] = useState(false)
  const [isChangingEmail, setIsChangingEmail] = useState(false)
  const [isWithdrawing, setIsWithdrawing] = useState(false)
  const [isWithdrawModalOpen, setIsWithdrawModalOpen] = useState(false)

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

  const reauthenticate = async (password: string) => {
    const user = auth.currentUser
    if (!user || !user.email) throw new Error("사용자 정보를 찾을 수 없습니다.")
    const credential = EmailAuthProvider.credential(user.email, password)
    await reauthenticateWithCredential(user, credential)
  }

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (newPassword !== confirmPassword) {
      toast.error("새 비밀번호가 일치하지 않습니다.")
      return
    }
    
    setIsChangingPassword(true)
    try {
      if (isLocalInstallMode() || !db) {
        await changePassword(currentPassword, newPassword)
        toast.success("비밀번호가 성공적으로 변경되었습니다.")
        setCurrentPassword("")
        setNewPassword("")
        setConfirmPassword("")
        return
      }
      await reauthenticate(currentPassword)
      const user = auth.currentUser
      if (user) {
        await updatePassword(user, newPassword)
        toast.success("비밀번호가 성공적으로 변경되었습니다.")
        setCurrentPassword("")
        setNewPassword("")
        setConfirmPassword("")
      }
    } catch (error: any) {
      console.error(error)
      if (error.code === 'auth/invalid-credential' || error.code === 'auth/wrong-password') {
        toast.error("현재 비밀번호가 일치하지 않습니다.")
      } else {
        toast.error("비밀번호 변경에 실패했습니다.")
      }
    } finally {
      setIsChangingPassword(false)
    }
  }

  const handleChangeEmail = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isLocalInstallMode() || !db) {
      toast.info("로컬 설치형에서는 관리자 메뉴에서 계정을 새로 초대하여 변경해 주세요.")
      return
    }
    if (!newEmail) return
    
    setIsChangingEmail(true)
    try {
      await reauthenticate(currentPassword) // Required to change email securely
      const user = auth.currentUser
      if (user) {
        await updateEmail(user, newEmail)
        if (appUser?.uid) {
          await updateDoc(doc(db, "Users", appUser.uid), { email: newEmail })
        }
        toast.success("이메일이 성공적으로 변경되었습니다.")
        setNewEmail("")
        setCurrentPassword("")
      }
    } catch (error: any) {
      console.error(error)
      if (error.code === 'auth/invalid-credential' || error.code === 'auth/wrong-password') {
        toast.error("비밀번호가 일치하지 않습니다.")
      } else {
        toast.error("이메일 변경에 실패했습니다.")
      }
    } finally {
      setIsChangingEmail(false)
    }
  }

  const executeWithdraw = async () => {
    if (isLocalInstallMode() || !db) {
      toast.info("로컬 설치형에서는 직원 관리 메뉴에서 계정 비활성화를 진행해 주세요.")
      setIsWithdrawModalOpen(false)
      return
    }
    if (!appUser?.uid || !appUser?.company_code) return
    setIsWithdrawing(true)

    try {
      await reauthenticate(withdrawPassword)
      const user = auth.currentUser
      if (user) {
        // 백엔드 API (Firebase Admin)을 통해 유저 완전 삭제 및 회사 소속 해제 처리
        const response = await fetch('/api/auth/withdraw', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        })

        if (!response.ok) {
          const data = await response.json()
          throw new Error(data.error || '회원 탈퇴 처리 중 오류가 발생했습니다.')
        }

        toast.success("회원 탈퇴가 완료되었습니다.")
        auth.signOut()
        router.push("/login")
      }
    } catch (error: any) {
      console.error(error)
      if (error.code === 'auth/invalid-credential' || error.code === 'auth/wrong-password') {
        toast.error("비밀번호가 일치하지 않습니다.")
      } else {
        toast.error(error.message || "회원 탈퇴 처리에 실패했습니다.")
      }
    } finally {
      setIsWithdrawing(false)
      setIsWithdrawModalOpen(false)
    }
  }

  return {
    currentPassword, setCurrentPassword,
    newPassword, setNewPassword,
    confirmPassword, setConfirmPassword,
    newEmail, setNewEmail,
    withdrawPassword, setWithdrawPassword,
    isChangingPassword, isChangingEmail,
    isWithdrawing, isWithdrawModalOpen, setIsWithdrawModalOpen,
    handleChangePassword, handleChangeEmail, executeWithdraw,
    pinCurrent, setPinCurrent,
    pinNew, setPinNew,
    pinConfirm, setPinConfirm,
    isChangingPin, handleChangePin
  }
}
