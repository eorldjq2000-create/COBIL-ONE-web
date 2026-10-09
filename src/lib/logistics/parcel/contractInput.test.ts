import { describe, expect, it } from 'vitest';
import {
  parseContractCreateInput,
  parseContractUpdateInput,
} from './contractInput';

const validSender = {
  name: '홍길동',
  phone: '010-1234-5678',
  zip: '06000',
  address: '서울특별시 강남구 테헤란로 123',
  address_detail: '4층',
};

// 123-45-67890 은 profileSchema.ts 에서 테스트용 허용 번호
const validBizNo = '123-45-67890';

describe('contractInput validation', () => {
  it('EPOST 계약 생성 정상', () => {
    const res = parseContractCreateInput({
      carrier_code: 'EPOST',
      issuer: 'epost',
      biz_reg_no: validBizNo,
      contract_code: 'CTR-12345',
      customer_no: 'CUST001',
      sender: validSender,
      default_fare_type: 'CREDIT',
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.carrier_code).toBe('EPOST');
      expect(res.data.biz_reg_no).toBe('1234567890');
      expect(res.data.customer_no).toBe('CUST001');
      expect(res.data.default_fare_type).toBe('CREDIT');
    }
  });

  it('CJ 계약 생성 시 goodsflow 허용', () => {
    const res = parseContractCreateInput({
      carrier_code: 'CJ',
      issuer: 'goodsflow',
      biz_reg_no: validBizNo,
      contract_code: 'CJ-999',
      sender: validSender,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.carrier_code).toBe('CJ');
      expect(res.data.default_fare_type).toBe('CREDIT');
    }
  });

  it('CJ에 issuer=epost 전달 시 400 ISSUER_NOT_SUPPORTED', () => {
    const res = parseContractCreateInput({
      carrier_code: 'CJ',
      issuer: 'epost',
      biz_reg_no: validBizNo,
      contract_code: 'CJ-999',
      sender: validSender,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('ISSUER_NOT_SUPPORTED');
    }
  });

  it('사업자번호 체크섬 실패 시 400 INVALID_BIZ_NO', () => {
    const res = parseContractCreateInput({
      carrier_code: 'EPOST',
      issuer: 'epost',
      biz_reg_no: '1234567899',
      contract_code: 'CTR-123',
      customer_no: 'CUST1',
      sender: validSender,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('INVALID_BIZ_NO');
    }
  });

  it('전각 및 하이픈 사업자번호 정규화 지원', () => {
    // １２３－４５－６７８９０ (전각)
    const fullWidth = '１２３－４５－６７８９０';
    const res = parseContractCreateInput({
      carrier_code: 'EPOST',
      issuer: 'epost',
      biz_reg_no: fullWidth,
      contract_code: 'CTR-123',
      customer_no: 'CUST1',
      sender: validSender,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.biz_reg_no).toBe('1234567890');
    }
  });

  it('EPOST에 customer_no 누락 시 400 CUSTOMER_NO_REQUIRED', () => {
    const res = parseContractCreateInput({
      carrier_code: 'EPOST',
      issuer: 'epost',
      biz_reg_no: validBizNo,
      contract_code: 'CTR-123',
      sender: validSender,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('CUSTOMER_NO_REQUIRED');
    }
  });

  it('금지된 필드(company_code, approval, in_flight, active, 모르는 키) 포함 시 400', () => {
    const forbiddenKeys = ['company_code', 'approval', 'in_flight', 'active', 'random_field'];
    for (const key of forbiddenKeys) {
      const res = parseContractCreateInput({
        carrier_code: 'CJ',
        issuer: 'goodsflow',
        biz_reg_no: validBizNo,
        contract_code: 'CJ-001',
        sender: validSender,
        [key]: 'forbidden_value',
      });
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.code).toBe('INVALID_INPUT');
      }
    }
  });

  it('sender 유효성 실패 시 400 INVALID_SENDER', () => {
    const res = parseContractCreateInput({
      carrier_code: 'CJ',
      issuer: 'goodsflow',
      biz_reg_no: validBizNo,
      contract_code: 'CJ-001',
      sender: { name: '', phone: '123' },
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('INVALID_SENDER');
    }
  });

  it('PATCH: updated_at 필수 및 유효성 검사', () => {
    const noUpdated = parseContractUpdateInput('CJ', { active: true });
    expect(noUpdated.ok).toBe(false);
    if (!noUpdated.ok) {
      expect(noUpdated.code).toBe('INVALID_INPUT');
    }

    const validUpdate = parseContractUpdateInput('CJ', {
      updated_at: '2026-10-10T00:00:00.000Z',
      active: true,
      default_fare_type: 'COLLECT',
    });
    expect(validUpdate.ok).toBe(true);
    if (validUpdate.ok) {
      expect(validUpdate.data.active).toBe(true);
      expect(validUpdate.data.default_fare_type).toBe('COLLECT');
    }
  });
});
