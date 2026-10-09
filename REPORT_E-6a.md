# REPORT E-6a: 거래처 EDI 출하 통지(856) 미리보기·생성·원문 내려받기/수동 삭제 (Attempt 2)

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `src/services/scm/edi/outboundPlan.ts` (Attempt 1 생성)
- `src/services/scm/edi/outboundPlan.test.ts` (Attempt 1 생성)
- `src/services/scm/edi/outboundService.ts` (Attempt 1 생성)
- `src/services/scm/edi/outboundService.test.ts` (Attempt 1 생성)
- `src/services/scm/edi/ediRawService.ts` (Attempt 1 생성)
- `src/services/scm/edi/ediRawService.test.ts` (Attempt 1 생성)
- `src/app/api/scm/edi/outbound/preview/route.ts` (Attempt 1 생성)
- `src/app/api/scm/edi/outbound/route.ts` (Attempt 1 생성)
- `src/app/api/scm/edi/outbound/route.test.ts` (Attempt 1 생성)
- `src/app/api/scm/edi/documents/[id]/raw/route.ts` (Attempt 1 생성)
- `src/app/api/scm/edi/documents/[id]/raw/route.test.ts` (Attempt 1 생성, Attempt 2 수정)
- `src/lib/subscription/apiModuleGate.ts` (기존, 1줄 추가)
- `src/lib/audit/accessLogScope.ts` (기존, Attempt 2 패턴 매칭 반영)
- `src/lib/audit/accessLogScope.dynamic.test.ts` (Attempt 2 신규)
- `REPORT_E-6a.md` (수정)

모든 수정·생성 파일이 `owns` 범위 내에 정확히 부합하며, 범위 밖 파일 수정 0건.

## 2. 기존 파일 바뀐 줄 (git diff 대조)

### `src/lib/subscription/apiModuleGate.ts`
```diff
@@ -40,3 +40,4 @@
   '/api/scm/purchase-orders': ['sales', 'scm'],
   '/api/scm/edi856': ['sales', 'scm'],
+  '/api/scm/edi': ['sales', 'scm'],
   '/api/scm/price-master': ['sales', 'scm'],
```

### `src/lib/audit/accessLogScope.ts`
```diff
@@ -27,3 +27,6 @@ export const DOWNLOAD_ROUTES = new Set([
   'POST /api/hr/recruiting/download-sar',
   'POST /api/settings/backups',
-  'GET /api/scm/edi/documents/[id]/raw',
 ]);
+
+export const DOWNLOAD_ROUTE_PATTERNS: RegExp[] = [
+  /^GET \/api\/scm\/edi\/documents\/[A-Za-z0-9_-]+\/raw$/,
+];
@@ -102,3 +105,3 @@ export function isServerDownload(method: string, pathname: string): boolean {
   const routeKey = `${(method || 'GET').toUpperCase()} ${norm}`;
-  return DOWNLOAD_ROUTES.has(routeKey);
+  return DOWNLOAD_ROUTES.has(routeKey) || DOWNLOAD_ROUTE_PATTERNS.some((pattern) => pattern.test(routeKey));
 }
```

## 3. verify 실행 결과 (exit code 0)
종료 코드: 0

```
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.
PASS view-inline guard: 0 violations found
[Portal Auth Points Gate] PASS (모든 검사 통과)

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-e-6a

 Test Files  65 passed (65)
      Tests  398 passed (398)
   Start at  06:11:07
   Duration  5.08s (transform 5.85s, setup 0ms, import 40.96s, tests 4.18s, environment 11ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 미처리 항목 및 특이사항
- 미처리 항목: 없음 (Attempt 2 계약 요구사항 100% 완료)
- 범위 밖 미수정 항목: 없음
