import { useState, useEffect } from "react"
import { doc, onSnapshot } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { isLocalInstallMode } from "@/lib/local/localMode"
import { signOut } from "@/lib/v2/auth"
import { useAuth } from "@/contexts/AuthContext"
import { hasPermission } from "@/utils/permissions"
import { useApiClient } from "@/lib/apiClient"
import { hasModuleForUser } from "./hasModuleForUser"

export function useSidebarAuth() {
  const { appUser, currentViewBranchId, setCurrentViewBranchId } = useAuth()
  const apiFetch = useApiClient()
  const [branches, setBranches] = useState<{id: string, name: string}[]>([])
  const [globalMenus, setGlobalMenus] = useState<Record<string, boolean>>({})

  useEffect(() => {
    if (isLocalInstallMode() || !db) return
    const unsub = onSnapshot(doc(db, "system_config", "menus"), (docSnap) => {
      if (docSnap.exists()) setGlobalMenus(docSnap.data() as Record<string, boolean>)
    })
    return () => unsub()
  }, [])

  useEffect(() => {
    if (isLocalInstallMode() || !appUser?.company_code) return
    const isHQAuth = appUser.role === 'master' || appUser.custom_permissions?.canViewAllBranches
    if (!isHQAuth) return

    const loadBranches = async () => {
      try {
        const res = await apiFetch("/api/companies/branches")
        if (res.ok) {
          const data = await res.json()
          const branchList = data.branches || []
          setBranches(branchList.map((bName: string) => ({ id: bName, name: bName })))
        }
      } catch (err) {
        console.warn("Sidebar branches load error:", err)
      }
    }
    loadBranches()
  }, [appUser?.company_code, appUser?.role, appUser?.custom_permissions])

  const hasModule = (id: string) => hasModuleForUser(appUser, id)

  const hasListPermission = appUser ? hasPermission(appUser as any, 'canManageWarehouse') : false;

  const handleLogout = async () => {
    try {
      const token = localStorage.getItem('cobil_fcm_token');
      if (!isLocalInstallMode() && db && token && appUser?.uid) {
        const { deleteDoc, doc: fdoc } = await import("firebase/firestore");
        await deleteDoc(fdoc(db, "Users", appUser.uid, "fcmTokens", token));
        localStorage.removeItem('cobil_fcm_token');
      }
    } catch (e) {
      console.error("Token cleansing failed:", e);
    }
    await signOut()
    window.location.href = "/"
  }

  return {
    appUser,
    currentViewBranchId,
    setCurrentViewBranchId,
    branches,
    globalMenus,
    hasModule,
    hasListPermission,
    handleLogout
  }
}
