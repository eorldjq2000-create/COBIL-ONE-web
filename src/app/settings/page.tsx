"use client"
import { useTheme } from "next-themes"
import { Monitor, Moon, Sun, Trash2, AlertTriangle, Building2, Copy, Check, CreditCard, Lock, ChevronRight, Smartphone, Share, X } from "lucide-react"
import { useAuth } from "@/contexts/AuthContext"
import { useState, useEffect } from "react"
import { auth, db } from "@/lib/firebase"
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from "firebase/auth"
import { doc, updateDoc, getDocs, collection, query, where, writeBatch, serverTimestamp, getDoc } from "firebase/firestore"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

export default function SettingsPage() {
  const { theme, setTheme } = useTheme()
  const { appUser } = useAuth()
  const router = useRouter()
  const [copied, setCopied] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false)
  const [deleteConfirmText, setDeleteConfirmText] = useState("")

  // Alarm Settings
  const [enableAbnormalQty, setEnableAbnormalQty] = useState(true)
  const [abnormalQtyThreshold, setAbnormalQtyThreshold] = useState(100)
  const [isSavingAlarms, setIsSavingAlarms] = useState(false)

  // Scheduled Plan
  const [scheduledPlan, setScheduledPlan] = useState<string | null>(null)

  // PWA Install State
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false)

  // Password Change State
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [isChangingPassword, setIsChangingPassword] = useState(false)

  // Swipe Sensitivity
  const [swipeSensitivity, setSwipeSensitivity] = useState("medium")

  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("swipe_sensitivity") || "medium"
      setSwipeSensitivity(saved)
    }
  }, [])

  const handleSaveSwipeSensitivity = (value: string) => {
    setSwipeSensitivity(value)
    if (typeof window !== "undefined") {
      localStorage.setItem("swipe_sensitivity", value)
      window.dispatchEvent(new Event("swipeSensitivityChanged"))
      toast.success(`스와이프 감도가 변경되었습니다.`)
    }
  }

  const handleInstallClick = async () => {
    const promptEvent = (window as any).deferredPrompt
    if (promptEvent) {
      promptEvent.prompt()
      const { outcome } = await promptEvent.userChoice
      if (outcome === 'accepted') {
        (window as any).deferredPrompt = null
      }
    } else {
      toast.info("자동 설치를 지원하지 않는 기기입니다. 모달창의 안내를 따라주세요.")
    }
  }



  // Fetch initial company settings
  useEffect(() => {
    const fetchCompanySettings = async () => {
      if (!appUser?.company_code) return
      const docRef = doc(db, "Companies", appUser.company_code)
      const docSnap = await getDoc(docRef)
      if (docSnap.exists()) {
        const data = docSnap.data()
        if (data.alarmSettings) {
          setEnableAbnormalQty(data.alarmSettings.enableAbnormalQty ?? true)
          setAbnormalQtyThreshold(data.alarmSettings.abnormalQtyThreshold ?? 100)
        }
        if (data.scheduledPlan) {
          setScheduledPlan(data.scheduledPlan)
        }
      }
    }
    fetchCompanySettings()
  }, [appUser?.company_code])

  const handleSaveAlarmSettings = async () => {
    if (!appUser?.company_code) return
    setIsSavingAlarms(true)
    try {
      await updateDoc(doc(db, "Companies", appUser.company_code), {
        alarmSettings: {
          enableAbnormalQty,
          abnormalQtyThreshold: Number(abnormalQtyThreshold) || 100
        }
      })
      toast.success("알람 설정이 저장되었습니다.")
    } catch (e) {
      console.error(e)
      toast.error("알람 설정 저장에 실패했습니다.")
    } finally {
      setIsSavingAlarms(false)
    }
  }

  const handleCopyCode = () => {
    if (appUser?.company_code) {
      navigator.clipboard.writeText(appUser.company_code)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  const handleDeleteClick = () => {
    if (!appUser || !auth.currentUser) return;
    
    if (appUser.role === "master") {
      setIsDeleteModalOpen(true);
      setDeleteConfirmText("");
    } else {
      const confirmed = window.confirm("정말로 회사를 나가시겠습니까?\n이후 개인 모드로 전환되며 회사 데이터에 접근할 수 없습니다.");
      if (confirmed) {
        executeLeaveCompany();
      }
    }
  }

  const executeLeaveCompany = async () => {
    if (!auth.currentUser || !appUser) return;
    setIsDeleting(true);
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch("/api/auth/leave-company", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        }
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "퇴사 처리에 실패했습니다.");
      }
      toast.success("회사에서 정상적으로 퇴사 처리되었습니다.");
      window.location.href = "/";
    } catch (error: any) {
      console.error(error);
      toast.error(error.message || "퇴사 처리에 실패했습니다.");
    } finally {
      setIsDeleting(false);
    }
  }

  const executeDeleteCompany = async () => {
    if (!auth.currentUser || !appUser?.company_code) return;

    setIsDeleting(true);
    try {
      const companyCode = appUser.company_code;
      
      // 1. 회사를 DELETED 상태로 변경
      await updateDoc(doc(db, "Companies", companyCode), {
        status: "DELETED",
        deleted_at: serverTimestamp()
      });

      // 2. 소속된 모든 직원을 찾아 개인 모드로 강등
      const usersQuery = query(collection(db, "Users"), where("company_code", "==", companyCode));
      const usersSnap = await getDocs(usersQuery);
      
      const batch = writeBatch(db);
      usersSnap.forEach((userDoc) => {
        batch.update(userDoc.ref, {
          company_code: null,
          company_name: null,
          role: "personal",
          planType: "PERSONAL",
          permission_level: 0
        });
      });
      await batch.commit();

      toast.success("회사가 폐업 처리되었습니다. 개인 모드로 전환됩니다.");
      setIsDeleteModalOpen(false);
      window.location.href = "/";
    } catch (error: any) {
      console.error(error);
      toast.error("폐업 처리에 실패했습니다.");
    } finally {
      setIsDeleting(false);
    }
  }

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth.currentUser || !auth.currentUser.email) return;

    if (newPassword !== confirmPassword) {
      toast.error("새 비밀번호와 재확인 비밀번호가 일치하지 않습니다.");
      return;
    }

    const specialCharRegex = /[!@#$%^&*(),.?":{}|<>]/;
    if (!specialCharRegex.test(newPassword)) {
      toast.error("새 비밀번호에 특수문자가 최소 1개 이상 포함되어야 합니다.");
      return;
    }

    setIsChangingPassword(true);
    try {
      const credential = EmailAuthProvider.credential(auth.currentUser.email, currentPassword);
      await reauthenticateWithCredential(auth.currentUser, credential);
      await updatePassword(auth.currentUser, newPassword);
      
      toast.success("비밀번호가 성공적으로 변경되었습니다.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (error: any) {
      console.error(error);
      if (error.code === 'auth/invalid-credential' || error.code === 'auth/wrong-password') {
        toast.error("현재 비밀번호가 일치하지 않습니다.");
      } else {
        toast.error("비밀번호 변경 중 오류가 발생했습니다.");
      }
    } finally {
      setIsChangingPassword(false);
    }
  }

  return (
    <div className="w-full max-w-[95%] mx-auto p-4 md:p-8 space-y-8 pb-20">
      <header className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight bg-gradient-to-br from-neutral-900 to-neutral-500 dark:from-white dark:to-neutral-400 bg-clip-text text-transparent">
          설정
        </h1>
      </header>

      {appUser?.role === "master" && appUser?.planType !== "PERSONAL" && (
        <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
          <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-neutral-900 dark:text-white">
            <Building2 className="w-5 h-5 text-blue-500" />
            회사 정보 및 식별 코드
          </h2>
          <div className="bg-neutral-50 dark:bg-neutral-950 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-4">
            <p className="text-neutral-600 dark:text-neutral-400 text-sm">
              직원들이 회원가입 시 아래의 <strong>회사 식별 코드</strong>를 입력하면, 자동으로 같은 회사 작업 공간에 연결됩니다. 코드를 복사하여 직원들에게 공유해 주세요.
            </p>
            
            <div className="flex flex-col md:flex-row gap-4 md:items-center">
              <div className="flex-1">
                <label className="text-xs font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1 block">회사명</label>
                <div className="text-lg font-medium text-neutral-900 dark:text-white">
                  {appUser?.company_name || "로딩 중..."}
                </div>
              </div>
              
              <div className="flex-2">
                <label className="text-xs font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1 block">회사 식별 코드</label>
                {(appUser?.planType as any) !== 'FREE' ? (
                  <div className="flex items-center gap-2">
                    <code className="px-4 py-2 bg-white dark:bg-black border border-neutral-300 dark:border-neutral-700 rounded-lg text-blue-600 dark:text-blue-400 font-mono font-bold text-lg tracking-wider">
                      {appUser?.company_code || "로딩 중..."}
                    </code>
                    <button 
                      onClick={handleCopyCode}
                      className="flex items-center gap-2 px-4 py-2 bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-lg transition-colors font-medium"
                    >
                      {copied ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                      {copied ? "복사됨!" : "복사"}
                    </button>
                  </div>
                ) : (
                  <div className="relative overflow-hidden rounded-xl bg-gradient-to-r from-neutral-100 to-neutral-50 dark:from-neutral-800/50 dark:to-neutral-900/50 border border-neutral-200 dark:border-neutral-800 p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="p-2 bg-blue-100 dark:bg-blue-900/30 rounded-lg text-blue-600 dark:text-blue-400">
                        <Lock className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="font-semibold text-neutral-900 dark:text-white text-sm">직원 초대는 유료 플랜부터 가능합니다.</p>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">요금제를 업그레이드하고 회사 식별 코드를 잠금 해제하세요.</p>
                      </div>
                    </div>
                    <button
                      onClick={() => router.push('/billing')}
                      className="whitespace-nowrap flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-colors w-full sm:w-auto justify-center"
                    >
                      결제하고 잠금 해제 <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {appUser?.role === "master" && appUser?.planType !== "PERSONAL" && (
        <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
          <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-neutral-900 dark:text-white">
            <CreditCard className="w-5 h-5 text-blue-500" />
            결제 및 구독 관리
          </h2>
          <div className="bg-neutral-50 dark:bg-neutral-950 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 flex flex-col md:flex-row gap-6 items-center justify-between">
            <div>
              <h3 className="font-bold text-neutral-900 dark:text-white mb-1">
                현재 요금제: {appUser?.planType === 'COMPANY_15' || appUser?.planType === 'COMPANY_UNLIMITED' ? '프리미엄' : appUser?.planType === 'COMPANY_10' ? '프로' : appUser?.planType === 'COMPANY_5' ? '베이직' : '무료'}
              </h3>
              <p className="text-neutral-500 dark:text-neutral-400 text-sm flex flex-col gap-0.5">
                <span>상태: {appUser?.subscriptionStatus === 'ACTIVE' ? <span className="text-green-600 font-bold">정상 이용 중 (자동 결제 활성화)</span> : appUser?.subscriptionStatus === 'CANCELED' ? (appUser?.subscription_end_date && new Date(appUser.subscription_end_date.seconds * 1000) > new Date() ? <span className="text-orange-500 font-bold">해지예약 (만료 후 무료 전환)</span> : <span className="text-red-500 font-bold">해지됨 (무료 전환 완료)</span>) : '무료 플랜'}</span>
                {scheduledPlan && appUser?.subscriptionStatus === 'ACTIVE' && (
                  <span className="flex items-center gap-2">
                    예약된 다운그레이드: <span className="font-bold text-blue-600 dark:text-blue-400">{scheduledPlan === 'PREMIUM' ? '프리미엄' : scheduledPlan === 'PRO' ? '프로' : scheduledPlan === 'BASIC' ? '베이직' : '무료'} (다음 결제일부터 적용)</span>
                    <button 
                      onClick={async () => {
                        const confirmed = window.confirm("다운그레이드 예약을 취소하시겠습니까?");
                        if (confirmed) {
                          try {
                            const { updateDoc, doc, deleteField } = await import("firebase/firestore");
                            await updateDoc(doc(db, "Companies", appUser.company_code as string), {
                              scheduledPlan: deleteField()
                            });
                            toast.success("예약이 정상적으로 취소되었습니다.");
                          } catch (error) {
                            console.error(error);
                            toast.error("예약 취소 중 오류가 발생했습니다.");
                          }
                        }
                      }}
                      className="px-2 py-0.5 text-xs bg-red-100 text-red-600 hover:bg-red-200 dark:bg-red-900/30 dark:text-red-400 dark:hover:bg-red-900/50 rounded transition-colors"
                    >
                      예약 취소
                    </button>
                  </span>
                )}
                {appUser?.subscription_end_date && (
                  <span>
                    다음 결제일(만료일): <span className="font-bold text-neutral-900 dark:text-neutral-200">
                      {new Date(appUser.subscription_end_date.seconds ? appUser.subscription_end_date.seconds * 1000 : appUser.subscription_end_date).toLocaleDateString()}
                    </span>
                  </span>
                )}
              </p>
            </div>
            
            <div className="flex gap-3 w-full md:w-auto">
              <button 
                onClick={() => router.push('/billing')}
                className="flex-1 md:flex-none whitespace-nowrap px-4 py-2 bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 font-bold rounded-lg transition-colors text-sm"
              >
                요금제 변경
              </button>
              
              {appUser?.subscriptionStatus === 'ACTIVE' ? (
                <button 
                  onClick={async () => {
                    const confirmed = window.confirm("정말로 구독을 해지하시겠습니까?\n해지하더라도 다음 결제일 전까지는 현재 혜택이 유지되며, 이후 기본(무료) 플랜으로 전환됩니다.");
                    if (!confirmed) return;
                    try {
                      const token = await auth.currentUser?.getIdToken();
                      const res = await fetch('/api/portone/cancel', {
                        method: 'POST',
                        headers: { 
                          'Content-Type': 'application/json',
                          'Authorization': `Bearer ${token}`
                        },
                        body: JSON.stringify({ 
                          company_code: appUser.company_code,
                          uid: appUser.uid
                        })
                      });
                      
                      const textData = await res.text();
                      let data;
                      try {
                        data = JSON.parse(textData);
                      } catch (e) {
                        console.error("Non-JSON response:", textData);
                        toast.error(`서버오류: ${res.status} | ${textData.substring(0, 50)}`);
                        return;
                      }

                      if (res.ok) {
                        toast.success("구독이 정상적으로 해지되었습니다.");
                        // 필요시 상태 갱신 함수 호출
                      } else {
                        toast.error(`해지 실패: ${data?.error || '알 수 없는 오류'}`);
                      }
                    } catch (error: any) {
                      console.error("Cancel Subscription Error:", error);
                      toast.error(`네트워크 오류: ${error?.message || '알 수 없는 네트워크 오류'}`);
                    }
                  }}
                  className="flex-1 md:flex-none whitespace-nowrap px-4 py-2 border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-900/20 font-bold rounded-lg transition-colors text-sm"
                >
                  구독 해지
                </button>
              ) : appUser?.subscriptionStatus === 'CANCELED' && appUser?.subscription_end_date && new Date(appUser.subscription_end_date.seconds * 1000) > new Date() ? (
                <button 
                  onClick={async () => {
                    const confirmed = window.confirm("해지했던 구독을 다시 살려내시겠습니까?\n기존에 등록된 카드로 만료일에 맞춰 결제가 다시 예약됩니다.");
                    if (!confirmed) return;
                    try {
                      const token = await auth.currentUser?.getIdToken();
                      const res = await fetch('/api/portone/resume', {
                        method: 'POST',
                        headers: { 
                          'Content-Type': 'application/json',
                          'Authorization': `Bearer ${token}`
                        },
                        body: JSON.stringify({ 
                          company_code: appUser.company_code,
                          uid: appUser.uid
                        })
                      });
                      const data = await res.json();
                      if (res.ok) {
                        toast.success("구독 해지가 철회되고 정상적으로 재구독 처리되었습니다!");
                      } else {
                        toast.error(`재구독 실패: ${data.error}`);
                      }
                    } catch (error: any) {
                      console.error("Resume Subscription Error:", error);
                      toast.error("재구독 처리 중 오류가 발생했습니다: " + (error.message || error));
                    }
                  }}
                  className="flex-1 md:flex-none whitespace-nowrap px-4 py-2 border border-green-500 text-green-600 hover:bg-green-50 dark:border-green-800 dark:text-green-400 dark:hover:bg-green-900/20 font-bold rounded-lg transition-colors text-sm shadow-sm"
                >
                  구독 해지 철회 (재구독)
                </button>
              ) : null}
            </div>
          </div>
        </section>
      )}

      <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
        <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-neutral-900 dark:text-white">
          테마 설정
        </h2>
        <div className="flex gap-4">
          <button onClick={() => setTheme("light")} className={`flex-1 p-4 rounded-xl border flex flex-col items-center gap-2 transition-colors ${theme === "light" ? "border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400" : "border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:bg-neutral-50 dark:hover:bg-neutral-800/50"}`}>
            <Sun className="w-6 h-6" />
            <span className="font-medium">라이트 모드</span>
          </button>
          <button onClick={() => setTheme("dark")} className={`flex-1 p-4 rounded-xl border flex flex-col items-center gap-2 transition-colors ${theme === "dark" ? "border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400" : "border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:bg-neutral-50 dark:hover:bg-neutral-800/50"}`}>
            <Moon className="w-6 h-6" />
            <span className="font-medium">다크 모드</span>
          </button>
          <button onClick={() => setTheme("system")} className={`flex-1 p-4 rounded-xl border flex flex-col items-center gap-2 transition-colors ${theme === "system" ? "border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400" : "border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:bg-neutral-50 dark:hover:bg-neutral-800/50"}`}>
            <Monitor className="w-6 h-6" />
            <span className="font-medium">시스템 설정</span>
          </button>
        </div>
      </section>

      <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
        <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-neutral-900 dark:text-white">
          <Smartphone className="w-5 h-5 text-blue-500" />
          앱 설치 (PWA)
        </h2>
        <div className="bg-neutral-50 dark:bg-neutral-950 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 flex flex-col md:flex-row gap-6 items-center justify-between">
          <div>
            <h3 className="font-bold text-neutral-900 dark:text-white mb-1">코빌원 바탕화면 앱 설치</h3>
            <p className="text-neutral-500 dark:text-neutral-400 text-sm">
              웹 브라우저 접속 없이 바탕화면 아이콘을 통해 빠르고 쾌적하게 코빌원을 실행하세요.<br/>
              설치 버튼이 동작하지 않는다면 브라우저 설정 메뉴의 <strong>[앱 설치]</strong> 또는 <strong>[홈 화면에 추가]</strong>를 눌러주세요.
            </p>
          </div>
          <button 
            onClick={() => setIsInstallModalOpen(true)}
            className="w-full md:w-auto whitespace-nowrap px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition-colors flex items-center justify-center gap-2 shadow-sm"
          >
            <Smartphone className="w-5 h-5" />
            앱 설치 안내 보기
          </button>
        </div>
      </section>

      {appUser?.role === "master" && (
        <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
          <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-neutral-900 dark:text-white">
            <AlertTriangle className="w-5 h-5 text-purple-500" />
            알람 센터 설정
          </h2>
          <div className="bg-neutral-50 dark:bg-neutral-950 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-6">
            <div className="flex flex-col gap-1">
              <label className="flex items-center gap-3 cursor-pointer">
                <input 
                  type="checkbox" 
                  checked={enableAbnormalQty}
                  onChange={(e) => setEnableAbnormalQty(e.target.checked)}
                  className="w-5 h-5 rounded border-neutral-300 text-purple-600 focus:ring-purple-500 cursor-pointer"
                />
                <span className="font-bold text-neutral-900 dark:text-neutral-100">이상 수량 발생 알람 활성화</span>
              </label>
              <p className="text-sm text-neutral-500 pl-8">작업자가 특정 수량 이상을 한 번에 입/출고할 경우 관리자에게 알람을 보냅니다.</p>
            </div>

            {enableAbnormalQty && (
              <div className="pl-8 flex items-center gap-3">
                <label className="text-sm font-bold text-neutral-700 dark:text-neutral-300">기준 수량:</label>
                <div className="relative">
                  <input 
                    type="number" 
                    value={abnormalQtyThreshold}
                    onChange={(e) => setAbnormalQtyThreshold(Number(e.target.value))}
                    className="w-24 px-3 py-1.5 border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-white text-right pr-6 focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm"
                  />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-500 text-xs font-bold">개</span>
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 flex justify-end">
              <button 
                onClick={handleSaveAlarmSettings}
                disabled={isSavingAlarms}
                className="px-5 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-lg transition-colors disabled:opacity-50 flex items-center gap-2 text-sm"
              >
                {isSavingAlarms ? "저장 중..." : "설정 저장"}
              </button>
            </div>
          </div>
        </section>
      )}

      <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
        <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-neutral-900 dark:text-white">
          <Lock className="w-5 h-5 text-neutral-600 dark:text-neutral-400" />
          보안 설정 (비밀번호 변경)
        </h2>
        <form onSubmit={handleChangePassword} className="bg-neutral-50 dark:bg-neutral-950 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-4">
          <div className="space-y-4 max-w-sm">
            <div>
              <label className="text-sm font-bold text-neutral-700 dark:text-neutral-300 block mb-1">현재비번</label>
              <input 
                type="password" 
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                className="w-full px-4 py-2 border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="text-sm font-bold text-neutral-700 dark:text-neutral-300 block mb-1">바꿀비번</label>
              <input 
                type="password" 
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                className="w-full px-4 py-2 border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <p className="text-xs text-neutral-500 mt-1">* 특수문자(!@#$ 등) 최소 1개 포함 필수</p>
            </div>
            <div>
              <label className="text-sm font-bold text-neutral-700 dark:text-neutral-300 block mb-1">바꿀비번재확인</label>
              <input 
                type="password" 
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                className="w-full px-4 py-2 border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
          <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 flex justify-end">
            <button 
              type="submit"
              disabled={isChangingPassword}
              className="px-5 py-2 bg-neutral-800 hover:bg-neutral-900 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-white font-bold rounded-lg transition-colors disabled:opacity-50 text-sm"
            >
              {isChangingPassword ? "변경 중..." : "비밀번호 변경"}
            </button>
          </div>
        </form>
      </section>

      <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
        <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-neutral-900 dark:text-white">
          <Smartphone className="w-5 h-5 text-neutral-600 dark:text-neutral-400" />
          화면 및 기능 설정 (모바일 제스처)
        </h2>
        <div className="bg-neutral-50 dark:bg-neutral-950 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-4">
          <div>
            <label className="text-sm font-bold text-neutral-700 dark:text-neutral-300 block mb-2">모바일 사이드바 스와이프 감도</label>
            <div className="grid grid-cols-3 gap-3 max-w-md">
              {[
                { value: "high", label: "높음 (민감)", desc: "작은 쓸기동작에도 작동" },
                { value: "medium", label: "보통 (기본)", desc: "일반적인 쓸기동작" },
                { value: "low", label: "낮음 (둔함)", desc: "크고 확실한 쓸기동작" }
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleSaveSwipeSensitivity(opt.value)}
                  className={`p-3 rounded-xl border text-center transition-all ${
                    swipeSensitivity === opt.value
                      ? "border-blue-600 bg-blue-50/50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 font-bold"
                      : "border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100"
                  }`}
                >
                  <div className="text-sm">{opt.label}</div>
                  <div className="text-[10px] opacity-75 mt-1 font-normal">{opt.desc}</div>
                </button>
              ))}
            </div>
            <p className="text-xs text-neutral-500 mt-3 leading-relaxed">
              * 스마트폰 화면 왼쪽 가장자리를 터치해 오른쪽으로 쓸면 메뉴가 열리고, 왼쪽으로 쓸면 메뉴가 닫힙니다.
            </p>
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-red-200 dark:border-red-900/50 shadow-sm">
        <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-red-600">
          위험 구역
        </h2>
        <div className="flex items-center justify-between p-4 bg-red-50 dark:bg-red-900/10 rounded-xl border border-red-100 dark:border-red-900/30">
          <div>
            <h3 className="font-bold text-red-800 dark:text-red-400">
              {appUser?.role === "master" ? "회사 폐업 (삭제)" : "회사 나가기 (퇴사)"}
            </h3>
            <p className="text-sm text-red-600/80 dark:text-red-400/80 mt-1">
              {appUser?.role === "master" 
                ? "회사를 폐업 처리하고 모든 소속 직원을 강제 퇴사시킵니다. 이후 개인 모드로 전환됩니다." 
                : "소속된 회사에서 나가며 개인(무소속) 모드로 전환됩니다. 기존 데이터 접근이 불가능해집니다."}
            </p>
          </div>
          <button 
            onClick={handleDeleteClick}
            disabled={isDeleting}
            className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-bold rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            {isDeleting ? "처리 중..." : (appUser?.role === "master" ? "회사 폐업" : "회사 나가기")}
          </button>
        </div>
      </section>

      {/* Delete Confirmation Modal for Master */}
      {isDeleteModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-2xl p-6 shadow-xl animate-in zoom-in-95 duration-200 border border-red-200 dark:border-red-900">
            <div className="flex items-center gap-3 text-red-600 mb-4">
              <AlertTriangle className="w-8 h-8" />
              <h3 className="text-xl font-bold text-neutral-900 dark:text-white">대표자 계정 삭제 경고</h3>
            </div>
            
            <p className="text-neutral-600 dark:text-neutral-400 mb-4">
              대표자 계정을 삭제하시면 <strong>회사 데이터 및 모든 직원의 접근 권한이 상실</strong>되며, 절대 복구할 수 없습니다.
            </p>
            
            <div className="mb-6 bg-red-50 dark:bg-red-900/20 p-4 rounded-xl border border-red-100 dark:border-red-900/30">
              <label className="block text-sm font-bold text-red-800 dark:text-red-400 mb-2">
                진행하시려면 아래 입력창에 <span className="bg-white dark:bg-black px-1 rounded select-all">삭제하겠습니다</span> 라고 정확히 입력해주세요.
              </label>
              <input 
                type="text" 
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="삭제하겠습니다"
                className="w-full p-3 border border-red-300 dark:border-red-800 rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>
            
            <div className="flex justify-end gap-2">
              <button 
                onClick={() => {
                  setIsDeleteModalOpen(false);
                  setDeleteConfirmText("");
                }}
                disabled={isDeleting}
                className="px-4 py-2 font-medium text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors"
              >
                취소
              </button>
              <button 
                onClick={executeDeleteCompany} 
                disabled={deleteConfirmText !== "삭제하겠습니다" || isDeleting}
                className="px-4 py-2 font-medium bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 transition-colors"
              >
                {isDeleting ? "폐업 중..." : "폐업 처리"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* App Install Guide Modal */}
      {isInstallModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-lg rounded-2xl shadow-xl flex flex-col max-h-[90vh] overflow-hidden border border-neutral-200 dark:border-neutral-800">
            <div className="flex items-center justify-between p-4 border-b border-neutral-200 dark:border-neutral-800 shrink-0">
              <h3 className="text-xl font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                <Smartphone className="w-6 h-6 text-blue-500" />
                앱 설치 방법 안내
              </h3>
              <button 
                onClick={() => setIsInstallModalOpen(false)}
                className="p-2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 rounded-full transition-colors bg-neutral-100 dark:bg-neutral-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="p-6 overflow-y-auto space-y-6">
              <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-xl border border-blue-100 dark:border-blue-900/30">
                <p className="text-sm text-blue-800 dark:text-blue-300 font-medium">
                  코빌원을 바탕화면에 설치하면 웹 브라우저를 열 필요 없이 진짜 앱처럼 빠르고 쾌적하게 사용하실 수 있습니다!
                </p>
                <button 
                  onClick={handleInstallClick}
                  className="mt-4 w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg transition-colors flex items-center justify-center gap-2"
                >
                  <Smartphone className="w-5 h-5" />
                  스마트 설치 시도해보기
                </button>
                <p className="text-xs text-center text-blue-600/70 dark:text-blue-400/70 mt-2">
                  (기기에 따라 자동 설치가 지원되지 않을 수 있습니다. 그럴 경우 아래 수동 안내를 따라주세요.)
                </p>
              </div>

              <div className="space-y-4">
                <h4 className="font-bold text-neutral-900 dark:text-white border-b border-neutral-200 dark:border-neutral-800 pb-2">
                  🍎 아이폰 (Safari) 수동 설치
                </h4>
                <ol className="list-decimal pl-5 space-y-2 text-neutral-600 dark:text-neutral-400 text-sm">
                  <li>아이폰 기본 브라우저인 <strong>Safari</strong>로 접속해주세요. (카카오톡 브라우저 불가)</li>
                  <li>화면 하단 중앙의 <strong>[공유]</strong> 아이콘(네모 위로 화살표 <Share className="w-4 h-4 inline" />)을 누릅니다.</li>
                  <li>메뉴를 살짝 위로 올려 <strong>[홈 화면에 추가]</strong> 버튼을 찾아 누릅니다.</li>
                  <li>우측 상단의 <strong>[추가]</strong>를 누르면 바탕화면에 코빌원 아이콘이 생성됩니다!</li>
                </ol>
              </div>

              <div className="space-y-4">
                <h4 className="font-bold text-neutral-900 dark:text-white border-b border-neutral-200 dark:border-neutral-800 pb-2">
                  🤖 안드로이드 (Chrome) 수동 설치
                </h4>
                <ol className="list-decimal pl-5 space-y-2 text-neutral-600 dark:text-neutral-400 text-sm">
                  <li>스마트폰 기본 브라우저인 <strong>Chrome</strong>으로 접속해주세요.</li>
                  <li>브라우저 우측 상단의 <strong>[점 3개 메뉴]</strong>를 누릅니다.</li>
                  <li>메뉴에서 <strong>[앱 설치]</strong> 또는 <strong>[홈 화면에 추가]</strong>를 누릅니다.</li>
                  <li>설치를 확인하면 바탕화면에 코빌원 아이콘이 생성됩니다!</li>
                </ol>
              </div>
            </div>
            <div className="p-4 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 shrink-0">
               <button 
                  onClick={() => setIsInstallModalOpen(false)}
                  className="w-full py-3 bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 font-bold rounded-xl transition-colors"
                >
                  닫기
                </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
