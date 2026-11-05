import { NextResponse } from 'next/server';

export class AddonRequiresCardError extends Error {
  name = 'AddonRequiresCardError';
}

export const ADDON_CARD_REQUIRED_PAYLOAD = {
  error: 'ADDON_REQUIRES_CARD',
  message: '부가 옵션은 카드 결제로만 구매·갱신할 수 있습니다',
};

export function checkAddonInRequest(selectedModules: any, body: any): NextResponse | null {
  const hasAddonInSelected = Object.entries(selectedModules || {}).some(([k, v]) => {
    if (!k.startsWith('addon_')) return false;
    if (v === false || v === null || v === undefined) return false;
    return true;
  });
  const rawAddonMap: Record<string, unknown> = body?.addonQuantities || body?.addon_quantities || {};
  const hasAddonInQuantities = Object.entries(rawAddonMap).some(([k, v]) => {
    if (!k.startsWith('addon_')) return false;
    if (v === false || v === null || v === undefined) return false;
    return true;
  });
  if (hasAddonInSelected || hasAddonInQuantities) {
    return NextResponse.json(ADDON_CARD_REQUIRED_PAYLOAD, { status: 400 });
  }
  return null;
}

export function assertNoActiveAddons(activeModules: any): void {
  const hasActiveAddon = Object.entries(activeModules || {}).some(
    ([k, v]: [string, any]) => k.startsWith('addon_') && v?.status === 'ACTIVE'
  );
  if (hasActiveAddon) {
    throw new AddonRequiresCardError('부가 옵션은 카드 결제로만 구매·갱신할 수 있습니다');
  }
}

export function isAddonRequiresCardError(error: any): boolean {
  return error instanceof AddonRequiresCardError || error?.message === 'ADDON_REQUIRES_CARD';
}
