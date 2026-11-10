import { toast } from 'sonner';
import { apiFetch } from '@/lib/apiClient';
import { parseUsageResponse } from '@/components/settings/usage/usageView.logic';
import { countNewlyTracked, expectedRefreshCoins } from '@/lib/usage/trackingRefreshNotice';
import { confirmChargeToast } from './confirmChargeToast';
import { issueErrorText } from './issueForm.logic';

export interface RunTrackingRefreshParams {
  shipmentId: string;
  waybills: readonly unknown[];
  t: (k: string) => string;
  idempotencyKey?: string;
}

export interface RunTrackingRefreshResult {
  status: 'DONE' | 'MANUAL' | 'CANCELLED' | 'FAILED';
  waybills: any[] | null;
}

export async function runTrackingRefresh(
  a: RunTrackingRefreshParams
): Promise<RunTrackingRefreshResult> {
  let usageOk = false;
  let expectedCoins = 0;

  try {
    const usageRes = await apiFetch('/api/v2/usage/monthly', { method: 'GET' });
    if (usageRes.ok) {
      const json = await usageRes.json().catch(() => null);
      const parsed = parseUsageResponse(json);
      if (parsed) {
        usageOk = true;
        const newlyTracked = countNewlyTracked(a.waybills, parsed.current_month);
        expectedCoins = expectedRefreshCoins(parsed.features.parcel_tracking, newlyTracked);
      }
    }
  } catch {
    usageOk = false;
  }

  if (usageOk) {
    if (expectedCoins > 0) {
      const confirmed = await confirmChargeToast(expectedCoins, a.t);
      if (!confirmed) {
        return { status: 'CANCELLED', waybills: null };
      }
    }
  } else {
    const confirmed = await confirmChargeToast(
      null,
      a.t,
      a.t('요금 확인에 실패했습니다. 계속하면 요금이 부과될 수 있습니다')
    );
    if (!confirmed) {
      return { status: 'CANCELLED', waybills: null };
    }
  }

  let res: Response;
  let body: any = null;
  try {
    const headers: Record<string, string> = {
      'Idempotency-Key': a.idempotencyKey || crypto.randomUUID(),
    };
    res = await apiFetch(`/api/v2/shipments/${a.shipmentId}/tracking-refresh`, {
      method: 'POST',
      headers,
    });
    body = await res.json().catch(() => null);
  } catch {
    toast.error(a.t('추적 갱신에 실패했습니다.'));
    return { status: 'FAILED', waybills: null };
  }

  if (res.ok) {
    if (body?.mode === 'manual') {
      toast.info(a.t('택배사 연동이 꺼져 있습니다. 번호만 관리됩니다.'));
      return { status: 'MANUAL', waybills: null };
    }

    if (typeof body?.charged_coins === 'number' && body.charged_coins > 0) {
      toast.success(
        a.t('추적 상태가 갱신되었습니다. {k}코인이 차감되었습니다.').replace(
          '{k}',
          String(body.charged_coins)
        )
      );
    } else {
      toast.success(a.t('추적 상태가 갱신되었습니다.'));
    }

    return {
      status: 'DONE',
      waybills: Array.isArray(body?.waybills) ? body.waybills : null,
    };
  }

  const errorCode = typeof body?.code === 'string' ? body.code : null;
  toast.error(issueErrorText(errorCode, a.t));
  return { status: 'FAILED', waybills: null };
}
