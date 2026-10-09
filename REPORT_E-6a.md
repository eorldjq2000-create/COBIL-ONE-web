# REPORT E-6a: 거래처 EDI 출하 통지(856) 미리보기·생성·원문 내려받기/수동 삭제

## 1. 수정 및 생성 파일 목록 (owns 대조)
- `src/services/scm/edi/outboundPlan.ts` (신규)
- `src/services/scm/edi/outboundPlan.test.ts` (신규)
- `src/services/scm/edi/outboundService.ts` (신규)
- `src/services/scm/edi/outboundService.test.ts` (신규)
- `src/services/scm/edi/ediRawService.ts` (신규)
- `src/services/scm/edi/ediRawService.test.ts` (신규)
- `src/app/api/scm/edi/outbound/preview/route.ts` (신규)
- `src/app/api/scm/edi/outbound/route.ts` (신규)
- `src/app/api/scm/edi/outbound/route.test.ts` (신규)
- `src/app/api/scm/edi/documents/[id]/raw/route.ts` (신규)
- `src/app/api/scm/edi/documents/[id]/raw/route.test.ts` (신규)
- `src/lib/subscription/apiModuleGate.ts` (기존, 1줄 추가)
- `src/lib/audit/accessLogScope.ts` (기존, 2줄 추가)
- `REPORT_E-6a.md` (신규)

모든 수정·생성 파일이 `owns` 범위 내에 정확히 부합하며, 범위 밖 파일 수정 0건.

## 2. 기존 2개 파일 변경 내용 (git diff)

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
@@ -23,3 +23,4 @@
   '/api/logistics/parcel',
+  '/api/scm/edi',
 ] as const;
@@ -28,3 +29,4 @@
   'POST /api/settings/backups',
+  'GET /api/scm/edi/documents/[id]/raw',
 ]);
```

## 3. verify 실행 결과 (exit code 0)
종료 코드: 0

```
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-e-6a


 Test Files  64 passed (64)
      Tests  393 passed (393)
   Start at  06:04:02
   Duration  5.62s (transform 6.59s, setup 0ms, import 44.69s, tests 4.21s, environment 11ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 미처리 항목 및 특이사항
- 미처리 항목: 없음 (계약 전 항목 100% 완료)
- 범위 밖 미수정 항목: 없음
