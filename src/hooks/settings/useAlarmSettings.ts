"use client";

import { useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { v2Fetch } from "@/lib/v2/client";

export function useAlarmSettings() {
  const { appUser } = useAuth();
  const companyCode = appUser?.company_code;
  const idempotencyKeyRef = useRef<string>(crypto.randomUUID());

  const [enableAbnormalQty, setEnableAbnormalQty] = useState(true);
  const [abnormalQtyThreshold, setAbnormalQtyThreshold] = useState(100);
  const [isSavingAlarms, setIsSavingAlarms] = useState(false);
  const [scheduledPlan, setScheduledPlan] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!companyCode) return;

    (async () => {
      try {
        const data = await v2Fetch<{
          settings: Array<{ setting_key: string; value: any }>;
        }>('/api/v2/operations/settings', {
          companyId: companyCode,
        });
        if (!active || !data?.settings) return;
        const alarmEntry = data.settings.find(
          (s) => s.setting_key === 'alarm_settings'
        );
        if (alarmEntry?.value) {
          const val = alarmEntry.value as any;
          if (val.enableAbnormalQty !== undefined) {
            setEnableAbnormalQty(Boolean(val.enableAbnormalQty));
          }
          if (val.abnormalQtyThreshold !== undefined) {
            setAbnormalQtyThreshold(Number(val.abnormalQtyThreshold));
          }
          if (val.scheduledPlan !== undefined) {
            setScheduledPlan(val.scheduledPlan);
          }
        }
      } catch (err) {
        console.error('[useAlarmSettings] Failed to fetch settings:', err);
      }
    })();

    return () => {
      active = false;
    };
  }, [companyCode]);

  const handleSaveAlarmSettings = async () => {
    if (!companyCode) return;
    const thresholdNum = Number(abnormalQtyThreshold);
    if (!Number.isInteger(thresholdNum) || thresholdNum < 1 || thresholdNum > 1000000) {
      toast.error("비정상 수량 임계값은 1 ~ 1,000,000 사이의 정수여야 합니다.");
      return;
    }
    setIsSavingAlarms(true);
    try {
      await v2Fetch('/api/v2/operations/settings', {
        method: 'POST',
        companyId: companyCode,
        headers: {
          'Idempotency-Key': idempotencyKeyRef.current,
        },
        body: JSON.stringify({
          setting_key: 'alarm_settings',
          value: {
            enableAbnormalQty: Boolean(enableAbnormalQty),
            abnormalQtyThreshold: thresholdNum,
            scheduledPlan,
          },
        }),
      });
      // 동일 작업 재시도를 위한 멱등키 보존, 성공 시에만 갱신
      idempotencyKeyRef.current = crypto.randomUUID();
      toast.success("알람 설정이 저장되었습니다.");
    } catch (e: any) {
      console.error(e);
      toast.error(e?.message || "알람 설정 저장에 실패했습니다.");
    } finally {
      setIsSavingAlarms(false);
    }
  };

  return {
    enableAbnormalQty,
    setEnableAbnormalQty,
    abnormalQtyThreshold,
    setAbnormalQtyThreshold,
    isSavingAlarms,
    handleSaveAlarmSettings,
    scheduledPlan,
    setScheduledPlan,
  };
}
