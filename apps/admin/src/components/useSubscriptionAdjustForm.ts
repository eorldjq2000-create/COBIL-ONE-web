"use client";

import { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { logAdminAction } from '@/lib/auditLogger';
import { formatKstDate } from '@/lib/kst';
import { SubscriptionTargetData, resolveInitialSubscriptionStatus } from './subscriptionAdjustTypes';

interface UseSubscriptionAdjustFormProps {
  isOpen: boolean;
  onClose: () => void;
  targetData: SubscriptionTargetData | null;
  targetType: 'company' | 'user';
  onSuccess?: () => void;
}

export function useSubscriptionAdjustForm({
  isOpen,
  onClose,
  targetData,
  targetType,
  onSuccess,
}: UseSubscriptionAdjustFormProps) {
  const { currentUser } = useAuth();
  const [isLoading, setIsLoading] = useState(false);
  const [subscriptionStatus, setSubscriptionStatus] = useState('EXPIRED');
  const [endDate, setEndDate] = useState<string>('');
  const [maxUsers, setMaxUsers] = useState<number>(5);
  const [serviceCredits, setServiceCredits] = useState<number>(0);
  const [activeModules, setActiveModules] = useState<Record<string, boolean>>({});
  const [moduleSeats, setModuleSeats] = useState<Record<string, { extra: number }>>({});

  useEffect(() => {
    if (isOpen && targetData) {
      setSubscriptionStatus(resolveInitialSubscriptionStatus(targetData.subscriptionStatus));
      const limit = targetData.maxUsers || targetData.maxStaff || targetData.staffLimit || 5;
      setMaxUsers(limit);
      setServiceCredits(targetData.serviceCredits || 0);
      setModuleSeats({});
      if (targetData.activeModules) {
        const currentSelection: Record<string, boolean> = {};
        Object.entries(targetData.activeModules).forEach(([key, val]) => {
          if (typeof val === 'object' && val !== null && (val.status === 'ACTIVE' || val.status === 'TRIAL')) {
            currentSelection[key] = true;
          } else if (val === true) {
            currentSelection[key] = true;
          }
        });
        setActiveModules(currentSelection);
      } else {
        setActiveModules({ core: true, scm: true });
      }
      if (targetData.subscription_end_date) {
        setEndDate(formatKstDate(targetData.subscription_end_date));
      } else {
        setEndDate('');
      }
    }
  }, [isOpen, targetData]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetData) return;
    if (!confirm('구독 정보, 인원 한도 및 크레딧을 정말로 변경하시겠습니까?')) return;

    setIsLoading(true);
    try {
      const token = await currentUser?.getIdToken();
      const response = await fetch('/api/admin/update-subscription', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          targetType,
          targetId: targetData.id,
          activeModules,
          billingCycle: 'MONTHLY',
          maxUsers: Number(maxUsers),
          serviceCredits: Number(serviceCredits),
          subscriptionStatus,
          subscription_end_date: endDate || null,
          moduleSeats: Object.keys(moduleSeats).length ? moduleSeats : undefined,
        })
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || 'Failed to update subscription');
      }

      const targetName = targetType === 'company' ? targetData.company_name : targetData.user_name || targetData.email;
      await logAdminAction(
        'UPDATE_SUBSCRIPTION',
        targetData.id,
        `${targetName}의 구독/인원한도 변경 (월간, 인원한도: ${maxUsers}명)`
      );

      toast.success('구독 정보 및 인원 한도가 성공적으로 변경되었습니다.');
      if (onSuccess) onSuccess();
      onClose();
    } catch (error: any) {
      console.error(error);
      toast.error(`오류 발생: ${error.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  return {
    isLoading,
    subscriptionStatus, setSubscriptionStatus,
    endDate, setEndDate,
    maxUsers, setMaxUsers,
    serviceCredits, setServiceCredits,
    activeModules, setActiveModules,
    moduleSeats, setModuleSeats,
    handleSubmit,
  };
}
