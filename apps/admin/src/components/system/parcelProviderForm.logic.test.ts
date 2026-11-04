import { describe, it, expect } from 'vitest';
import {
  parseServerConfigToForm,
  buildSavePayload,
  canSave,
  getFormWarnings,
  ParcelProviderFormState,
} from './parcelProviderForm.logic';

describe('parcelProviderForm.logic', () => {
  it('1: parseServerConfigToForm initializes form state from server response', () => {
    const serverData = {
      tracking_provider: 'sweettracker',
      parcel_mode: 'live',
      tracking_enabled: true,
      sweettracker_api_key: { __masked: true, hasValue: true },
      goodsflow_api_key: { __masked: true, hasValue: false },
      epost_service_key: { __masked: true, hasValue: true },
    };

    const form = parseServerConfigToForm(serverData);
    expect(form.tracking_provider).toBe('sweettracker');
    expect(form.parcel_mode).toBe('live');
    expect(form.tracking_enabled).toBe(true);
    expect(form.has_sweettracker_key).toBe(true);
    expect(form.has_goodsflow_key).toBe(false);
    expect(form.has_epost_key).toBe(true);
    expect(form.sweettracker_api_key).toBe('');
    expect(form.goodsflow_api_key).toBe('');
    expect(form.epost_service_key).toBe('');
  });

  it('2: buildSavePayload does not send empty secret inputs (빈 입력 미전송)', () => {
    const form: ParcelProviderFormState = {
      tracking_provider: 'taekbae',
      parcel_mode: 'test',
      sweettracker_api_key: '   ',
      goodsflow_api_key: '',
      epost_service_key: 'test-value-1',
      has_sweettracker_key: true,
      has_goodsflow_key: false,
      has_epost_key: true,
      tracking_enabled: true,
    };

    const payload = buildSavePayload(form);
    expect(payload.docId).toBe('global_apis');
    expect(payload.tracking_provider).toBe('taekbae');
    expect(payload.parcel_mode).toBe('test');
    expect(payload).not.toHaveProperty('sweettracker_api_key');
    expect(payload).not.toHaveProperty('goodsflow_api_key');
    expect(payload.epost_service_key).toBe('test-value-1');
  });

  it('3: canSave validates superAdmin privilege and sweettracker key requirement', () => {
    const baseForm: ParcelProviderFormState = {
      tracking_provider: 'taekbae',
      parcel_mode: 'test',
      sweettracker_api_key: '',
      goodsflow_api_key: '',
      epost_service_key: '',
      has_sweettracker_key: false,
      has_goodsflow_key: false,
      has_epost_key: false,
      tracking_enabled: true,
    };

    // Non-superAdmin cannot save
    expect(canSave(baseForm, false)).toBe(false);

    // superAdmin can save taekbae without sweettracker key
    expect(canSave(baseForm, true)).toBe(true);

    // superAdmin cannot save sweettracker if no key is configured and no key is input
    const sweettrackerNoKey = { ...baseForm, tracking_provider: 'sweettracker' as const };
    expect(canSave(sweettrackerNoKey, true)).toBe(false);

    // superAdmin can save sweettracker if server already has key
    const sweettrackerWithExisting = { ...sweettrackerNoKey, has_sweettracker_key: true };
    expect(canSave(sweettrackerWithExisting, true)).toBe(true);

    // superAdmin can save sweettracker if new key is entered
    const sweettrackerWithInput = { ...sweettrackerNoKey, sweettracker_api_key: 'test-value-1' };
    expect(canSave(sweettrackerWithInput, true)).toBe(true);
  });

  it('4: getFormWarnings returns both warnings correctly (경고 2종)', () => {
    // 1. tracking_enabled is false
    const formTrackingDisabled: ParcelProviderFormState = {
      tracking_provider: 'taekbae',
      parcel_mode: 'test',
      sweettracker_api_key: '',
      goodsflow_api_key: '',
      epost_service_key: '',
      has_sweettracker_key: true,
      has_goodsflow_key: true,
      has_epost_key: true,
      tracking_enabled: false,
    };
    expect(getFormWarnings(formTrackingDisabled)).toEqual([
      '배송조회가 꺼져 있어 업체 설정이 쓰이지 않습니다',
    ]);

    // 2. sweettracker selected but no key
    const formSweettrackerNoKey: ParcelProviderFormState = {
      tracking_provider: 'sweettracker',
      parcel_mode: 'test',
      sweettracker_api_key: '',
      goodsflow_api_key: '',
      epost_service_key: '',
      has_sweettracker_key: false,
      has_goodsflow_key: false,
      has_epost_key: false,
      tracking_enabled: true,
    };
    expect(getFormWarnings(formSweettrackerNoKey)).toEqual(['키를 먼저 넣으세요']);

    // 3. both warnings active
    const formBothWarnings: ParcelProviderFormState = {
      ...formSweettrackerNoKey,
      tracking_enabled: false,
    };
    expect(getFormWarnings(formBothWarnings)).toEqual([
      '배송조회가 꺼져 있어 업체 설정이 쓰이지 않습니다',
      '키를 먼저 넣으세요',
    ]);

    // 4. normal state - no warnings
    const formNormal: ParcelProviderFormState = {
      tracking_provider: 'sweettracker',
      parcel_mode: 'live',
      sweettracker_api_key: '',
      goodsflow_api_key: '',
      epost_service_key: '',
      has_sweettracker_key: true,
      has_goodsflow_key: true,
      has_epost_key: true,
      tracking_enabled: true,
    };
    expect(getFormWarnings(formNormal)).toEqual([]);
  });
});
