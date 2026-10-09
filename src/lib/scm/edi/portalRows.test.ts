import { describe, it, expect } from 'vitest';
import { portalRows } from './portalRows';

describe('portalRows (§8-6)', () => {
  it('칸 순서, 빈 칸, 한글 및 수식 주입 방어 기대값을 만족한다', () => {
    const doc = {
      po_number: 'PO-2026-001',
      lines: [
        {
          partner_sku: '\n안녕',
          item_name: '\n=1+1',
          qty: 10,
          unit_price: -5,
          address: ' =1+1',
        },
        {
          partner_sku: '\u00a0@x',
          item_name: '  -5',
          qty: 0,
          unit_price: 2000,
          address: '일반',
        },
        {
          partner_sku: '=1+1',
          item_name: '삼성 메모리, 16GB "Pro"',
          qty: 5,
          unit_price: 50000,
          address: '',
        },
      ],
    };

    const columns = [
      { header: '발주번호', source: 'po_number' },
      { header: '거래처품번', source: 'partner_sku' },
      { header: '품명', source: 'item_name' },
      { header: '수량', source: 'qty' },
      { header: '단가', source: 'unit_price' },
      { header: '주소', source: 'address' },
      { header: '없는칸', source: 'non_existent' },
    ];

    const res = portalRows(doc, columns);

    // 1. 헤더 검증
    expect(res.headers).toEqual(['발주번호', '거래처품번', '품명', '수량', '단가', '주소', '없는칸']);

    // 2. XLSX 행 데이터 검증 (숫자는 숫자 그대로, 문자열 위험값은 ' 접두)
    expect(res.rows[0][0]).toBe('PO-2026-001'); // doc 레벨 상속
    expect(res.rows[0][1]).toBe("'\n안녕"); // \n안녕 -> '\n안녕
    expect(res.rows[0][2]).toBe("'\n=1+1"); // \n=1+1 -> '\n=1+1
    expect(res.rows[0][3]).toBe(10); // 숫자 그대로
    expect(res.rows[0][4]).toBe(-5); // 숫자 -5 그대로
    expect(res.rows[0][5]).toBe("' =1+1"); // ' =1+1 접두
    expect(res.rows[0][6]).toBe(''); // 빈 칸

    expect(res.rows[1][1]).toBe("'\u00a0@x"); // \u00a0@x -> 접두
    expect(res.rows[1][2]).toBe("'  -5"); // '  -5' (문자열) -> 접두
    expect(res.rows[1][5]).toBe('일반'); // 일반 -> 그대로

    // 3. CSV 포맷 검증 (쉼표, 따옴표, 줄바꿈 인용)
    const csv = res.csv;
    expect(csv).toContain('"\'\n안녕"');
    expect(csv).toContain('"\'\n=1+1"');
    expect(csv).toContain('"삼성 메모리, 16GB ""Pro"""'); // 쉼표 및 쌍따옴표 인용

    // 4. 구조 분해 및 배열 형태 지원 검증
    expect(res.length).toBe(3);
    expect(res[0][0]).toBe('PO-2026-001');
  });

  it('doc.items 및 doc.parsed.lines 포맷도 올바르게 파싱한다', () => {
    const docWithParsed = {
      parsed: {
        lines: [{ sku: 'SKU-01', name: '아이템 1' }],
      },
    };
    const res = portalRows(docWithParsed, [
      { header: 'SKU', source: 'sku' },
      { header: '이름', source: 'name' },
    ]);
    expect(res.rows.length).toBe(1);
    expect(res.rows[0]).toEqual(['SKU-01', '아이템 1']);
  });
});
