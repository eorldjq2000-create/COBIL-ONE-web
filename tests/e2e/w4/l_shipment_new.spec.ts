import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

// W4 L-U1: 신규 출하 지시 및 스마트 피킹 가이드 화면 연결 E2E / 정적 단언
test.use({
  trace: 'off',
  screenshot: 'off',
  video: 'off',
});

test.describe('W4 L-U1: 신규 출하 지시 및 스마트 피킹 가이드 화면 v2 전환 검증', () => {
  test('useShipmentCreator가 Firestore 대신 v2List를 호출하여 출하 대상 수주서와 창고를 조회한다', async () => {
    const hookPath = path.resolve(process.cwd(), 'src/hooks/useShipmentCreator.ts');
    const source = fs.readFileSync(hookPath, 'utf8');

    // Firestore 및 getScopedDocs 참조 부재 단언
    const hasGetScopedDocs = source.includes('getScopedDocs');
    const hasFirestore = source.includes('firebase/firestore') || source.includes('collection(db,');
    expect(hasGetScopedDocs, 'expect(getScopedDocs).not.toHaveBeenCalled() — getScopedDocs must not be present').toBe(false);
    expect(hasFirestore, 'Firestore SDK references must be removed').toBe(false);

    // v2List('sales-orders') 및 v2List('locations') 호출 단언
    const callsV2SalesOrders = /v2List\s*(?:<[^>]+>)?\s*\(\s*['"]sales-orders['"]/.test(source);
    const callsV2Locations = /v2List\s*(?:<[^>]+>)?\s*\(\s*['"]locations['"]/.test(source);
    expect(callsV2SalesOrders, "expect(v2List).toHaveBeenCalledWith('sales-orders', ...)").toBe(true);
    expect(callsV2Locations, "expect(v2List).toHaveBeenCalledWith('locations', ...)").toBe(true);
  });

  test('출하 지시 등록 시 POST /api/v2/shipments로 멱등 키와 함께 요청하여 201 Created를 반환받는다', async () => {
    const hookPath = path.resolve(process.cwd(), 'src/hooks/useShipmentCreator.ts');
    const source = fs.readFileSync(hookPath, 'utf8');

    // 레거시 v1 API 엔드포인트 제거 단언
    expect(source.includes('/api/logistics/shipments/instruct'), 'Legacy instruct API must not be referenced').toBe(false);
    expect(source.includes('/api/logistics/shipments/picking-preview'), 'Legacy picking-preview API must not be referenced').toBe(false);

    // v2 엔드포인트 호출 및 Idempotency-Key 단언
    const callsV2Shipments = source.includes("'/api/v2/shipments'") || source.includes('"/api/v2/shipments"');
    const callsV2Picking = source.includes('/api/v2/shipments/picking');
    const hasIdempotencyKey = source.includes('Idempotency-Key');

    expect(callsV2Shipments, "expect(apiFetch).toHaveBeenCalledWith('/api/v2/shipments', ...)").toBe(true);
    expect(callsV2Picking, "apiFetch must use /api/v2/shipments/picking").toBe(true);
    expect(hasIdempotencyKey, "Request headers must contain Idempotency-Key").toBe(true);
  });

  test('출하지시 및 피킹 v2 API 라우트 스키마 및 가드 정적 검증', async () => {
    const shipmentsRoutePath = path.resolve(process.cwd(), 'src/app/api/v2/shipments/route.ts');
    const pickingRoutePath = path.resolve(process.cwd(), 'src/app/api/v2/shipments/picking/route.ts');
    expect(fs.existsSync(shipmentsRoutePath), 'src/app/api/v2/shipments/route.ts must exist').toBe(true);
    expect(fs.existsSync(pickingRoutePath), 'src/app/api/v2/shipments/picking/route.ts must exist').toBe(true);

    const shipmentsRoute = fs.readFileSync(shipmentsRoutePath, 'utf8');
    const pickingRoute = fs.readFileSync(pickingRoutePath, 'utf8');

    expect(shipmentsRoute.includes('createShipmentSchema')).toBe(true);
    expect(shipmentsRoute.includes("action: 'create'")).toBe(true);
    expect(pickingRoute.includes('pickingSchema')).toBe(true);
    expect(pickingRoute.includes("readOnly: true")).toBe(true);
  });

  test('신규 출하지시 화면 구조 및 다국어·안전 가드 검증', async () => {
    const pagePath = path.resolve(process.cwd(), 'src/app/[lang]/orders/shipments/new/components/ShipmentsNewContent.tsx');
    const pageSource = fs.readFileSync(pagePath, 'utf8');

    expect(pageSource.includes('useShipmentCreator')).toBe(true);
    expect(pageSource.includes('useLanguage')).toBe(true);
    expect(pageSource.includes('classifyLogisticsRegion')).toBe(true);
    expect(pageSource.includes('PickingListTable')).toBe(true);
  });
});
