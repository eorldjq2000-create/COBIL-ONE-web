# REPORT_P-7a.md — 포털 조회 API ①(내 정보·요약·주문)

## 1. 수정 파일 목록 (owns 대조)
- [src/app/api/portal/me/route.ts](file:///A:/안티그래비티/코빌원/MY-DB-p-7a/src/app/api/portal/me/route.ts)
- [src/app/api/portal/summary/route.ts](file:///A:/안티그래비티/코빌원/MY-DB-p-7a/src/app/api/portal/summary/route.ts)
- [src/app/api/portal/orders/route.ts](file:///A:/안티그래비티/코빌원/MY-DB-p-7a/src/app/api/portal/orders/route.ts)
- [src/app/api/portal/orders/[id]/route.ts](file:///A:/안티그래비티/코빌원/MY-DB-p-7a/src/app/api/portal/orders/[id]/route.ts)
- [src/lib/portal/portalOrderStage.ts](file:///A:/안티그래비티/코빌원/MY-DB-p-7a/src/lib/portal/portalOrderStage.ts)
- [src/lib/portal/portalOrderStage.test.ts](file:///A:/안티그래비티/코빌원/MY-DB-p-7a/src/lib/portal/portalOrderStage.test.ts)
- [src/lib/portal/portalOrderView.ts](file:///A:/안티그래비티/코빌원/MY-DB-p-7a/src/lib/portal/portalOrderView.ts)
- [src/lib/portal/portalOrderView.test.ts](file:///A:/안티그래비티/코빌원/MY-DB-p-7a/src/lib/portal/portalOrderView.test.ts)
- [src/app/api/portal/isolation.test.ts](file:///A:/안티그래비티/코빌원/MY-DB-p-7a/src/app/api/portal/isolation.test.ts)
- [src/lib/subscription/apiModuleGate.ts](file:///A:/안티그래비티/코빌원/MY-DB-p-7a/src/lib/subscription/apiModuleGate.ts)
- [REPORT_P-7a.md](file:///A:/안티그래비티/코빌원/MY-DB-p-7a/REPORT_P-7a.md)

## 2. 라우트별 구현 결과
1. **GET/PATCH `/api/portal/me`**:
   - GET: `PortalUsers/{uid}` 및 `auth.user` 기반 `{ name, email, client_name, seller, settings }` 반환.
   - PATCH: 16KB 제한, `zod.strict()` (1~40자, 제어문자 배제), `PortalUsers/{uid}.name` 업데이트만 수행.
2. **GET `/api/portal/summary`**:
   - `in_progress_orders` (4종 상태 집계 및 메모리 이중 잠금).
   - `shipments_this_month` (당월 KST 1일 이후 출하 건 집계 및 메모리 이중 잠금).
   - `receivable_balance` (`clientReceivables` 3종 타입 대상 공용 `ledgerBalance` 계산).
   - `as_of` 기준 시각 (KST 포맷) 반환.
3. **GET `/api/portal/orders`**:
   - `cursor` 검증(F12-11: ID 디코드 및 내 거래처 주문 존재 확인, 위조/남의 것 400 INVALID_CURSOR 동일 본문).
   - 20건 제한, 메모리 `client_id` 재검증, `toPortalOrderSummaryView` 허용 필드 반환 및 `next_cursor` 제공.
4. **GET `/api/portal/orders/[id]`**:
   - 경로 ID 유효성(`validatePortalPathId`), 문서 부재, 타사/타거래처 문서 모두 동일 403 `PORTAL_FORBIDDEN` 반환.
   - `items[]` 비어 있을 경우 하위 `Items` 컬렉션 fallback 조회.
   - 연결 출하(`Shipments`) 조회 및 `toPortalOrderDetailView` 허용 필드 반환.
5. **순수 함수 및 격리 시험**:
   - `portalOrderStage`: F15 상태 매핑 9종 및 연결 출하 배송완료 판정, 미인식 상태 `UNKNOWN` 반환.
   - `portalOrderView`: 내부 필드 7종 이상 원천 차단 확인.
   - `isolation.test.ts`: §9-A A-1 행렬 8종 전수 통과 (`orders/[id]`, 커서, `summary`, `me`, `SCOPE_MISMATCH`, 내부 토큰 거부, `Companies/C2` 경로 접근 0건 단언).
6. **attempt 2 (apiModuleGate)**:
   - `/api/portal`을 `API_ROUTE_MODULES`에 `EXEMPT`로 등록하여 모듈 구독 검사 예외 지정 (`requirePortalUser` 자체 인증 체계 준수).
   - `src/lib/subscription` 커버리지 테스트 통과 확인.

## 3. verify 실행 결과 (exit code: 0)
```
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=86, B(+9h)=2, C(JSX toISO)=1
[kst-guard] 기준선: A=86, B=2, C=1
[kst-guard] PASS: KST 래칫 기준선 검사를 통과했습니다.

 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-p-7a


 Test Files  27 passed (27)
      Tests  171 passed (171)
   Start at  22:02:14
   Duration  2.20s (transform 2.77s, setup 0ms, import 7.28s, tests 1.31s, environment 5ms)

[Portal Auth Points Gate] PASS (모든 검사 통과)
[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

## 4. 미처리 항목
- 없음 (전체 항목 완료)

## 5. 범위 밖 발견 사항
- 없음
