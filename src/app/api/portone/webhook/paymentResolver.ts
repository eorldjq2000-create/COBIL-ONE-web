import { getAdminDb } from '@/lib/firebase-admin';
import { validateSubscriptionPayment } from '@/lib/billing/paymentValidation';
import { MODULE_CATALOG, MODULE_IDS as CATALOG_MODULE_IDS } from '@/lib/subscription/moduleCatalog';
import { computeSubscriptionTotal } from '@/lib/billing/subscriptionPricing';
import { MODULE_IDS, ModuleId, getSeatPriceKey } from '@/lib/billing/seatPolicy';

const ALLOWED = new Set<string>(CATALOG_MODULE_IDS);

export interface PendingPaymentResult {
  pendingData?: any;
  earlyResponse?: { message: string; status: number };
  errorResponse?: { error: string; status: number };
}

function calculateExpectedRenewalAmount(companyData: any, pricingCfg: Record<string, any>): number {
  const activeModules = companyData?.activeModules || {};
  const activeIds = MODULE_IDS.filter((m) => activeModules[m]?.status === 'ACTIVE');
  if (activeIds.length === 0) return 0;

  const modules = MODULE_CATALOG.map((def) => {
    const rawPrice = pricingCfg[def.priceKey];
    const base = typeof rawPrice === 'number' ? rawPrice : def.price;
    const rawDiscount = pricingCfg[def.discountKey];
    const discount = typeof rawDiscount === 'number' ? rawDiscount : 0;
    return { id: def.id, price: base * (1 - discount / 100), required: false };
  });

  const selectedMap: Record<string, boolean> = {};
  for (const m of activeIds) selectedMap[m] = true;

  const mSeats = (companyData.moduleSeats || {}) as Record<string, Record<string, any>>;
  let extraAmount = 0;
  for (const m of activeIds) {
    const extraCount = Number(mSeats[m]?.extra || 0);
    const unitPrice = Number(mSeats[m]?.extraUnitPrice ?? pricingCfg[getSeatPriceKey(m as ModuleId)] ?? 0);
    if (extraCount > 0 && unitPrice > 0) extraAmount += extraCount * unitPrice;
  }

  const subTotal = computeSubscriptionTotal(modules, selectedMap, 0, ALLOWED, extraAmount);
  return subTotal.finalPrice;
}

export async function resolvePendingPayment(
  paymentId: string,
  paymentData: any,
  amountPaid: number
): Promise<PendingPaymentResult> {
  const pendingRef = getAdminDb().collection('PendingPayments').doc(paymentId);
  const pendingSnap = await pendingRef.get();

  if (!pendingSnap.exists) {
    const customerId = paymentData.customer?.id;
    if (!customerId) {
      return { earlyResponse: { message: 'Pending payment not found and no customerId in payment. Ignore.', status: 200 } };
    }

    const userSnap = await getAdminDb().collection('Users').doc(customerId).get();
    if (!userSnap.exists) return { earlyResponse: { message: 'Customer not found. Ignore.', status: 200 } };

    const company_code_found = userSnap.data()?.company_code;
    if (!company_code_found) return { earlyResponse: { message: 'Company code not found. Ignore.', status: 200 } };

    const companySnap = await getAdminDb().collection('Companies').doc(company_code_found).get();
    if (!companySnap.exists) return { earlyResponse: { message: 'Company not found. Ignore.', status: 200 } };

    const companyData = companySnap.data();
    if (!companyData?.auto_renew || !companyData?.billingKey) {
      return { earlyResponse: { message: 'Company is not actively subscribed. Ignore.', status: 200 } };
    }

    const pricingSnap = await getAdminDb().collection('SystemConfig').doc('Pricing').get();
    const pricingCfg = pricingSnap.exists ? (pricingSnap.data() as Record<string, any>) : {};
    const expectedAmount = calculateExpectedRenewalAmount(companyData, pricingCfg);
    if (expectedAmount > 0 && amountPaid !== expectedAmount) {
      console.error(`Renewal amount mismatch: expected ${expectedAmount}, got ${amountPaid}`);
      await getAdminDb().collection('payments').doc(paymentId).set({
        payment_id: paymentId,
        uid: customerId,
        company_code: company_code_found,
        amount: amountPaid,
        expected_amount: expectedAmount,
        status: 'RENEWAL_AMOUNT_MISMATCH_REFUND_REQUIRED',
        error: 'RENEWAL_AMOUNT_MISMATCH',
        portone_data: paymentData || null,
        created_at: new Date(),
      });
      return { earlyResponse: { message: 'Renewal amount mismatch. Refund required recorded.', status: 200 } };
    }

    return {
      pendingData: {
        company_code: company_code_found,
        planType: companyData.planType,
        uid: customerId,
        selectedPlan: companyData.maxStaff,
        billingCycle: 'MONTHLY',
        isRenewal: true,
        billingKey: companyData.billingKey,
      },
    };
  }

  const pendingData = pendingSnap.data() as Record<string, unknown>;

  // AI 토큰 구매 웹훅 분기 (REVIEW #2)
  if (pendingData?.type === 'ai_token_purchase') {
    if (pendingData.status === 'SUCCESS') {
      return { earlyResponse: { message: 'Already processed payment', status: 200 } };
    }
    if (pendingData.amount_source !== 'server') {
      return { errorResponse: { error: 'Invalid pending payment', status: 400 } };
    }
    if (pendingData.amount !== amountPaid) {
      console.error(`Token webhook amount mismatch: expected ${pendingData.amount}, got ${amountPaid}`);
      return { errorResponse: { error: 'Amount mismatch', status: 400 } };
    }
    return { pendingData };
  }

  if (pendingData.status === 'SUCCESS') {
    return { earlyResponse: { message: 'Already processed payment', status: 200 } };
  }
  if (typeof pendingData.status === 'string' && pendingData.status.endsWith('_REQUIRED')) {
    return { earlyResponse: { message: `Already recorded ${pendingData.status}`, status: 200 } };
  }

  if (!pendingData.expires_at) {
    if (paymentData?.status === 'PAID') {
      await pendingRef.update({
        status: 'LEGACY_PENDING_REVIEW_REQUIRED',
        error: 'LEGACY_PENDING_NO_EXPIRES_AT',
        updated_at: new Date(),
      });
      return { earlyResponse: { message: 'Legacy pending payment without expires_at. Review required recorded.', status: 200 } };
    }
    return { errorResponse: { error: 'Invalid pending payment (no expires_at)', status: 400 } };
  }

  const validation = validateSubscriptionPayment(pendingData, paymentData, {
    isWebhook: true,
    requireCustomerId: true,
  });
  if (!validation.valid) {
    if (validation.error === 'ALREADY_PROCESSED') {
      return { earlyResponse: { message: 'Already processed payment', status: 200 } };
    }
    if (validation.code === 'EXPIRED_PAID_REFUND_REQUIRED') {
      await pendingRef.update({
        status: 'EXPIRED_PAID_REFUND_REQUIRED',
        error: 'PAYMENT_EXPIRED',
        updated_at: new Date(),
      });
      return { errorResponse: { error: 'Expired pending payment', status: 400 } };
    }
    if (validation.error === 'AMOUNT_MISMATCH') {
      console.error(`Amount mismatch in webhook: expected ${pendingData.amount}, got ${amountPaid}`);
      return { errorResponse: { error: 'Amount mismatch', status: 400 } };
    }
    if (validation.error === 'PAYMENT_EXPIRED') {
      return { errorResponse: { error: 'Expired pending payment', status: 400 } };
    }
    return { errorResponse: { error: 'Invalid pending payment', status: validation.status || 400 } };
  }

  return { pendingData };
}
