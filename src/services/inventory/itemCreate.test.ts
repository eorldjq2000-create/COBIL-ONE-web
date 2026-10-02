import { describe, expect, it } from 'vitest';
import {
  validateItemCreate,
  buildCreatedItemPayload,
  FieldNotEditableError,
  InvalidNumberError,
  InvalidPackFieldsError,
} from './itemCreate';

describe('itemCreate service validation', () => {
  it('throws FieldNotEditableError when non-editable field is passed', () => {
    expect(() =>
      validateItemCreate({
        item_name: '테스트 자재',
        price_history: [{ price: 1000 }],
      })
    ).toThrow(FieldNotEditableError);

    try {
      validateItemCreate({ item_name: '테스트', invalid_key: 123 });
    } catch (err: any) {
      expect(err.code).toBe('FIELD_NOT_EDITABLE');
      expect(err.status).toBe(400);
      expect(err.field).toBe('invalid_key');
    }
  });

  it('throws InvalidNumberError when quantity is negative or not a finite number', () => {
    expect(() =>
      validateItemCreate({
        item_name: '테스트 자재',
        quantity: -5,
      })
    ).toThrow(InvalidNumberError);

    try {
      validateItemCreate({ item_name: '테스트', quantity: -1 });
    } catch (err: any) {
      expect(err.code).toBe('INVALID_NUMBER');
      expect(err.status).toBe(400);
      expect(err.field).toBe('quantity');
    }

    expect(() =>
      validateItemCreate({
        item_name: '테스트 자재',
        quantity: 'abc',
      })
    ).toThrow(InvalidNumberError);
  });

  it('throws InvalidNumberError when price or safety_stock is negative', () => {
    expect(() =>
      validateItemCreate({
        item_name: '테스트 자재',
        price: -100,
      })
    ).toThrow(InvalidNumberError);

    expect(() =>
      validateItemCreate({
        item_name: '테스트 자재',
        safety_stock: -1,
      })
    ).toThrow(InvalidNumberError);

    expect(() =>
      validateItemCreate({
        item_name: '테스트 자재',
        max_stock: -10,
      })
    ).toThrow(InvalidNumberError);
  });

  it('ignores client status and calculates status on server', () => {
    const validated1 = validateItemCreate({
      item_name: '테스트 자재',
      quantity: 0,
      safety_stock: 10,
      status: '정상', // 클라이언트가 정상이라고 보냄
    });
    expect(validated1.serverStatus).toBe('품절');

    const validated2 = validateItemCreate({
      item_name: '테스트 자재',
      quantity: 5,
      safety_stock: 10,
      status: '품절', // 클라이언트가 품절이라고 보냄
    });
    expect(validated2.serverStatus).toBe('부족');

    const validated3 = validateItemCreate({
      item_name: '테스트 자재',
      quantity: 15,
      safety_stock: 10,
      status: '부족', // 클라이언트가 부족이라고 보냄
    });
    expect(validated3.serverStatus).toBe('정상');
  });

  it('throws InvalidPackFieldsError when pack field has only one property set', () => {
    expect(() =>
      validateItemCreate({
        item_name: '테스트 자재',
        pack_unit: '박스',
      })
    ).toThrow(InvalidPackFieldsError);

    expect(() =>
      validateItemCreate({
        item_name: '테스트 자재',
        pack_size: 10,
      })
    ).toThrow(InvalidPackFieldsError);
  });

  it('correctly builds item payload with server status and pack fields', () => {
    const data = {
      item_name: '볼트',
      sku_code: 'V-001',
      unit: '개',
      quantity: 20,
      safety_stock: 5,
      price: 150,
      pack_unit: '박스',
      pack_size: 10,
      status: '부족',
    };
    const validated = validateItemCreate(data);
    const payload = buildCreatedItemPayload(data, validated, {
      company_code: 'COMP_1',
      folder_id: 'FOLD_1',
    });

    expect(payload.company_code).toBe('COMP_1');
    expect(payload.folder_id).toBe('FOLD_1');
    expect(payload.is_deleted).toBe(false);
    expect(payload.status).toBe('정상');
    expect(payload.pack_unit).toBe('박스');
    expect(payload.pack_size).toBe(10);
    expect(payload.price).toBe(150);
  });
});
