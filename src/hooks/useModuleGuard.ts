import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { doc, updateDoc } from 'firebase/firestore';

export function useModuleGuard(modId: string) {
  const { appUser } = useAuth();
  const [showWarning, setShowWarning] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);

  const checkGuard = (action: () => void) => {
    if (!appUser?.activeModules || !appUser.activeModules[modId]) {
      // 권한 없음
      return;
    }

    const modData = appUser.activeModules[modId];
    if (modData.status !== 'ACTIVE') {
      action();
      return;
    }

    const startedAt = (modData as any).startedAt?.toDate?.() || new Date();
    const now = new Date();
    const diffTime = Math.abs(now.getTime() - startedAt.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    // 7일 초과 & 아직 동의 기록 없음
    if (diffDays > 7 && !(modData as any).hasConfirmedUsage) {
      setPendingAction(() => action);
      setShowWarning(true);
    } else {
      action(); // 이미 동의했거나 아직 7일 이내면 바로 실행
    }
  };

  const confirmUsage = async () => {
    if (!appUser?.company_code) return;
    
    try {
      const companyRef = doc(db, "Companies", appUser.company_code);
      const userRef = doc(db, "Users", appUser.uid);
      
      const updateData = {
        [`activeModules.${modId}.hasConfirmedUsage`]: true,
        [`activeModules.${modId}.usageConfirmedAt`]: new Date()
      };

      await updateDoc(companyRef, updateData);
      await updateDoc(userRef, updateData);
      
      setShowWarning(false);
      if (pendingAction) {
        pendingAction();
        setPendingAction(null);
      }
    } catch (e) {
      console.error("Usage confirm failed", e);
    }
  };

  const cancelUsage = () => {
    setShowWarning(false);
    setPendingAction(null);
  };

  return {
    checkGuard,
    showWarning,
    confirmUsage,
    cancelUsage
  };
}
