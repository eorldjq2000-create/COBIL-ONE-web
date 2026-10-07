import { describe, expect, it } from 'vitest';
import {
  EquipmentPmForm,
  sortByUrgency,
  statusLabelKey,
  validatePmForm,
} from './equipmentPm.logic';

describe('equipmentPm.logic Unit Tests', () => {
  describe('statusLabelKey', () => {
    it('scheduled가 false이거나 evaluation이 null이면 UNSCHEDULED 반환', () => {
      expect(statusLabelKey({ scheduled: false, evaluation: null })).toBe('UNSCHEDULED');
      expect(statusLabelKey({ scheduled: false, evaluation: { status: 'OVERDUE' } })).toBe('UNSCHEDULED');
      expect(statusLabelKey({ scheduled: true, evaluation: null })).toBe('UNSCHEDULED');
      expect(statusLabelKey(null)).toBe('UNSCHEDULED');
    });

    it('evaluation.status에 따라 올바른 키 반환', () => {
      expect(statusLabelKey({ scheduled: true, evaluation: { status: 'OVERDUE' } })).toBe('OVERDUE');
      expect(statusLabelKey({ scheduled: true, evaluation: { status: 'UPCOMING' } })).toBe('DUE_SOON');
      expect(statusLabelKey({ scheduled: true, evaluation: { status: 'DUE_SOON' } })).toBe('DUE_SOON');
      expect(statusLabelKey({ scheduled: true, evaluation: { status: 'NORMAL' } })).toBe('NORMAL');
    });
  });

  describe('sortByUrgency', () => {
    it('OVERDUE -> DUE_SOON -> NORMAL -> UNSCHEDULED 순서로 정렬', () => {
      const items = [
        { equipment_id: '1', scheduled: false, evaluation: null },
        { equipment_id: '2', scheduled: true, evaluation: { status: 'NORMAL', days_remaining: 30 } },
        { equipment_id: '3', scheduled: true, evaluation: { status: 'OVERDUE', days_remaining: -5 } },
        { equipment_id: '4', scheduled: true, evaluation: { status: 'UPCOMING', days_remaining: 3 } },
      ];

      const sorted = sortByUrgency(items);
      expect(sorted.map((s) => s.equipment_id)).toEqual(['3', '4', '2', '1']);
      // 원본 배열 불변성 검증
      expect(items[0].equipment_id).toBe('1');
    });

    it('동일 등급 내에서는 days_remaining 오름차순 정렬', () => {
      const items = [
        { equipment_id: 'A', scheduled: true, evaluation: { status: 'OVERDUE', days_remaining: -1 } },
        { equipment_id: 'B', scheduled: true, evaluation: { status: 'OVERDUE', days_remaining: -10 } },
      ];

      const sorted = sortByUrgency(items);
      expect(sorted.map((s) => s.equipment_id)).toEqual(['B', 'A']);
    });
  });

  describe('validatePmForm', () => {
    const validForm: EquipmentPmForm = {
      equipment_id: 'EQ-100',
      performed_date: '2026-10-07',
      technician_name: '홍길동',
      cost: 50000,
      downtime_minutes: 30,
      description: '정기 점검',
      interval_type: 'DAYS',
      interval_value: 90,
    };
    const todayKst = '2026-10-08';

    it('정상 폼이면 빈 에러 배열 반환', () => {
      const errors = validatePmForm(validForm, todayKst);
      expect(errors).toEqual([]);
    });

    it('equipment_id 누락 시 INVALID_EQUIPMENT_ID 반환', () => {
      expect(validatePmForm({ ...validForm, equipment_id: '' }, todayKst)).toContain('INVALID_EQUIPMENT_ID');
      expect(validatePmForm({ ...validForm, equipment_id: '   ' }, todayKst)).toContain('INVALID_EQUIPMENT_ID');
    });

    it('performed_date 형식 및 실재 날짜 검증', () => {
      expect(validatePmForm({ ...validForm, performed_date: '2026/10/07' }, todayKst)).toContain('INVALID_PERFORMED_DATE_FORMAT');
      expect(validatePmForm({ ...validForm, performed_date: '2026-13-01' }, todayKst)).toContain('INVALID_PERFORMED_DATE_VALUE');
      expect(validatePmForm({ ...validForm, performed_date: '2026-02-30' }, todayKst)).toContain('INVALID_PERFORMED_DATE_VALUE');
    });

    it('performed_date가 오늘(KST) 이후면 PERFORMED_DATE_IN_FUTURE 반환', () => {
      expect(validatePmForm({ ...validForm, performed_date: '2026-10-09' }, todayKst)).toContain('PERFORMED_DATE_IN_FUTURE');
      expect(validatePmForm({ ...validForm, performed_date: '2026-10-08' }, todayKst)).not.toContain('PERFORMED_DATE_IN_FUTURE');
    });

    it('interval_type 유효성 검증', () => {
      expect(validatePmForm({ ...validForm, interval_type: 'WEEKS' }, todayKst)).toContain('INVALID_INTERVAL_TYPE');
      expect(validatePmForm({ ...validForm, interval_type: 'SHOTS', interval_value: 10000 }, todayKst)).toEqual([]);
    });

    it('interval_value 정수 및 상한값 검증', () => {
      expect(validatePmForm({ ...validForm, interval_value: 0 }, todayKst)).toContain('INVALID_INTERVAL_VALUE');
      expect(validatePmForm({ ...validForm, interval_value: 1.5 }, todayKst)).toContain('INVALID_INTERVAL_VALUE');
      expect(validatePmForm({ ...validForm, interval_value: -10 }, todayKst)).toContain('INVALID_INTERVAL_VALUE');

      expect(validatePmForm({ ...validForm, interval_type: 'DAYS', interval_value: 3651 }, todayKst)).toContain('INTERVAL_VALUE_EXCEEDED');
      expect(validatePmForm({ ...validForm, interval_type: 'SHOTS', interval_value: 10000001 }, todayKst)).toContain('INTERVAL_VALUE_EXCEEDED');
    });

    it('cost 및 downtime_minutes 검증', () => {
      expect(validatePmForm({ ...validForm, cost: -1 }, todayKst)).toContain('INVALID_COST');
      expect(validatePmForm({ ...validForm, downtime_minutes: -5 }, todayKst)).toContain('INVALID_DOWNTIME');
      expect(validatePmForm({ ...validForm, cost: 0, downtime_minutes: 0 }, todayKst)).toEqual([]);
      expect(validatePmForm({ ...validForm, cost: '', downtime_minutes: undefined }, todayKst)).toEqual([]);
    });

    it('description 길이 검증 (500자 이하)', () => {
      const longText = 'a'.repeat(501);
      expect(validatePmForm({ ...validForm, description: longText }, todayKst)).toContain('DESCRIPTION_TOO_LONG');
      const validText = 'a'.repeat(500);
      expect(validatePmForm({ ...validForm, description: validText }, todayKst)).not.toContain('DESCRIPTION_TOO_LONG');
    });
  });
});
