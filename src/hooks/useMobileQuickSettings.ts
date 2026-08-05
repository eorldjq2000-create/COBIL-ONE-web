import { useState, useEffect } from 'react';

export interface QuickActionConfig {
  id: string;
  label: string;
  enabled: boolean;
}

const DEFAULT_ACTIONS: QuickActionConfig[] = [
  { id: 'clockin', label: '출퇴근 체크', enabled: true },
  { id: 'expense', label: '간이 지출전표', enabled: true },
  { id: 'stock', label: '자재 입출고', enabled: true }
];

export function useMobileQuickSettings() {
  const [mounted, setMounted] = useState(false);
  const [actions, setActions] = useState<QuickActionConfig[]>(DEFAULT_ACTIONS);

  useEffect(() => {
    setMounted(true);
    const saved = localStorage.getItem('mobile_quick_actions');
    if (saved) {
      try { setActions(JSON.parse(saved)); } catch (e) { console.error(e); }
    }
  }, []);

  const toggleAction = (id: string) => {
    const updated = actions.map(a => a.id === id ? { ...a, enabled: !a.enabled } : a);
    setActions(updated);
    localStorage.setItem('mobile_quick_actions', JSON.stringify(updated));
    window.dispatchEvent(new Event('mobile_quick_updated'));
  };

  return { mounted, actions, toggleAction };
}
