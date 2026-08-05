import { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, getDocs, doc, setDoc, serverTimestamp } from 'firebase/firestore';

export function useClockInGps(companyCode?: string, userUid?: string) {
  const [branches, setBranches] = useState<{ id: string; name: string; lat: number; lng: number }[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!companyCode) return;
    getDocs(collection(db, "Companies", companyCode, "Branches"))
      .then(snap => {
        const list = snap.docs.map(d => ({ id: d.id, ...d.data() } as any));
        if (list.length > 0) setBranches(list);
        else setBranches([{ id: 'head', name: '본사 (Main Office)', lat: 37.5665, lng: 126.9780 }]);
      })
      .catch(() => setBranches([{ id: 'head', name: '본사 (Main Office)', lat: 37.5665, lng: 126.9780 }]));
  }, [companyCode]);

  const executeClockIn = async (overrideReason?: string) => {
    if (!companyCode || !userUid) throw new Error("User information missing");
    setLoading(true);
    try {
      const now = new Date();
      const hour = now.getHours();
      // Cross-midnight workdate binding (00:00 ~ 06:00 binds to previous date)
      if (hour < 6) now.setDate(now.getDate() - 1);
      const workDate = now.toISOString().split('T')[0];

      const ref = doc(db, "Companies", companyCode, "Attendance", `${userUid}_${workDate}`);
      await setDoc(ref, {
        uid: userUid,
        work_date: workDate,
        clock_in: serverTimestamp(),
        override_reason: overrideReason || null,
        status: "NORMAL"
      }, { merge: true });
    } finally {
      setLoading(false);
    }
  };

  return { branches, loading, executeClockIn };
}
