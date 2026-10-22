import { describe, it, expect } from 'vitest';
import { reportSheets } from './lotReportXlsx';

describe('lotReportXlsx (LOT-12 월 리포트 엑셀 시트 생성)', () => {
  it('시트 이름, 헤더, 행 수 정상 확인', () => {
    const payload = {
      month: '2026-10',
      assigned_qty: 100,
      unassigned_qty: 20,
      ratio: 0.16666,
      unresolved_qty: 5,
      retro_qty: 3,
      unknown_closed_qty: 2,
      auto_out_qty: 15,
      auto_out_unconfirmed: 4,
      prev_month_ratio: 0.25,
      by_item: [
        { item_id: 'I1', item_name: '정상품목', unassigned_qty: 15, unresolved_qty: 5, count: 2 },
      ],
      by_user: [
        { user_id: 'U1', user_name: '홍길동', unassigned_qty: 20, count: 3 },
      ],
    };

    const sheets = reportSheets(payload);
    expect(sheets).toHaveLength(3);

    // 요약 시트
    expect(sheets[0].name).toBe('요약');
    expect(sheets[0].header).toEqual(['항목', '값']);
    expect(sheets[0].rows).toHaveLength(10);
    expect(sheets[0].rows[0]).toEqual(['월', '2026-10']);
    expect(sheets[0].rows[1]).toEqual(['지정 출고 수량', 100]);
    expect(sheets[0].rows[2]).toEqual(['미지정 출고 수량', 20]);
    expect(sheets[0].rows[3]).toEqual(['미지정 비율(%)', 16.67]);
    expect(sheets[0].rows[4]).toEqual(['미해결 미지정', 5]);
    expect(sheets[0].rows[5]).toEqual(['사후 배정', 3]);
    expect(sheets[0].rows[6]).toEqual(['추적 불가 종결', 2]);
    expect(sheets[0].rows[7]).toEqual(['자동 차감 수량', 15]);
    expect(sheets[0].rows[8]).toEqual(['자동 차감 미확인', 4]);
    expect(sheets[0].rows[9]).toEqual(['전월 미지정 비율(%)', 25]);

    // 품목별 시트
    expect(sheets[1].name).toBe('품목별');
    expect(sheets[1].header).toEqual(['품목명', '미지정 수량', '미해결 수량', '건수']);
    expect(sheets[1].rows).toHaveLength(1);
    expect(sheets[1].rows[0]).toEqual(['정상품목', 15, 5, 2]);

    // 담당자별 시트
    expect(sheets[2].name).toBe('담당자별');
    expect(sheets[2].header).toEqual(['담당자', '미지정 수량', '건수']);
    expect(sheets[2].rows).toHaveLength(1);
    expect(sheets[2].rows[0]).toEqual(['홍길동', 20, 3]);
  });

  it('비어 있는 월 → 요약 시트만 값 0, 품목별/담당자별은 헤더만 (행 수 0)', () => {
    const emptyPayload = {
      month: '2026-09',
      assigned_qty: 0,
      unassigned_qty: 0,
      ratio: 0,
      unresolved_qty: 0,
      retro_qty: 0,
      unknown_closed_qty: 0,
      auto_out_qty: 0,
      auto_out_unconfirmed: 0,
      prev_month_ratio: 0,
      by_item: [],
      by_user: [],
    };

    const sheets = reportSheets(emptyPayload);
    expect(sheets[0].name).toBe('요약');
    expect(sheets[0].rows[0]).toEqual(['월', '2026-09']);
    expect(sheets[0].rows[1]).toEqual(['지정 출고 수량', 0]);
    expect(sheets[0].rows[2]).toEqual(['미지정 출고 수량', 0]);
    expect(sheets[0].rows[3]).toEqual(['미지정 비율(%)', 0]);
    expect(sheets[0].rows[9]).toEqual(['전월 미지정 비율(%)', 0]);

    expect(sheets[1].name).toBe('품목별');
    expect(sheets[1].header).toEqual(['품목명', '미지정 수량', '미해결 수량', '건수']);
    expect(sheets[1].rows).toHaveLength(0);

    expect(sheets[2].name).toBe('담당자별');
    expect(sheets[2].header).toEqual(['담당자', '미지정 수량', '건수']);
    expect(sheets[2].rows).toHaveLength(0);
  });

  it('셀이 =, +, @ 로 시작하는 품목명은 앞에 \' 를 붙여 엑셀 수식 주입 방지', () => {
    const payload = {
      month: '2026-10',
      by_item: [
        { item_name: '=SUM(A1:A10)', unassigned_qty: 1, unresolved_qty: 1, count: 1 },
        { item_name: '+12345', unassigned_qty: 2, unresolved_qty: 0, count: 1 },
        { item_name: '@admin_formula', unassigned_qty: 3, unresolved_qty: 3, count: 1 },
      ],
      by_user: [
        { user_name: '=DANGEROUS', unassigned_qty: 6, count: 3 },
      ],
    };

    const sheets = reportSheets(payload);
    expect(sheets[1].rows[0][0]).toBe("'=SUM(A1:A10)");
    expect(sheets[1].rows[1][0]).toBe("'+12345");
    expect(sheets[1].rows[2][0]).toBe("'@admin_formula");

    expect(sheets[2].rows[0][0]).toBe("'=DANGEROUS");
  });
});
