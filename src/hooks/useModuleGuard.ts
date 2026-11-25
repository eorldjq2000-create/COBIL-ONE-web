import { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { isLocalInstallMode } from '@/lib/local/localMode';

export function useModuleGuard(modId: string) {
  const { appUser } = useAuth();
  const [showWarning, setShowWarning] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);

  const checkGuard = (action?: () => void) => {
    // Local all-in-one install mode unlocks all 8 ERP modules without SaaS trial prompts
    if (isLocalInstallMode()) {
      if (action) action();
      return false;
    }

    if (!appUser?.activeModules || !appUser.activeModules[modId]) {
      return false;
    }

    const modData = appUser.activeModules[modId];
    if (modData.status !== 'ACTIVE' && modData.status !== 'TRIAL') {
      if (action) action();
      return false;
    }

    const rawStarted = (modData as any).startedAt;
    const startedAt = rawStarted?.toDate?.() || (rawStarted instanceof Date ? rawStarted : (rawStarted ? new Date(rawStarted) : new Date()));
    const now = new Date();
    const diffTime = Math.abs(now.getTime() - startedAt.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    // 7일 초과 & 아직 동의 기록 없음
    if (diffDays > 7 && !(modData as any).hasConfirmedUsage) {
      if (action) setPendingAction(() => action);
      setShowWarning(true);
      return true;
    } else {
      if (action) action();
      return false;
    }
  };

  const confirmUsage = async () => {
    if (isLocalInstallMode()) {
      setShowWarning(false);
      if (pendingAction) {
        pendingAction();
        setPendingAction(null);
      }
      return;
    }
    if (!appUser?.company_code) return;

    try {
      const res = await fetch('/api/settings/module-usage-confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ moduleId: modId }),
      });

      if (res.ok) {
        setShowWarning(false);
        if (pendingAction) {
          pendingAction();
          setPendingAction(null);
        }
      }
    } catch (e) {
      console.error('Usage confirm failed', e);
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
    cancelUsage,
  };
}
