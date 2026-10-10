import { describe, it, expect } from 'vitest';
import {
  buildStoredFields,
  summarizeFields,
  pickRetryTargets,
  toCandidateStrings,
  StoredField,
} from './tradeFieldStore';
import { ValidatedFieldResult } from '@/lib/trade/validateTradeFields';
import { ExtractedField } from '@/lib/trade/adapters/tradeAdapterTypes';

function assertNoUndefined(obj: unknown, path = ''): void {
  if (obj === undefined) {
    throw new Error(`Found undefined at ${path}`);
  }
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      assertNoUndefined(v, path ? `${path}.${k}` : k);
    }
  }
}

describe('tradeFieldStore', () => {
  it('no undefined anywhere in stored fields (checked recursively and with JSON roundtrip)', () => {
    const extracted: Record<string, ExtractedField> = {
      bl_number: { value: 'BL123', evidence_text: 'B/L No: BL123', page: 1 },
      shipper: { value: 'Acme Corp' },
    };
    const validated: Record<string, ValidatedFieldResult> = {
      bl_number: { status: 'OK', value: 'BL123', normalized: 'BL123' },
      shipper: { status: 'UNCERTAIN', value: 'Acme Corp', reason: 'LOW_FIELD_TRUST' },
      consignee: { status: 'FAILED_CHECK', value: null, reason: 'MISSING' },
    };

    const stored = buildStoredFields(extracted, validated);
    assertNoUndefined(stored);

    const jsonStr = JSON.stringify(stored);
    const parsed = JSON.parse(jsonStr);
    expect(parsed).toEqual(stored);
  });

  it('includes required field missing from extracted as FAILED_CHECK and MISSING', () => {
    const extracted: Record<string, ExtractedField> = {
      shipper: { value: 'Acme Corp' },
    };
    const validated: Record<string, ValidatedFieldResult> = {
      shipper: { status: 'OK', value: 'Acme Corp' },
      bl_number: { status: 'FAILED_CHECK', value: null, reason: 'MISSING' },
    };

    const stored = buildStoredFields(extracted, validated);
    expect(stored.bl_number).toBeDefined();
    expect(stored.bl_number.status).toBe('FAILED_CHECK');
    expect(stored.bl_number.reason).toBe('MISSING');
    expect(stored.bl_number.value).toBeNull();
    expect(stored.bl_number.evidence_text).toBe('');
    expect(stored.bl_number.page).toBeNull();
    expect(stored.bl_number.source).toBe('gemini');
  });

  it('ignores model injected status or source keys and sets source to gemini with verified status', () => {
    const extracted = {
      bl_number: {
        value: 'BL999',
        status: 'OK',
        source: 'hacked_source',
        evidence_text: 'BL999',
        page: 2,
      },
    } as unknown as Record<string, ExtractedField>;

    const validated: Record<string, ValidatedFieldResult> = {
      bl_number: { status: 'UNCERTAIN', value: 'BL999', reason: 'LOW_FIELD_TRUST' },
    };

    const stored = buildStoredFields(extracted, validated);
    expect(stored.bl_number.source).toBe('gemini');
    expect(stored.bl_number.status).toBe('UNCERTAIN');
    expect(stored.bl_number.reason).toBe('LOW_FIELD_TRUST');
  });

  it('pickRetryTargets excludes LOW_FIELD_TRUST, includes FAILED_CHECK, and sorts ascending', () => {
    const fields: Record<string, StoredField> = {
      port_of_loading: {
        value: 'KRPUS',
        evidence_text: '',
        page: 1,
        status: 'UNCERTAIN',
        reason: 'LOW_FIELD_TRUST',
        normalized: null,
        source: 'gemini',
        candidates: [],
        override_reason: null,
        reviewed_by: null,
        reviewed_at: null,
        reviewed_via: null,
      },
      container_numbers: {
        value: ['ABCD1234567'],
        evidence_text: '',
        page: 1,
        status: 'FAILED_CHECK',
        reason: 'INVALID_CONTAINER_CHECK_DIGIT',
        normalized: null,
        source: 'gemini',
        candidates: [],
        override_reason: null,
        reviewed_by: null,
        reviewed_at: null,
        reviewed_via: null,
      },
      bl_number: {
        value: 'BL1',
        evidence_text: '',
        page: 1,
        status: 'OK',
        reason: null,
        normalized: 'BL1',
        source: 'gemini',
        candidates: [],
        override_reason: null,
        reviewed_by: null,
        reviewed_at: null,
        reviewed_via: null,
      },
      carrier: {
        value: 'Maersk',
        evidence_text: '',
        page: 1,
        status: 'UNCERTAIN',
        reason: 'VALUE_NOT_IN_EVIDENCE',
        normalized: null,
        source: 'gemini',
        candidates: [],
        override_reason: null,
        reviewed_by: null,
        reviewed_at: null,
        reviewed_via: null,
      },
    };

    const targets = pickRetryTargets(fields);
    expect(targets).toEqual(['carrier', 'container_numbers']);
  });

  it('toCandidateStrings handles strings, arrays, objects, and numbers correctly', () => {
    expect(toCandidateStrings(undefined)).toEqual([]);
    expect(toCandidateStrings(['simple', 'text'])).toEqual(['simple', 'text']);
    expect(toCandidateStrings([123, 456])).toEqual(['123', '456']);
    expect(toCandidateStrings([['inner1', 'inner2'], { key: 'val' }])).toEqual([
      '["inner1","inner2"]',
      '{"key":"val"}',
    ]);
  });

  it('summarizeFields sum equals total fields count', () => {
    const fields: Record<string, StoredField> = {
      f1: { status: 'OK' } as StoredField,
      f2: { status: 'UNCERTAIN' } as StoredField,
      f3: { status: 'FAILED_CHECK' } as StoredField,
      f4: { status: 'OK' } as StoredField,
    };

    const summary = summarizeFields(fields);
    expect(summary).toEqual({ ok: 2, uncertain: 1, failed_check: 1 });
    expect(summary.ok + summary.uncertain + summary.failed_check).toBe(Object.keys(fields).length);
  });
});
