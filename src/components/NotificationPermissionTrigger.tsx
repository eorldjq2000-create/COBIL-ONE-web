"use client";

import React, { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { Bell } from 'lucide-react';

export default function NotificationPermissionTrigger() {
  const { t } = useLanguage();
  const [permission, setPermission] = useState<NotificationPermission>('default');

  useEffect(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setPermission(Notification.permission);
    }
  }, []);

  const requestPermission = async () => {
    if (!('Notification' in window)) {
      toast.error(t('알림 기능을 지원하지 않는 브라우저입니다.'));
      return;
    }

    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === 'granted') {
        toast.success(t('오프라인 동기화 성공 알림이 활성화되었습니다.'));
      } else {
        toast.warning(t('알림이 차단되었습니다. 기기 설정에서 허용해주세요.'));
      }
    } catch (e) {
      console.error(e);
    }
  };

  if (permission === 'granted' || typeof window === 'undefined' || !('Notification' in window)) {
    return null; // 이미 허용되었거나 지원하지 않으면 숨김
  }

  return (
    <button
      onClick={requestPermission}
      className="flex items-center gap-2 px-3 py-2 mt-2 w-full text-sm font-medium text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-md transition-colors"
    >
      <Bell className="w-4 h-4" />
      <span>{t('오프라인 안심 알림 켜기')}</span>
    </button>
  );
}
