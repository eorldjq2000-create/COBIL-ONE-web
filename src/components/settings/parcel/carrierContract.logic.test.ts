import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  canManageContractsUi,
  addableCarriers,
  issuerOptions,
  statusBadge,
  checkedAtLabel,
  formatKstMdHm,
  summaryText,
  buildCreateBody,
  validateCreate,
  buildPatchBody,
  contractErrorText,
  parseContractError,
  fieldOfError,
  type Contract,
  type ContractForm,
} from './carrierContract.logic';

describe('carrierContract.logic', () => {
  const t = (k: string) => k;

  it('1. canManageContractsUi 4행', () => {
    expect(canManageContractsUi({ role: 'master' })).toBe(true);
    expect(canManageContractsUi({ role: 'staff', custom_permissions: { canManageSettings: true } })).toBe(true);
    expect(canManageContractsUi({ role: 'staff', canManageSettings: true })).toBe(false);
    expect(canManageContractsUi({ role: 'viewer' })).toBe(false);
  });

  it('2. addableCarriers & issuerOptions', () => {
    const baseC = (carrier_code: any, active = true): Contract => ({
      carrier_code, issuer: 'goodsflow', biz_reg_no: '123****890', contract_code: 'AB****12',
      sender: { name: 'Kim', phone: '01012345678', zip: '12345', address: 'Seoul' },
      default_fare_type: 'CREDIT', approval: 'APPROVED', approval_message: '',
      approval_checked_at: null, active, has_secret: false, updated_at: '2026-01-01T00:00:00Z',
    });
    expect(addableCarriers(['EPOST','CJ','HANJIN','LOTTE','LOGEN'].map((c) => baseC(c, true)))).toEqual([]);
    expect(addableCarriers([baseC('EPOST', true), baseC('CJ', false)])).toEqual(['CJ', 'HANJIN', 'LOTTE', 'LOGEN']);
    expect(issuerOptions('EPOST')).toEqual(['epost', 'goodsflow']);
    expect(issuerOptions('CJ')).toEqual(['goodsflow']);
  });

  it('3. statusBadge & approvalMessageText', () => {
    const make = (active: boolean, approval: any, msg: string): Contract => ({
      carrier_code: 'CJ', issuer: 'goodsflow', biz_reg_no: '1', contract_code: '2',
      sender: { name: 'n', phone: 'p', zip: 'z', address: 'a' },
      default_fare_type: 'CREDIT', approval, approval_message: msg,
      approval_checked_at: null, active, has_secret: false, updated_at: 'now',
    });
    expect(statusBadge(make(false, 'APPROVED', ''), t).label).toBe('해지됨');
    expect(statusBadge(make(true, 'APPROVED', ''), t).label).toBe('승인됨');
    expect(statusBadge(make(true, 'PENDING', '업체 승인 대기'), t).detail).toBe('업체 승인 대기');
    expect(statusBadge(make(true, 'REJECTED', '사업자 번호 불일치'), t).detail).toBe('사업자 번호 불일치');
    const longMsg = 'A'.repeat(250);
    expect(statusBadge(make(true, 'REJECTED', longMsg), t).detail?.length).toBe(200);
  });

  it('4. checkedAtLabel, formatKstMdHm, summaryText', () => {
    expect(checkedAtLabel(null, t)).toBe('아직 확인 전');
    expect(checkedAtLabel('invalid-iso', t)).toBe('아직 확인 전');
    // UTC 15:00 -> KST 00:00 next day
    const utcIso = '2026-10-10T15:00:00Z';
    expect(checkedAtLabel(utcIso, t)).toBe('마지막 확인 10-11 00:00');
    expect(formatKstMdHm(Date.parse('2026-05-01T03:04:00Z'))).toBe('05-01 12:04');

    expect(summaryText(null, t)).toBe('');
    expect(summaryText({ tracking_provider: 'sweettracker', approved_contracts: 2 }, t)).toBe(
      '조회: 스윗트래커 연결됨 · 발행: 승인된 계약 2개'
    );
    expect(summaryText({ tracking_provider: 'taekbae', approved_contracts: 0 }, t)).toBe(
      '조회: 택배 API 연결됨 · 발행: 승인된 계약 0개'
    );
    expect(summaryText({ tracking_provider: null, approved_contracts: 1 }, t)).toBe(
      '조회: 연결 안 됨 · 발행: 승인된 계약 1개'
    );
  });

  it('5. buildCreateBody & validateCreate', () => {
    const validForm: ContractForm = {
      carrier_code: 'EPOST', issuer: 'epost',
      biz_reg_no: ' 120-81-47521 ', contract_code: ' CODE-123 ', customer_no: ' 987654 ',
      name: ' 홍길동 ', phone: ' 010-1234-5678 ', zip: ' 04524 ',
      address: ' 서울시 중구 세종대로 110 ', address_detail: ' 101호 ', default_fare_type: 'CREDIT',
    };
    const body = buildCreateBody(validForm);
    expect(body.biz_reg_no).toBe('120-81-47521');
    expect(body.customer_no).toBe('987654');
    expect(validateCreate(validForm).ok).toBe(true);

    expect((validateCreate({ ...validForm, biz_reg_no: '1111111111' }) as any).code).toBe('INVALID_BIZ_NO');
    expect((validateCreate({ ...validForm, customer_no: '   ' }) as any).code).toBe('CUSTOMER_NO_REQUIRED');
    expect((validateCreate({ ...validForm, carrier_code: 'CJ', issuer: 'epost' }) as any).code).toBe('ISSUER_NOT_SUPPORTED');
    expect((validateCreate({ ...validForm, phone: '+821012345678' }) as any).code).toBe('INVALID_SENDER');
    expect((validateCreate({ ...validForm, zip: '1234' }) as any).code).toBe('INVALID_SENDER');
    expect((validateCreate({ ...validForm, zip: '123456' }) as any).code).toBe('INVALID_SENDER');
    expect(validateCreate({ ...validForm, zip: ' 04524 ' }).ok).toBe(true);
  });

  it('6. buildPatchBody', () => {
    const contract: Contract = {
      carrier_code: 'CJ', issuer: 'goodsflow', biz_reg_no: '120****521', contract_code: 'CO****23',
      customer_no: undefined,
      sender: { name: '홍길동', phone: '01012345678', zip: '04524', address: '서울시 중구 세종대로 110', address_detail: '101호' },
      default_fare_type: 'CREDIT', approval: 'APPROVED', approval_message: '',
      approval_checked_at: null, active: true, has_secret: false, updated_at: '2026-01-01T00:00:00Z',
    };
    const baseForm: ContractForm = {
      carrier_code: 'CJ', issuer: 'goodsflow', biz_reg_no: '', contract_code: '', customer_no: '',
      name: '홍길동', phone: '01012345678', zip: '04524', address: '서울시 중구 세종대로 110', address_detail: '101호',
      default_fare_type: 'CREDIT',
    };
    expect(buildPatchBody(baseForm, contract)).toEqual({ ok: false, code: 'NO_CHANGE' });

    const patchSender = buildPatchBody({ ...baseForm, name: '이순신' }, contract);
    expect(patchSender.ok).toBe(true);
    if (patchSender.ok) {
      expect((patchSender.body as any).sender.name).toBe('이순신');
      expect((patchSender.body as any).updated_at).toBe('2026-01-01T00:00:00Z');
    }

    const patchCode = buildPatchBody({ ...baseForm, contract_code: 'NEW-CODE-99' }, contract);
    expect(patchCode.ok).toBe(true);
    if (patchCode.ok) expect((patchCode.body as any).contract_code).toBe('NEW-CODE-99');

    expect((buildPatchBody({ ...baseForm, biz_reg_no: '1111111111' }, contract) as any).code).toBe('INVALID_BIZ_NO');
  });

  it('7. error mapping & parsing', () => {
    const codes = [
      'CONTRACT_FORBIDDEN', 'INVALID_BIZ_NO', 'INVALID_CONTRACT_CODE', 'CUSTOMER_NO_REQUIRED',
      'INVALID_CUSTOMER_NO', 'INVALID_SENDER', 'ISSUER_NOT_SUPPORTED', 'CONTRACT_EXISTS',
      'CONTRACT_CHANGED', 'ISSUES_IN_PROGRESS', 'CONTRACT_NOT_FOUND', 'CARRIER_NOT_FOUND',
      'RATE_LIMITED', 'NO_CHANGE', 'INVALID_INPUT', 'INVALID_JSON', 'UPDATED_AT_REQUIRED',
      'INVALID_IDEMPOTENCY_KEY', 'IDEMPOTENCY_KEY_REUSED', 'IDEMPOTENCY_SCHEMA_MISMATCH',
    ];
    for (const c of codes) {
      const txt = contractErrorText(c, t);
      expect(txt).toBeTruthy();
      expect(txt).not.toBe('처리 중 오류가 발생했습니다');
    }
    expect(contractErrorText(undefined, t)).toBe('처리 중 오류가 발생했습니다');
    expect(contractErrorText('UNKNOWN_ERROR', t)).toBe('처리 중 오류가 발생했습니다');

    expect(parseContractError({ error: 'CONTRACT_CHANGED' })).toBe('CONTRACT_CHANGED');
    expect(parseContractError({ error: 'Unauthorized' })).toBeUndefined();
    expect(parseContractError({ error: 1 })).toBeUndefined();
    expect(parseContractError(null)).toBeUndefined();
    expect(parseContractError([])).toBeUndefined();

    expect(fieldOfError('INVALID_BIZ_NO')).toBe('biz_reg_no');
    expect(fieldOfError('INVALID_CONTRACT_CODE')).toBe('contract_code');
    expect(fieldOfError('CUSTOMER_NO_REQUIRED')).toBe('customer_no');
    expect(fieldOfError('INVALID_CUSTOMER_NO')).toBe('customer_no');
    expect(fieldOfError('INVALID_SENDER')).toBe('sender');
    expect(fieldOfError('ISSUER_NOT_SUPPORTED')).toBe('issuer');
    expect(fieldOfError('RATE_LIMITED')).toBeNull();
  });

  it('8. 4개 로케일 등록 및 자리표시 검증', () => {
    const parcelDir = path.resolve(__dirname);
    const files = fs.readdirSync(parcelDir).filter((f) => (f.endsWith('.ts') || f.endsWith('.tsx')) && !f.includes('.test.'));
    const tKeys = new Set<string>();
    for (const f of files) {
      const content = fs.readFileSync(path.join(parcelDir, f), 'utf8');
      const matches = content.matchAll(/\bt\(\s*(['"])((?:\\.|(?!\1)[^\\])*?)\1/g);
      for (const m of matches) tKeys.add(m[2]);
    }

    const rootDir = path.resolve(__dirname, '../../../../');
    const koDict = JSON.parse(fs.readFileSync(path.join(rootDir, 'src/locales/ko.json'), 'utf8'));
    const enDict = JSON.parse(fs.readFileSync(path.join(rootDir, 'src/locales/en.json'), 'utf8'));
    const jaDict = JSON.parse(fs.readFileSync(path.join(rootDir, 'src/locales/ja.json'), 'utf8'));
    const zhDict = JSON.parse(fs.readFileSync(path.join(rootDir, 'src/locales/zh.json'), 'utf8'));

    const koreanRegex = /[\uac00-\ud7a3]/;
    const countPlaceholders = (s: string) => (s.match(/\{[a-zA-Z0-9_]+\}/g) || []).sort();

    for (const key of tKeys) {
      expect(key in koDict, `Key "${key}" missing in ko.json`).toBe(true);
      expect(key in enDict, `Key "${key}" missing in en.json`).toBe(true);
      expect(key in jaDict, `Key "${key}" missing in ja.json`).toBe(true);
      expect(key in zhDict, `Key "${key}" missing in zh.json`).toBe(true);

      expect(koreanRegex.test(enDict[key]), `Korean in en value: "${enDict[key]}"`).toBe(false);
      expect(koreanRegex.test(jaDict[key]), `Korean in ja value: "${jaDict[key]}"`).toBe(false);
      expect(koreanRegex.test(zhDict[key]), `Korean in zh value: "${zhDict[key]}"`).toBe(false);

      const koPh = countPlaceholders(key);
      expect(countPlaceholders(enDict[key])).toEqual(koPh);
      expect(countPlaceholders(jaDict[key])).toEqual(koPh);
      expect(countPlaceholders(zhDict[key])).toEqual(koPh);
    }
  });
});
