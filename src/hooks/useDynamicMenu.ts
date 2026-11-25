"use client";

import { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { isLocalInstallMode } from '@/lib/local/localMode';
import { doc, onSnapshot } from 'firebase/firestore';
import { useAuth } from '@/contexts/AuthContext';

export interface MenuItem {
  id: string;
  name: string;
  path: string;
  icon?: string;
  permissionKey?: string;
  isEnabled?: boolean;
}

export interface MenuGroup {
  groupName: string;
  items: MenuItem[];
}

export function useDynamicMenu() {
  const { appUser } = useAuth();
  const [menus, setMenus] = useState<MenuGroup[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (isLocalInstallMode() || !db || !appUser?.company_code) {
      setMenus([]);
      setIsLoading(false);
      return;
    }

    const docRef = doc(db, 'Companies', appUser.company_code, 'SystemSettings', 'MenuConfig');
    
    const unsubscribe = onSnapshot(docRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.menus) {
          setMenus(data.menus);
        }
      } else {
        // Fallback default menus if not configured
        setMenus([]);
      }
      setIsLoading(false);
    }, (error) => {
      console.error('Error fetching dynamic menu:', error);
      setIsLoading(false);
    });

    return () => unsubscribe();
  }, [appUser]);

  return { menus, isLoading };
}
