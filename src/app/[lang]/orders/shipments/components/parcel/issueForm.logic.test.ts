import { describe, expect, it } from 'vitest';
import { parseIssueInput } from '@/lib/logistics/parcel/issueInput';
import {
  initialIssueForm,
  validateIssueForm,
  buildIssuePayload,
  newIdempotencyKey,
  issueErrorText,
  recipientSourceHint,
  type IssueFormState,
} from './issueForm.logic';

describe('issueForm.logic', () => {
  const validForm = (): IssueFormState => ({
    carrier_code: 'CJ',
    recipient: { name: '홍길동', phone: '010-1234-5678', zip: '12345', address: '서울시 강남구 테헤란로 123', address_detail: '101호' },
    boxes: '2', size: 'M', weight_kg: '5.5', item_name: '무선 키보드', fare_type: 'CREDIT', memo: '문앞 배송',
  });

  describe('initialIssueForm', () => {
    it('handles multiple items with suffix, non-string item name, and slicing to 50 chars', () => {
      const f1 = initialIssueForm({
        contract: { carrier_code: 'EPOST', default_fare_type: 'COLLECT' },
        recipient: { name: '이순신', phone: '01011112222', zip: '11111', address: '주소', address_detail: '' },
        items: [{ item_name: '사과' }, { item_name: '배' }, { item_name: '감' }],
        othersSuffix: (n) => `외 ${n}건`,
      });
      expect(f1.item_name).toBe('사과 외 2건');
      expect(f1.carrier_code).toBe('EPOST');
      expect(f1.fare_type).toBe('COLLECT');
      expect(f1.recipient.name).toBe('이순신');

      const f2 = initialIssueForm({ contract: null, recipient: null, items: [{ item_name: 12345 as any }], othersSuffix: (n) => `외 ${n}건` });
      expect(f2.item_name).toBe('');
      expect(f2.fare_type).toBe('CREDIT');
      expect(f2.carrier_code).toBe('');

      const f3 = initialIssueForm({ contract: null, recipient: null, items: [{ item_name: 'A'.repeat(60) }], othersSuffix: (n) => `외 ${n}건` });
      expect(f3.item_name).toBe('A'.repeat(50));
    });
  });

  describe('validateIssueForm', () => {
    it('validates normal form and required recipient fields', () => {
      expect(validateIssueForm(validForm()).valid).toBe(true);
      const f = validForm(); f.recipient.name = '';
      expect(validateIssueForm(f).errors['recipient.name']).toBe('REQUIRED');
      const fPhone = validForm(); fPhone.recipient.phone = '';
      expect(validateIssueForm(fPhone).errors['recipient.phone']).toBe('INVALID');
      const fZip = validForm(); fZip.recipient.zip = '';
      expect(validateIssueForm(fZip).errors['recipient.zip']).toBe('INVALID');
      const fAddr = validForm(); fAddr.recipient.address = '';
      expect(validateIssueForm(fAddr).errors['recipient.address']).toBe('INVALID');
    });

    it('validates name and phone formats', () => {
      const fName30 = validForm(); fName30.recipient.name = '가'.repeat(30);
      expect(validateIssueForm(fName30).valid).toBe(true);
      const fName31 = validForm(); fName31.recipient.name = '가'.repeat(31);
      expect(validateIssueForm(fName31).errors['recipient.name']).toBe('INVALID');

      const fPhone02 = validForm(); fPhone02.recipient.phone = '02-1234-5678';
      expect(validateIssueForm(fPhone02).valid).toBe(true);
      const fPhoneSpace = validForm(); fPhoneSpace.recipient.phone = '010 1234 5678';
      expect(validateIssueForm(fPhoneSpace).valid).toBe(true);

      for (const badPhone of ['+821012345678', '01012345', '0101234567890']) {
        const fb = validForm(); fb.recipient.phone = badPhone;
        expect(validateIssueForm(fb).errors['recipient.phone']).toBe('INVALID');
      }
    });

    it('validates zip, address, address_detail, script injection', () => {
      for (const badZip of ['1234', '123456', 'abcde']) {
        const f = validForm(); f.recipient.zip = badZip;
        expect(validateIssueForm(f).errors['recipient.zip']).toBe('INVALID');
      }
      const fAddr4 = validForm(); fAddr4.recipient.address = '1234';
      expect(validateIssueForm(fAddr4).errors['recipient.address']).toBe('INVALID');
      const fAddr5 = validForm(); fAddr5.recipient.address = '12345';
      expect(validateIssueForm(fAddr5).valid).toBe(true);
      const fAddr200 = validForm(); fAddr200.recipient.address = 'a'.repeat(200);
      expect(validateIssueForm(fAddr200).valid).toBe(true);
      const fAddr201 = validForm(); fAddr201.recipient.address = 'a'.repeat(201);
      expect(validateIssueForm(fAddr201).errors['recipient.address']).toBe('INVALID');

      const fDet100 = validForm(); fDet100.recipient.address_detail = 'b'.repeat(100);
      expect(validateIssueForm(fDet100).valid).toBe(true);
      const fDet101 = validForm(); fDet101.recipient.address_detail = 'b'.repeat(101);
      expect(validateIssueForm(fDet101).errors['recipient.address_detail']).toBe('INVALID');

      const fScript = validForm(); fScript.recipient.name = '<script>';
      expect(validateIssueForm(fScript).errors['recipient.name']).toBe('INVALID');
    });

    it('validates boxes, weight, item_name, memo, and carrier_code', () => {
      for (const okBox of ['1', '10']) {
        const f = validForm(); f.boxes = okBox;
        expect(validateIssueForm(f).valid).toBe(true);
      }
      for (const badBox of ['0', '11', '1.5', 'abc', '']) {
        const f = validForm(); f.boxes = badBox;
        expect(validateIssueForm(f).errors['boxes']).toBeDefined();
      }
      for (const okW of ['', '0.1', '30']) {
        const f = validForm(); f.weight_kg = okW;
        expect(validateIssueForm(f).valid).toBe(true);
      }
      for (const badW of ['0', '30.1', '-1', 'abc']) {
        const f = validForm(); f.weight_kg = badW;
        expect(validateIssueForm(f).errors['weight_kg']).toBe('INVALID');
      }

      const fItem50 = validForm(); fItem50.item_name = 'x'.repeat(50);
      expect(validateIssueForm(fItem50).valid).toBe(true);
      const fItem51 = validForm(); fItem51.item_name = 'x'.repeat(51);
      expect(validateIssueForm(fItem51).errors['item_name']).toBe('INVALID');
      const fItemBlank = validForm(); fItemBlank.item_name = '   ';
      expect(validateIssueForm(fItemBlank).errors['item_name']).toBe('REQUIRED');

      const fMemo100 = validForm(); fMemo100.memo = 'm'.repeat(100);
      expect(validateIssueForm(fMemo100).valid).toBe(true);
      const fMemo101 = validForm(); fMemo101.memo = 'm'.repeat(101);
      expect(validateIssueForm(fMemo101).errors['memo']).toBe('INVALID');

      const fCarrier = validForm(); fCarrier.carrier_code = 'UNKNOWN';
      expect(validateIssueForm(fCarrier).errors['carrier_code']).toBe('INVALID');
    });
  });

  describe('buildIssuePayload', () => {
    it('produces payload that parses with server parseIssueInput', () => {
      const f = validForm();
      const payload = buildIssuePayload('SH-123', f);
      const parsed = parseIssueInput(payload);
      expect(parsed.ok).toBe(true);
      expect(payload.recipient.phone).toBe('01012345678');
      expect(JSON.parse(JSON.stringify(payload))).toEqual(payload);
    });

    it('omits optional keys when empty and includes no undefined values', () => {
      const f = validForm(); f.weight_kg = ''; f.memo = ''; f.recipient.address_detail = '';
      const payload = buildIssuePayload('SH-123', f);
      expect('weight_kg' in payload.parcel).toBe(false);
      expect('memo' in payload.parcel).toBe(false);
      expect('address_detail' in payload.recipient).toBe(false);

      const jsonStr = JSON.stringify(payload);
      expect(jsonStr.includes('undefined')).toBe(false);
      expect(JSON.parse(jsonStr)).toEqual(payload);
    });
  });

  describe('newIdempotencyKey', () => {
    it('matches regex ^[A-Za-z0-9_-]{16,64}$ and has 0 duplicates in 1000 keys', () => {
      const regex = /^[A-Za-z0-9_-]{16,64}$/;
      const set = new Set<string>();
      for (let i = 0; i < 1000; i++) {
        const k = newIdempotencyKey();
        expect(regex.test(k)).toBe(true);
        set.add(k);
      }
      expect(set.size).toBe(1000);
    });
  });

  describe('issueErrorText and recipientSourceHint', () => {
    const t = (k: string) => k;
    it('returns unique texts for known codes and falls back', () => {
      const codes = [
        'INSUFFICIENT_COINS', 'INVALID_STATUS', 'MAX_WAYBILLS_EXCEEDED',
        'CONTRACT_NOT_APPROVED', 'PARCEL_ISSUE_PAUSED', 'PARCEL_PROVIDER_OFF',
        'ISSUE_UNRESOLVED', 'CONTRACT_BUSY', 'RATE_LIMITED',
        'PARCEL_FORBIDDEN', 'INVALID_INPUT', 'IDEMPOTENCY_KEY_REUSED',
        'SHIPMENT_NOT_FOUND', 'CANCEL_REJECTED', 'RECIPIENT_INVALID',
        'VENDOR_REJECTED', 'VENDOR_ERROR', 'BUDGET',
      ];
      const seen = new Set<string>();
      for (const code of codes) {
        const text = issueErrorText(code, t);
        expect(text).not.toBe(code);
        seen.add(text);
      }
      expect(seen.size).toBeGreaterThanOrEqual(16);
      expect(issueErrorText('SOME_RAW_ERROR', t)).toBe('처리하지 못했습니다. 잠시 후 다시 시도하세요.');
      expect(issueErrorText(null, t)).toBe('처리하지 못했습니다. 잠시 후 다시 시도하세요.');
    });

    it('returns recipientSourceHint', () => {
      expect(recipientSourceHint('LAST_ISSUE', t)).toBe('지난번 이 거래처 배송지');
      expect(recipientSourceHint('CLIENT', t)).toBe('거래처에 등록된 주소');
      expect(recipientSourceHint('QUOTATION', t)).toBe('견적서의 배송지');
      expect(recipientSourceHint('NONE', t)).toBeNull();
    });
  });
});
