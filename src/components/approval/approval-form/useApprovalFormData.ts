import { useEffect, useState } from 'react';
import { db } from '@/lib/firebase';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { RankWeight, type RankType } from '@/constants/rankWeight';

export function useApprovalFormData(isOpen: boolean, appUser: any) {
  const [availableStaff, setAvailableStaff] = useState<any[]>([]);
  const [selectedApproverIds, setSelectedApproverIds] = useState<string[]>([]);
  const [idempotencyKey, setIdempotencyKey] = useState<string>('');

  useEffect(() => {
    if (!isOpen || !appUser?.company_code || !db) return;
    setIdempotencyKey(crypto.randomUUID());
    const fetchStaff = async () => {
      try {
        const q = query(collection(db, "Users"), where("company_code", "==", appUser.company_code), where("is_approved", "==", true));
        const snap = await getDocs(q);
        const staff = snap.docs.map(d => ({ id: d.id, ...d.data() } as any)).filter((s: any) => {
          if (s.id === appUser.uid) return false;
          const sRank = (s.rank as RankType) || '사원';
          const uRank = (appUser.rank as RankType) || '사원';
          const isHQAdmin = (RankWeight[sRank] ?? 10) >= 50 || s.role === 'master';
          const isSameBranchHigherRank = s.branch === appUser.branch && (RankWeight[sRank] ?? 10) >= (RankWeight[uRank] ?? 10);
          return isHQAdmin || isSameBranchHigherRank;
        });
        setAvailableStaff(staff);

        const defaults = staff.filter((s: any) => s.branch === appUser.branch && ['대리', '과장', '부장'].includes(s.rank));
        const defaultIds = defaults.map((s: any) => s.id);
        defaultIds.sort((a, b) => {
          const staffA = staff.find((s: any) => s.id === a);
          const staffB = staff.find((s: any) => s.id === b);
          const rankA = (staffA?.rank as RankType) || '사원';
          const rankB = (staffB?.rank as RankType) || '사원';
          return (RankWeight[rankA] ?? 10) - (RankWeight[rankB] ?? 10);
        });
        setSelectedApproverIds(defaultIds);
      } catch (err) {
        console.error("Staff fetch error", err);
      }
    };
    fetchStaff();
  }, [appUser, isOpen]);

  const handleApproverSelect = (uid: string) => {
    if (!uid || selectedApproverIds.includes(uid)) return;
    const newIds = [...selectedApproverIds, uid];
    newIds.sort((a, b) => {
      const staffA = availableStaff.find(s => s.id === a);
      const staffB = availableStaff.find(s => s.id === b);
      const rankA = (staffA?.rank as RankType) || '사원';
      const rankB = (staffB?.rank as RankType) || '사원';
      return (RankWeight[rankA] ?? 10) - (RankWeight[rankB] ?? 10);
    });
    setSelectedApproverIds(newIds);
  };

  const handleRemoveApprover = (uid: string) => {
    setSelectedApproverIds(prev => prev.filter(id => id !== uid));
  };

  return {
    availableStaff,
    selectedApproverIds,
    setSelectedApproverIds,
    handleApproverSelect,
    handleRemoveApprover,
    idempotencyKey,
    refreshIdempotencyKey: () => setIdempotencyKey(crypto.randomUUID())
  };
}
