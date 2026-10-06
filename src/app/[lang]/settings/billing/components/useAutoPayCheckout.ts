'use client';

import { useEffect } from 'react';
import { toast } from 'sonner';
import { BILLING_CONSENT_VERSION } from '@/lib/legal/policyVersions';
import { CheckoutConsent } from '@/components/billing/CheckoutConsentBox';
import { useFeatureFlags } from '@/contexts/FeatureFlagContext';

declare global {
  interface Window {
    PortOne?: {
      requestPayment: (request: Record<string, unknown>) => Promise<{ code?: string; message?: string }>;
      requestIssueBillingKey?: (request: Record<string, unknown>) => Promise<{ code?: string; message?: string; billingKey?: string }>;
    };
  }
}

export interface CustomerInfo {
  customerId?: string;
  fullName?: string;
  email?: string;
}

export interface UseAutoPayCheckoutOptions {
  apiFetch?: (url: string, options?: RequestInit) => Promise<Response>;
  t?: (key: string) => string;
  consent?: CheckoutConsent;
}

export function useAutoPayCheckout(options: UseAutoPayCheckoutOptions = {}) {
  const { apiFetch = (url, opts) => fetch(url, opts), t = (k) => k, consent } = options;
  const { isAutoPayReady } = useFeatureFlags();

  const run = async (paymentId: string, customer: CustomerInfo, runConsent?: CheckoutConsent) => {
    if (isAutoPayReady === false) return;
    const effConsent = runConsent || consent;
    if (effConsent && (effConsent.payMethod !== 'auto' || !effConsent.autoAgreed || !effConsent.agreed)) return;

    const storeId = process.env.NEXT_PUBLIC_PORTONE_STORE_ID;
    const channelKey = process.env.NEXT_PUBLIC_PORTONE_BILLING_CHANNEL_KEY;
    if (!channelKey) return;

    if (!window.PortOne?.requestIssueBillingKey) {
      toast.error(t('결제 모듈을 불러올 수 없습니다. 화면을 새로고침해 주세요.'));
      return;
    }

    try {
      sessionStorage.setItem('cobil_autopay_pending', JSON.stringify({ paymentId, version: BILLING_CONSENT_VERSION }));
    } catch {}

    const redirectUrl = typeof window !== 'undefined' && window.location?.href ? window.location.href : '';
    const res = await window.PortOne.requestIssueBillingKey({
      storeId,
      channelKey,
      billingKeyMethod: 'CARD',
      issueName: '코빌원 정기구독 자동결제',
      customer: { customerId: customer.customerId || 'guest', fullName: customer.fullName || '고객', email: customer.email || '' },
      redirectUrl,
    });

    if (res?.code) {
      try { sessionStorage.removeItem('cobil_autopay_pending'); } catch {}
      toast.error(res.message || t('자동결제 카드 등록에 실패했습니다.'));
      return;
    }

    if (res?.billingKey) {
      try {
        const activateRes = await apiFetch('/api/portone/billing-key/activate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ paymentId, billingKey: res.billingKey, consent: { version: BILLING_CONSENT_VERSION } }),
        });
        const data = await activateRes.json().catch(() => ({}));
        if (activateRes.ok) {
          try { sessionStorage.removeItem('cobil_autopay_pending'); } catch {}
          if (data?.auto_pay_registered === false) {
            toast.error(t('결제는 완료됐지만 자동결제 등록이 안 됐습니다. 구독 설정에서 다시 등록해 주세요.'));
          } else {
            toast.success(t('자동결제 등록 및 구독 결제가 완료되었습니다.'));
          }
        } else {
          toast.error(data?.message || data?.error || t('자동결제 등록 중 오류가 발생했습니다.'));
        }
      } catch (err: any) {
        toast.error(err?.message || t('자동결제 등록 중 오류가 발생했습니다.'));
      }
    }
  };

  const resumeFromRedirect = async (customQuery?: URLSearchParams) => {
    if (isAutoPayReady === false) return;
    if (typeof window === 'undefined') return;
    const searchParams = customQuery || (window.location?.search ? new URLSearchParams(window.location.search) : new URLSearchParams());
    const code = searchParams.get('code');
    const billingKey = searchParams.get('billingKey');

    const cleanQueryParams = () => {
      if (typeof window !== 'undefined' && window.history && window.location) {
        try {
          const url = new URL(window.location.href);
          let changed = false;
          if (url.searchParams.has('code')) { url.searchParams.delete('code'); changed = true; }
          if (url.searchParams.has('billingKey')) { url.searchParams.delete('billingKey'); changed = true; }
          if (changed) window.history.replaceState({}, '', url.toString());
        } catch {}
      }
    };

    if (code) {
      try { sessionStorage.removeItem('cobil_autopay_pending'); } catch {}
      cleanQueryParams();
      toast.error(searchParams.get('message') || t('자동결제 카드 등록에 실패했습니다.'));
      return;
    }

    if (billingKey) {
      cleanQueryParams();
      let pending: { paymentId?: string; version?: string } | null = null;
      try {
        const raw = sessionStorage.getItem('cobil_autopay_pending');
        if (raw) pending = JSON.parse(raw);
      } catch {}
      if (!pending?.paymentId) return;

      try {
        const activateRes = await apiFetch('/api/portone/billing-key/activate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ paymentId: pending.paymentId, billingKey, consent: { version: pending.version || BILLING_CONSENT_VERSION } }),
        });
        const data = await activateRes.json().catch(() => ({}));
        if (activateRes.ok) {
          try { sessionStorage.removeItem('cobil_autopay_pending'); } catch {}
          if (data?.auto_pay_registered === false) {
            toast.error(t('결제는 완료됐지만 자동결제 등록이 안 됐습니다. 구독 설정에서 다시 등록해 주세요.'));
          } else {
            toast.success(t('자동결제 등록 및 구독 결제가 완료되었습니다.'));
          }
        } else {
          toast.error(data?.message || data?.error || t('자동결제 등록 중 오류가 발생했습니다.'));
        }
      } catch (err: any) {
        cleanQueryParams();
        toast.error(err?.message || t('자동결제 등록 중 오류가 발생했습니다.'));
      }
    }
  };

  useEffect(() => {
    resumeFromRedirect();
  }, []);

  return { run, resumeFromRedirect };
}
