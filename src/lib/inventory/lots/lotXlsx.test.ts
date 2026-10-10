import { describe, it, expect } from 'vitest';
import ExcelJS from 'exceljs';
import {
  parseFormat,
  xlsxResponse,
  listSheets,
  traceSheets,
  byClientSheets,
} from './lotXlsx';

describe('lotXlsx - parseFormat', () => {
  it('parseFormat 5가지(없음·xlsx·XLSX·csv·빈 문자열)', () => {
    expect(parseFormat(null)).toBe('json');
    expect(parseFormat(undefined)).toBe('json');
    expect(parseFormat('xlsx')).toBe('xlsx');
    expect(parseFormat('XLSX')).toBeNull();
    expect(parseFormat('csv')).toBeNull();
    expect(parseFormat('')).toBeNull();
  });
});

describe('lotXlsx - xlsxResponse & Excel reading', () => {
  it('exceljs 로 xlsxResponse 결과를 다시 읽어 시트 이름·헤더·행 수 확인 및 파일명 검증', async () => {
    const nowMs = Date.parse('2026-10-09T15:00:00Z'); // 2026-10-10 00:00:00 KST
    const res = await xlsxResponse('lot-list', nowMs, [
      {
        name: '재고 LOT',
        header: ['품목', '창고', 'LOT 번호', '소비기한', '잔량', '보류', '상태'],
        rows: [['품목A', '창고1', 'LN1', '2027-01-01', 10, 0, '정상']],
      },
    ]);

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    expect(res.headers.get('Content-Disposition')).toBe(
      'attachment; filename="lot-list-20261010.xlsx"'
    );
    expect(res.headers.get('Cache-Control')).toBe('no-store');

    const arrayBuffer = await res.arrayBuffer();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(arrayBuffer) as any);

    expect(wb.worksheets.map((w) => w.name)).toEqual(['재고 LOT']);
    const ws = wb.getWorksheet('재고 LOT')!;
    expect(ws.rowCount).toBe(2);
    expect(ws.getRow(1).values).toEqual([
      undefined,
      '품목',
      '창고',
      'LOT 번호',
      '소비기한',
      '잔량',
      '보류',
      '상태',
    ]);
  });

  it('=1+1·@x 로 시작하는 거래처 이름 셀이 수식이 아닌 문자열로 저장됨(읽어서 typeof value === string)', async () => {
    const nowMs = Date.now();
    const res = await xlsxResponse('lot-by-client', nowMs, [
      {
        name: '거래처 LOT',
        header: ['거래처'],
        rows: [['=1+1'], ['@x']],
      },
    ]);

    const arrayBuffer = await res.arrayBuffer();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(arrayBuffer) as any);

    const ws = wb.getWorksheet('거래처 LOT')!;
    const cell1 = ws.getRow(2).getCell(1);
    const cell2 = ws.getRow(3).getCell(1);

    expect(typeof cell1.value).toBe('string');
    expect(cell1.value).toBe('=1+1');
    expect(typeof cell2.value).toBe('string');
    expect(cell2.value).toBe('@x');
  });

  it('헤더 3종 검증 (listSheets, traceSheets, byClientSheets)', () => {
    const listRes = listSheets({});
    expect(listRes[0].header).toEqual(['품목', '창고', 'LOT 번호', '소비기한', '잔량', '보류', '상태']);

    const traceRes = traceSheets({});
    expect(traceRes[0].header).toEqual(['일시(KST)', '종류', '수량', '출하번호', '거래처', '담당', '비고']);
    expect(traceRes[1].header).toEqual(['거래처', '수량', '마지막 출하']);
    expect(traceRes[2].header).toEqual(['일시(KST)', '출하번호', '품목', '거래처', '남은 수량']);

    const byClientRes = byClientSheets({});
    expect(byClientRes[0].header).toEqual(['출하일', '출하번호', '품목', 'LOT 번호', '수량', '소비기한', '구분']);
  });

  it('listSheets: 미지정 행·옛 LOT 행·next_cursor 안내 행', () => {
    const payload = {
      warehouse: { id: 'WH1', name: '중앙창고' },
      items: [
        {
          item_id: 'I1',
          item_name: '식품품목',
          is_food: true,
          unassigned: 15,
          lots: [{ lot_number: 'LN-01', expiration_date: '2027-01-01', remaining: 20, hold_qty: 5, status: 'HELD' }],
        },
      ],
      legacy_lots: [{ item_id: 'I1', lot_number: 'LEGACY-01', expiration_date: '2026-05-01', quantity: 10 }],
      next_cursor: 'CURSOR_TOKEN',
    };

    const sheets = listSheets(payload);
    expect(sheets).toHaveLength(1);
    const rows = sheets[0].rows;

    expect(rows[0]).toEqual(['식품품목', '중앙창고', 'LN-01', '2027-01-01', 20, 5, '보류']);
    expect(rows[1]).toEqual(['식품품목', '중앙창고', '(LOT 미지정)', '', 15, '', '식품·소비기한 미확인']);
    expect(rows[2]).toEqual(['식품품목', '중앙창고', 'LEGACY-01', '2026-05-01', 10, '', '옛 LOT(잔량 미확인)']);
    expect(rows[3]).toEqual(['※ 이 파일은 품목 50개까지입니다(다음 페이지 있음)']);
  });

  it('traceSheets: direction 0 은 부호 없음·AUTO_OUT 확인 전 표시', () => {
    const payload = {
      timeline: [
        {
          at_ms: Date.parse('2026-10-10T10:00:00+09:00'),
          type: 'AUTO_OUT',
          direction: -1,
          qty: 5,
          unresolved: true,
          shipment_no: 'SH-01',
          client_name: '고객사A',
          by_name: '홍길동',
          reason: '자동 차감',
        },
        {
          at_ms: Date.parse('2026-10-10T11:00:00+09:00'),
          type: 'ADJUST',
          direction: 0,
          qty: 12,
          shipment_no: null,
          client_name: null,
          by_name: '관리자',
          reason: '조정',
        },
      ],
      clients: [{ client_name: '고객사A', qty: 5, last_kst_date: '2026-10-10' }],
      possible_unassigned: [
        {
          at_ms: Date.parse('2026-10-10T09:00:00+09:00'),
          shipment_no: 'SH-00',
          item_name: '품목B',
          client_name: '고객사B',
          open_qty: 3,
        },
      ],
    };

    const sheets = traceSheets(payload);
    const historyRows = sheets[0].rows;

    expect(historyRows[0]?.[1]).toBe('자동 차감(확인 전)');
    expect(historyRows[0]?.[2]).toBe(-5);
    expect(historyRows[1]?.[1]).toBe('조정');
    expect(historyRows[1]?.[2]).toBe(12);
  });
});
