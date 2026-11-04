import { NextResponse } from 'next/server';
import type { AddonId } from '../subscription/moduleCatalog';

export interface AddonGateOk {
  ok: true;
  qty: number;
  activeModule: Record<string, unknown>;
}

export interface AddonGateFail {
  ok: false;
  status: 403;
  code: 'ADDON_REQUIRED' | 'ADDON_QTY_EXCEEDED';
  message: string;
  allowedQty?: number;
  requestedQty?: number;
}

export type AddonGateResult = AddonGateOk | AddonGateFail;

export interface RequireAddonOpts {
  qty?: number;
  db?: any;
}

/**
 * 연동 부가 옵션 기능 게이트 (SPEC §2)
 * - BANK-1, HTAX-1 자동수집 API 첫 줄에서 호출
 * - 옵션 미구독 시 403 ADDON_REQUIRED 반환 (키 없음 409보다 우선)
 * - 은행 계좌 수 초과 시 403 ADDON_QTY_EXCEEDED 반환
 */
export async function requireAddon(
  companyOrCode: string | Record<string, any> | null | undefined,
  addonId: AddonId,
  opts?: RequireAddonOpts
): Promise<AddonGateResult> {
  let companyData: Record<string, any> | null = null;

  if (typeof companyOrCode === 'string') {
    const db = opts?.db ?? (await import('@/lib/firebase-admin')).getAdminDb();
    const docSnap = await db.collection('Companies').doc(companyOrCode).get();
    if (!docSnap.exists) {
      return {
        ok: false,
        status: 403,
        code: 'ADDON_REQUIRED',
        message: '회사 정보를 찾을 수 없거나 연동 부가 옵션이 구독되지 않았습니다.',
      };
    }
    companyData = docSnap.data() || {};
  } else if (companyOrCode && typeof companyOrCode === 'object') {
    companyData = companyOrCode;
  }

  if (!companyData) {
    return {
      ok: false,
      status: 403,
      code: 'ADDON_REQUIRED',
      message: '연동 부가 옵션이 필요합니다.',
    };
  }

  const activeModules = (companyData.activeModules || {}) as Record<string, any>;
  const addon = activeModules[addonId];

  if (!addon || addon.status !== 'ACTIVE') {
    return {
      ok: false,
      status: 403,
      code: 'ADDON_REQUIRED',
      message: '해당 기능을 사용하려면 연동 부가 옵션 구독이 필요합니다.',
    };
  }

  const allowedQty = Number(addon.qty || 1);
  if (typeof opts?.qty === 'number' && opts.qty > allowedQty) {
    return {
      ok: false,
      status: 403,
      code: 'ADDON_QTY_EXCEEDED',
      message: '등록 가능한 계좌 수를 초과했습니다. 연동 옵션에서 수량을 추가하세요.',
      allowedQty,
      requestedQty: opts.qty,
    };
  }

  return {
    ok: true,
    qty: allowedQty,
    activeModule: addon,
  };
}

export function toAddonResponse(result: AddonGateResult): NextResponse | null {
  if (result.ok) return null;
  return NextResponse.json(
    {
      error: result.code,
      message: result.message,
      ...(result.allowedQty !== undefined ? { allowedQty: result.allowedQty, requestedQty: result.requestedQty } : {}),
    },
    { status: result.status }
  );
}
