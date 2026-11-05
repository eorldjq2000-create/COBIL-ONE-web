import type { FlatRateProvider } from '@/lib/finance/taxInvoice/flatRateProvider';
import { createMockFlatRateProvider } from '@/lib/finance/taxInvoice/flatRateMockProvider';
import { requireCorpNum } from '@/lib/finance/requireCorpNum';

export interface SyncAddonsParams {
  db: any;
  company_code: string;
  activeModules: Record<string, any>;
  previousModules?: Record<string, any>;
  provider?: FlatRateProvider;
}

export interface SyncAddonsResult {
  success: boolean;
  hometaxSynced?: boolean;
  errors: string[];
}

/**
 * 결제 확정 또는 만료 후 팝빌 정액제 신청/해지 동기화 (SPEC §3)
 * - 옵션 결제 확정 후 팝빌 홈택스 정액제 신청
 * - 실패 시 옵션 자체는 유지하되 "연동 준비 중(PENDING_PROVISIONING)" 상태 기록 및 관리자 알림
 * - 해지/만료 시 팝빌 정액제 해지 요청
 */
export async function syncAddonsWithFlatRateProvider(
  params: SyncAddonsParams
): Promise<SyncAddonsResult> {
  const { db, company_code, activeModules, previousModules = {}, provider = createMockFlatRateProvider() } = params;
  const errors: string[] = [];
  let hometaxSynced = false;

  const companyRef = db.collection('Companies').doc(company_code);
  const companySnap = await companyRef.get();
  if (!companySnap.exists) {
    return { success: false, errors: ['COMPANY_NOT_FOUND'] };
  }
  const companyData = companySnap.data() || {};

  const hometaxNowActive = activeModules?.addon_hometax?.status === 'ACTIVE';
  const hometaxWasActive = previousModules?.addon_hometax?.status === 'ACTIVE';

  if (hometaxNowActive && !hometaxWasActive) {
    const corpNum = requireCorpNum(companyData);
    if (!corpNum) {
      return { success: false, errors: ['BIZ_NO_REQUIRED'] };
    }

    try {
      const res = await provider.applyHometaxFlatRate(corpNum);
      if (res.ok) {
        hometaxSynced = true;
        await companyRef.update({
          'activeModules.addon_hometax.sync_status': 'SYNCED',
          'activeModules.addon_hometax.synced_at': new Date().toISOString(),
        });
      } else {
        errors.push(res.message || 'HOMETAX_SYNC_FAILED');
        await companyRef.update({
          'activeModules.addon_hometax.sync_status': 'PENDING_PROVISIONING',
          'activeModules.addon_hometax.sync_error': res.message || 'POPBILL_ERROR',
        });
      }
    } catch (err: any) {
      errors.push(err.message || 'HOMETAX_SYNC_EXCEPTION');
      await companyRef.update({
        'activeModules.addon_hometax.sync_status': 'PENDING_PROVISIONING',
        'activeModules.addon_hometax.sync_error': err.message || 'EXCEPTION',
      });
    }
  } else if (!hometaxNowActive && hometaxWasActive) {
    const corpNum = requireCorpNum(companyData);
    if (!corpNum) {
      return { success: false, errors: ['BIZ_NO_REQUIRED'] };
    }

    try {
      const res = await provider.cancelHometaxFlatRate(corpNum);
      if (res.ok) {
        hometaxSynced = true;
        await companyRef.update({
          'activeModules.addon_hometax.sync_status': 'CANCELLED',
          'activeModules.addon_hometax.cancelled_at': new Date().toISOString(),
        });
      } else {
        errors.push(res.message || 'HOMETAX_CANCEL_FAILED');
      }
    } catch (err: any) {
      errors.push(err.message || 'HOMETAX_CANCEL_EXCEPTION');
    }
  }

  return {
    success: errors.length === 0,
    hometaxSynced,
    errors,
  };
}
