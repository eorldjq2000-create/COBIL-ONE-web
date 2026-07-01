"use client"
import StaffManagement from "@/components/StaffManagement"
import { useAuth, RankWeight } from "@/contexts/AuthContext"
import { ShieldAlert } from "lucide-react"

export default function StaffPage() {
  const { appUser } = useAuth()

  if (!appUser) return null;

  const myRankWeight = RankWeight[appUser.rank || "사원"];

  if (appUser.planType === "PERSONAL" || (myRankWeight <= 1 && appUser.role !== "master")) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-4">
        <ShieldAlert className="w-16 h-16 text-red-500 mb-4" />
        <h1 className="text-2xl font-bold text-neutral-900 dark:text-white mb-2">접근 권한이 없습니다</h1>
        <p className="text-neutral-500 text-center">직원 관리 페이지는 대리 이상의 직급만 접근할 수 있습니다.</p>
      </div>
    )
  }

  return (
    <div className="w-full max-w-[95%] mx-auto p-4 md:p-8 space-y-8 pb-20">
      <header className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight bg-gradient-to-br from-neutral-900 to-neutral-500 dark:from-white dark:to-neutral-400 bg-clip-text text-transparent">
          회사 및 직원 관리
        </h1>
        <p className="text-neutral-500 dark:text-neutral-400 mt-1">
          회사 식별코드 및 직원 관리를 수행합니다.
        </p>
      </header>
      <StaffManagement />
    </div>
  )
}
