import { describe, expect, it } from 'vitest';
import { getBillingConfig } from './billing';

const supplier = {
  corp_num: '9876543210', corp_name: '납품사', ceo_name: '공급대표',
  addr: '시험용 사업장', email: 'supplier@example.test',
};

describe('결제 공통 설정', () => {
  it('환경변수가 없을 때 기존 주문명·품목명·공급자를 유지한다', () => {
    const config = getBillingConfig({});
    expect(config.activationOrderName).toBe('COBIL 정기구독 결제');
    expect(config.renewalOrderName).toBe('COBIL 정기구독 갱신');
    expect(config.subscriptionItemName).toBe('COBIL-ONE 월간 구독료');
    expect(config.supplierInfo?.corp_num === '1432902140').toBe(true);
    expect(config.supplierInfo?.corp_name === '코빌(COBIL)').toBe(true);
    expect(config.supplierInfo?.ceo_name === '정지우').toBe(true);
    expect(config.supplierInfo?.addr === '부산광역시 사상구 백양대로 880, 113동 501호(모라동, 우신아파트)').toBe(true);
    expect(config.supplierInfo?.email === 'codingbuilder@cobil.kr').toBe(true);
  });

  it('납품 설정 하나로 두 주문명·품목·공급자를 교체한다', () => {
    expect(getBillingConfig({
      BILLING_SHOP_NAME: ' ACME ', BILLING_SUBSCRIPTION_ITEM_NAME: ' ACME 월 이용료 ',
      BILLING_SUPPLIER_INFO: JSON.stringify({ ...supplier, corp_num: '987-65-43210' }),
    })).toEqual({
      activationOrderName: 'ACME 정기구독 결제', renewalOrderName: 'ACME 정기구독 갱신',
      subscriptionItemName: 'ACME 월 이용료', supplierInfo: supplier,
    });
  });

  it.each(['', ' ', 'null', '{}', '[]', 'false', 'bad-json',
    JSON.stringify({ ...supplier, corp_num: '987654321' }),
    JSON.stringify({ ...supplier, corp_num: '9876543210%2C' }),
    JSON.stringify({ ...supplier, ceo_name: null }),
    JSON.stringify({ ...supplier, corp_name: '  ' }),
    JSON.stringify({ ...supplier, addr: '' }),
    JSON.stringify({ ...supplier, email: 'invalid' }),
  ])('명시된 잘못된 공급자 설정 #%#은 기본값으로 돌아가지 않는다', (raw) => {
    expect(getBillingConfig({ BILLING_SUPPLIER_INFO: raw }).supplierInfo).toBeNull();
  });

  it('設定は許可した公開情報だけ返し、呼出し間で変更を共有しない', () => {
    const config = getBillingConfig({ BILLING_SUPPLIER_INFO: JSON.stringify({ ...supplier, secret_key: 'test-only' }) });
    expect(Object.keys(config.supplierInfo!).sort()).toEqual(Object.keys(supplier).sort());
    config.supplierInfo!.corp_name = '変更';
    expect(getBillingConfig({ BILLING_SUPPLIER_INFO: JSON.stringify(supplier) }).supplierInfo).toEqual(supplier);
  });
});
