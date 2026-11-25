import { useEffect, useState } from 'react';
import { getMessaging, getToken, isSupported } from 'firebase/messaging';
import { app, db, auth } from '@/lib/firebase';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { isLocalInstallMode } from '@/lib/local/localMode';

export function useFcmToken() {
  const [token, setToken] = useState<string | null>(null);
  const [notificationPermissionStatus, setNotificationPermissionStatus] = useState<NotificationPermission | null>(null);

  useEffect(() => {
    // Check initial permission status
    if (typeof window !== 'undefined' && 'Notification' in window) {
      setNotificationPermissionStatus(Notification.permission);
    }
  }, []);

  const requestPermission = async () => {
    if (isLocalInstallMode()) return null;
    try {
      if (typeof window !== 'undefined' && 'Notification' in window) {
        const permission = await Notification.requestPermission();
        setNotificationPermissionStatus(permission);

        if (permission === 'granted') {
          const supported = await isSupported();
          if (!supported) {
            console.warn('FCM is not supported in this browser.');
            return null;
          }

          const messaging = getMessaging(app);
          const currentToken = await getToken(messaging, {
            vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY
          });

          if (currentToken) {
            setToken(currentToken);
            // Save to Firestore if logged in
            if (auth.currentUser) {
              await setDoc(
                doc(db, 'Users', auth.currentUser.uid, 'fcmTokens', currentToken),
                {
                  token: currentToken,
                  userAgent: navigator.userAgent,
                  updated_at: serverTimestamp()
                },
                { merge: true }
              );
              // [Phase 7.0] 로그아웃 시 멸각을 위해 로컬 캐싱
              localStorage.setItem('cobil_fcm_token', currentToken);
            }
            return currentToken;
          } else {
            console.warn('No registration token available. Request permission to generate one.');
          }
        }
      }
    } catch (error) {
      console.error('An error occurred while retrieving token. ', error);
    }
    return null;
  };

  return { token, notificationPermissionStatus, requestPermission };
}
