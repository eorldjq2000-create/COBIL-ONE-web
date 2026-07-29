import { useState, useEffect } from "react"
import { doc, onSnapshot } from "firebase/firestore"
import { db, auth } from "@/lib/firebase"
import { signOut } from "firebase/auth"
import { useAuth } from "@/contexts/AuthContext"
import { hasPermission } from "@/utils/permissions"

export function useSidebarAuth() {
  const { appUser, currentViewBranchId, setCurrentViewBranchId } = useAuth()
  const [branches, setBranches] = useState<{id: string, name: string}[]>([])
  const [apiSettings, setApiSettings] = useState<any>(null)
  const [globalMenus, setGlobalMenus] = useState<Record<string, boolean>>({})

  useEffect(() => {
    if (!appUser?.company_code) return
    const unsub = onSnapshot(doc(db, "Companies", appUser.company_code, "Settings", "APIs"), snap => {
      if (snap.exists()) setApiSettings(snap.data())
      else setApiSettings(null)
    })
    return () => unsub()
  }, [appUser?.company_code])

  useEffect(() => {
    const unsub = onSnapshot(doc(db, "system_config", "menus"), (docSnap) => {
      if (docSnap.exists()) setGlobalMenus(docSnap.data() as Record<string, boolean>)
    })
    return () => unsub()
  }, [])

  useEffect(() => {
    if (!appUser?.company_code) return
    const isHQAuth = appUser.role === 'master' || appUser.custom_permissions?.canViewAllBranches
    if (!isHQAuth) return

    const loadBranches = async () => {
      try {
        const token = await auth.currentUser?.getIdToken()
        if (!token) return
        const res = await fetch("/api/companies/branches", { 
          headers: { "Authorization": "Bearer " + token } 
        })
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

  const hasModule = (id: string) => {
    if (appUser?.role === 'admin') return true;
    if (appUser?.subscriptionStatus === 'TRIAL' || !appUser?.subscriptionStatus) return true;
    const modStatus = appUser?.activeModules?.[id]?.status;
    return modStatus === 'ACTIVE' || modStatus === 'TRIAL';
  }

  const hasListPermission = appUser ? hasPermission(appUser as any, 'canManageWarehouse') : false;

  const handleLogout = async () => {
    try {
      const token = localStorage.getItem('cobil_fcm_token');
      if (token && appUser?.uid) {
        const { deleteDoc, doc: fdoc } = await import("firebase/firestore");
        await deleteDoc(fdoc(db, "Users", appUser.uid, "fcmTokens", token));
        localStorage.removeItem('cobil_fcm_token');
      }
    } catch (e) {
      console.error("Token cleansing failed:", e);
    }
    await signOut(auth)
    window.location.href = "/"
  }

  return {
    appUser,
    currentViewBranchId,
    setCurrentViewBranchId,
    branches,
    apiSettings,
    globalMenus,
    hasModule,
    hasListPermission,
    handleLogout
  }
}
