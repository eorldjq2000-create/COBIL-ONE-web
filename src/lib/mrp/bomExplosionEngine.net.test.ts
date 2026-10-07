import { describe, expect, it } from 'vitest';
import { explodeBOM, BOMNode } from './bomExplosionEngine';

describe('bomExplosionEngine - net requirement explosion (MC1)', () => {
  it('2단 BOM: 완제품 10 필요, 재고 0 -> 반제품 20, 원자재 60', () => {
    const rootNodes: BOMNode[] = [{
      itemId: 'PARENT-1', itemName: '완제품', qtyPerParent: 1, unitPrice: 100000, currentStock: 0,
      children: [{
        itemId: 'SEMI-1', itemName: '반제품', qtyPerParent: 2, unitPrice: 20000, currentStock: 0,
        children: [{ itemId: 'RAW-1', itemName: '원자재', qtyPerParent: 3, unitPrice: 5000, currentStock: 0 }],
      }],
    }];
    const result = explodeBOM(rootNodes, 10);
    const semi = result.materials.find((m) => m.itemId === 'SEMI-1');
    const raw = result.materials.find((m) => m.itemId === 'RAW-1');
    expect(semi?.grossRequiredQty).toBe(20);
    expect(semi?.netRequiredQty).toBe(20);
    expect(raw?.grossRequiredQty).toBe(60);
    expect(raw?.netRequiredQty).toBe(60);
  });

  it('반제품 재고 15 -> 반제품 순소요 5 -> 원자재 15 (총소요 60 아님)', () => {
    const rootNodes: BOMNode[] = [{
      itemId: 'PARENT-1', itemName: '완제품', qtyPerParent: 1, unitPrice: 100000, currentStock: 0,
      children: [{
        itemId: 'SEMI-1', itemName: '반제품', qtyPerParent: 2, unitPrice: 20000, currentStock: 15,
        children: [{ itemId: 'RAW-1', itemName: '원자재', qtyPerParent: 3, unitPrice: 5000, currentStock: 0 }],
      }],
    }];
    const result = explodeBOM(rootNodes, 10);
    const semi = result.materials.find((m) => m.itemId === 'SEMI-1');
    const raw = result.materials.find((m) => m.itemId === 'RAW-1');
    expect(semi?.grossRequiredQty).toBe(20);
    expect(semi?.netRequiredQty).toBe(5);
    expect(raw?.grossRequiredQty).toBe(15); // 5 * 3 (60 아님)
    expect(raw?.netRequiredQty).toBe(15);
  });

  it('같은 원자재가 두 경로(반제품 A·B 각각 2개씩) -> 원자재 1행, 재고 1회만 차감', () => {
    const rawItem: BOMNode = { itemId: 'RAW-COMMON', itemName: '공통원자재', qtyPerParent: 2, unitPrice: 1000, currentStock: 5 };
    const rootNodes: BOMNode[] = [{
      itemId: 'PROD', itemName: '완제품', qtyPerParent: 1, unitPrice: 10000, currentStock: 0,
      children: [
        { itemId: 'SEMI-A', itemName: '반제품A', qtyPerParent: 1, unitPrice: 2000, currentStock: 0, children: [rawItem] },
        { itemId: 'SEMI-B', itemName: '반제품B', qtyPerParent: 1, unitPrice: 2000, currentStock: 0, children: [rawItem] },
      ],
    }];
    const result = explodeBOM(rootNodes, 5);
    const rawList = result.materials.filter((m) => m.itemId === 'RAW-COMMON');
    expect(rawList).toHaveLength(1);
    expect(rawList[0].grossRequiredQty).toBe(20); // 5*2 + 5*2
    expect(rawList[0].currentStockQty).toBe(5);
    expect(rawList[0].netRequiredQty).toBe(15); // 20 - 5
  });

  it('원자재 안전재고 10, 두 경로 -> 안전재고 한 번만 더함', () => {
    const rawItem: BOMNode = { itemId: 'RAW-SAFE', itemName: '안전재고원자재', qtyPerParent: 2, unitPrice: 1000, currentStock: 0, safetyStock: 10 };
    const rootNodes: BOMNode[] = [{
      itemId: 'PROD', itemName: '완제품', qtyPerParent: 1, unitPrice: 10000, currentStock: 0,
      children: [
        { itemId: 'SEMI-A', itemName: '반제품A', qtyPerParent: 1, unitPrice: 2000, currentStock: 0, children: [rawItem] },
        { itemId: 'SEMI-B', itemName: '반제품B', qtyPerParent: 1, unitPrice: 2000, currentStock: 0, children: [rawItem] },
      ],
    }];
    const result = explodeBOM(rootNodes, 5);
    const raw = result.materials.find((m) => m.itemId === 'RAW-SAFE');
    expect(raw?.grossRequiredQty).toBe(20);
    expect(raw?.safetyStockQty).toBe(10);
    expect(raw?.netRequiredQty).toBe(30); // 20 + 10 (중복 40 아님)
  });

  it('순환 A->B->A -> 가지 중단, cycleItems에 포함, 무한 루프 없음', () => {
    const nodeB: BOMNode = { itemId: 'LOOP-B', itemName: 'Node B', qtyPerParent: 1, unitPrice: 100, currentStock: 0 };
    const nodeA: BOMNode = { itemId: 'LOOP-A', itemName: 'Node A', qtyPerParent: 1, unitPrice: 100, currentStock: 0, children: [nodeB] };
    nodeB.children = [nodeA];
    const result = explodeBOM([nodeA], 1);
    expect(result.hasCircularRef).toBe(true);
    expect(result.cycleItems).toContain('LOOP-A');
  });

  it('재고 충분 -> 전부 순소요 0, 자식 전개 없음', () => {
    const rootNodes: BOMNode[] = [{
      itemId: 'PARENT-FULL', itemName: '완제품', qtyPerParent: 1, unitPrice: 10000, currentStock: 10,
      children: [{ itemId: 'CHILD-NEVER', itemName: '자식', qtyPerParent: 5, unitPrice: 100, currentStock: 0 }],
    }];
    const result = explodeBOM(rootNodes, 10);
    const parent = result.materials.find((m) => m.itemId === 'PARENT-FULL');
    const child = result.materials.find((m) => m.itemId === 'CHILD-NEVER');
    expect(parent?.netRequiredQty).toBe(0);
    expect(child).toBeUndefined();
  });

  it('MOQ 100·packSize 10 올림 확인', () => {
    const rootNodes: BOMNode[] = [
      { itemId: 'ITEM-MOQ-1', itemName: 'MOQ 1', qtyPerParent: 1, unitPrice: 1000, currentStock: 0, moq: 100, packSize: 10 },
      { itemId: 'ITEM-MOQ-2', itemName: 'MOQ 2', qtyPerParent: 1, unitPrice: 1000, currentStock: 0, moq: 100, packSize: 10 },
    ];
    const result = explodeBOM(rootNodes, 35);
    const m1 = result.materials.find((m) => m.itemId === 'ITEM-MOQ-1');
    expect(m1?.netRequiredQty).toBe(35);
    expect(m1?.moqRoundedQty).toBe(100);

    const result2 = explodeBOM(rootNodes, 105);
    const m2 = result2.materials.find((m) => m.itemId === 'ITEM-MOQ-2');
    expect(m2?.netRequiredQty).toBe(105);
    expect(m2?.moqRoundedQty).toBe(110);
  });

  it('suggestedOrderDate 가 KST 날짜 문자열(UTC 자정 경계 검증)', () => {
    const kstMidnightBoundary = '2026-10-07T15:30:00.000Z';
    const rootNodes: BOMNode[] = [
      { itemId: 'ITEM-KST', itemName: 'KST 테스트', qtyPerParent: 1, unitPrice: 1000, currentStock: 0, leadTimeDays: 2 },
    ];
    const result = explodeBOM(rootNodes, 1, kstMidnightBoundary);
    const item = result.materials.find((m) => m.itemId === 'ITEM-KST');
    expect(item?.suggestedOrderDate).toBe('2026-10-06');
  });

  it('MAX_DEPTH 초과 깊이 -> 중단, 예외 없음', () => {
    let current: BOMNode = { itemId: 'DEPTH-15', itemName: 'D15', qtyPerParent: 1, unitPrice: 10, currentStock: 0 };
    for (let i = 14; i >= 1; i--) {
      current = { itemId: `DEPTH-${i}`, itemName: `D${i}`, qtyPerParent: 1, unitPrice: 10, currentStock: 0, children: [current] };
    }
    expect(() => explodeBOM([current], 1)).not.toThrow();
    const result = explodeBOM([current], 1);
    expect(result.materials.length).toBeLessThanOrEqual(10);
  });
});
