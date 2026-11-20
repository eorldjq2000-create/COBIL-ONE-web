import { z } from 'zod';

const supplierSchema = z.object({
  corp_num: z.string().trim().regex(/^(?:[0-9]{10}|[0-9]{3}-[0-9]{2}-[0-9]{5})$/)
    .transform((value) => value.replace(/-/g, '')),
  corp_name: z.string().trim().min(1),
  ceo_name: z.string().trim().min(1),
  addr: z.string().trim().min(1),
  email: z.string().trim().email(),
});

export type BillingSupplierInfo = z.infer<typeof supplierSchema>;
export type BillingEnv = Record<string, string | undefined>;

// 기존 운영값은 환경변수가 생략된 배포에서만 사용한다. 빈 설정은 발행을 차단한다.
const defaultSupplier: BillingSupplierInfo = {
  corp_num: '1432902140',
  corp_name: '코빌(COBIL)',
  ceo_name: '정지우',
  addr: '부산광역시 사상구 백양대로 880, 113동 501호(모라동, 우신아파트)',
  email: 'codingbuilder@cobil.kr',
};

function readSupplier(raw: string | undefined): BillingSupplierInfo | null {
  if (raw === undefined) return { ...defaultSupplier };
  try {
    const result = supplierSchema.safeParse(JSON.parse(raw));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

// 서버 전용 비밀값을 이 설정에 넣거나 반환하지 않는다.
export function getBillingConfig(env: BillingEnv = process.env) {
  const shopName = env.BILLING_SHOP_NAME?.trim() || 'COBIL';
  return {
    activationOrderName: shopName + ' 정기구독 결제',
    renewalOrderName: shopName + ' 정기구독 갱신',
    subscriptionItemName: env.BILLING_SUBSCRIPTION_ITEM_NAME?.trim() || 'COBIL-ONE 월간 구독료',
    supplierInfo: readSupplier(env.BILLING_SUPPLIER_INFO),
  };
}
