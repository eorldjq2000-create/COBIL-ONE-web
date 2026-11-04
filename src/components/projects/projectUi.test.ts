import { describe, it, expect } from 'vitest';
import {
  formatWon,
  formatSignedWon,
  formatPercent,
  buildWireframeSummary,
} from './projectFormatters';
import {
  PROJECT_STATUS_LABELS,
  PROJECT_STATUS_BADGE_COLORS,
} from './projectUiTypes';

describe('Project UI Formatters & Wireframe Compliance', () => {
  it('formatWon: 한국 원화 금액과 "원" 단위 포맷팅 검증 (₩ 기호 미사용)', () => {
    expect(formatWon(120000000)).toBe('120,000,000 원');
    expect(formatWon(0)).toBe('0 원');
    expect(formatWon(null)).toBe('0 원');
    expect(formatWon(120000000)).not.toContain('₩');
  });

  it('formatSignedWon: 양수는 +, 음수는 - 부호 포맷팅', () => {
    expect(formatSignedWon(14500000)).toBe('+14,500,000 원');
    expect(formatSignedWon(-5000000)).toBe('-5,000,000 원');
    expect(formatSignedWon(0)).toBe('0 원');
  });

  it('formatPercent: 백분율 포맷팅', () => {
    expect(formatPercent(82)).toBe('82%');
    expect(formatPercent(0)).toBe('0%');
  });

  it('WIREFRAME 요구 형식과 100% 일치 검증', () => {
    // WIREFRAME.md: PJ-0003 스마트팩토리 구축 · 예산 120,000,000 원 · 투입 82% · 손익 +14,500,000 원
    const summary = buildWireframeSummary({
      project_code: 'PJ-0003',
      project_name: '스마트팩토리 구축',
      budget: 120000000,
      budget_execution_rate: 82,
      profit: 14500000,
    });

    expect(summary).toBe(
      'PJ-0003 스마트팩토리 구축 · 예산 120,000,000 원 · 투입 82% · 손익 +14,500,000 원'
    );
  });

  it('프로젝트 5개 상태 라벨 및 뱃지 스타일 정의 검증', () => {
    expect(PROJECT_STATUS_LABELS.PLANNING).toBe('기획');
    expect(PROJECT_STATUS_LABELS.IN_PROGRESS).toBe('진행중');
    expect(PROJECT_STATUS_LABELS.ON_HOLD).toBe('보류');
    expect(PROJECT_STATUS_LABELS.COMPLETED).toBe('완료');
    expect(PROJECT_STATUS_LABELS.CANCELLED).toBe('취소');

    expect(PROJECT_STATUS_BADGE_COLORS.PLANNING).toBeDefined();
    expect(PROJECT_STATUS_BADGE_COLORS.IN_PROGRESS).toBeDefined();
    expect(PROJECT_STATUS_BADGE_COLORS.COMPLETED).toBeDefined();
  });
});
