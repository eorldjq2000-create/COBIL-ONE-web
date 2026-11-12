# PGR71-PORTALCTX 완료 보고서

## 1. §0 구현 전 실패 검증 출력 (P1, P2 403 및 P6 42883)

```
 RUN  v4.1.12 A:/lanes/pgr71-portal

 ❯ tests/pg/pgr71_portal_cobil_app.test.ts (6 tests | 3 failed) 2041ms
     × P1: authU1 토큰으로 orders, ledger 조회 시 200 및 party1 데이터 반환 21ms
     × P2: authU2 토큰으로 orders, ledger 조회 및 SO1 단건 조회 404 차단 3ms
     × P6: cobil_app 직접 portal_begin_request 정지 계정 호출 시 42501 PORTAL_PRINCIPAL_INACTIVE 에러 2ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 3 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/pg/pgr71_portal_cobil_app.test.ts > PGR71: 포털 요청 컨텍스트 cobil_app 성립 검증 > P1: authU1 토큰으로 orders, ledger 조회 시 200 및 party1 데이터 반환
AssertionError: expected 403 to be 200 // Object.is equality

- Expected
+ Received

- 200
+ 403

 ❯ tests/pg/pgr71_portal_cobil_app.test.ts:113:25

 FAIL  tests/pg/pgr71_portal_cobil_app.test.ts > PGR71: 포털 요청 컨텍스트 cobil_app 성립 검증 > P2: authU2 토큰으로 orders, ledger 조회 및 SO1 단건 조회 404 차단
AssertionError: expected 403 to be 200 // Object.is equality

- Expected
+ Received

- 200
+ 403

 ❯ tests/pg/pgr71_portal_cobil_app.test.ts:126:25

 FAIL  tests/pg/pgr71_portal_cobil_app.test.ts > PGR71: 포털 요청 컨텍스트 cobil_app 성립 검증 > P6: cobil_app 직접 portal_begin_request 정지 계정 호출 시 42501 PORTAL_PRINCIPAL_INACTIVE 에러
AssertionError: expected '42883' to be '42501' // Object.is equality

Expected: "42501"
Received: "42883"
```

## 2. 수정 후 verify 전체 출력 (끝 30줄)

```
> my-db@1.0.0 typecheck:strict
> tsc --noEmit -p tsconfig.strict.json


 RUN  v4.1.12 A:/lanes/pgr71-portal


 Test Files  15 passed (15)
      Tests  103 passed (103)
   Start at  15:26:14
   Duration  34.84s (transform 737ms, setup 0ms, import 4.12s, tests 28.18s, environment 1ms)

[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
[kst-guard] 실측치: A(toLocale)=70, B(+9h)=1, C(JSX toISO)=1
[kst-guard] 기준선: A=82, B=2, C=1
[kst-guard] PASS (개선 감지): 기준선을 다음으로 낮출 수 있습니다 -> A: 70 (기준선 82), B: 1 (기준선 2)
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[Test Collection] PASS: 미수집 4개(기준선 4개)

> my-db@1.0.0 lint
> node scripts/harness/lint-flat.mjs

[lint-flat] errors=0 warnings=206 max=220
```

Exit code: 0

## 3. 바꾼 파일 목록 (owns)

- `db/migrations/0063_portal_begin_request.sql`: SECURITY DEFINER 함수 `app.portal_begin_request` 신설, `cobil_app` 실행 권한 부여 및 GUC/`request_context` 주입
- `src/server/portal/w4/auth.ts`: `resolvePortalPrincipal` 본문을 `app.portal_begin_request` RPC 호출 구조로 변경, UUID 정규식 사전 검증 및 42501 예외의 정규화된 403 반환
- `src/server/portal/w4/definePortalRoute.ts`: 트랜잭션 내 불필요해진 중복 GUC `set_config` 3줄 제거
- `tests/pg/pgr71_portal_cobil_app.test.ts`: `cobil_app` 풀에서 포털 라우트(P1~P4) 및 직접 SQL/RPC 호출(P5~P6) 검증 테스트 신설 (188줄)
- `REPORT_PGR71-PORTALCTX.md`: 작업 결과 보고서

## 4. 남은 일

① 회사, 거래처 비활성 시 포털 차단은 지금도 없다(사업 결정 필요)
② `src/app/api/v2/portal/invites/accept/route.ts:49-52` 는 definePortalRoute 를 안 타고 컨텍스트 없이 portal_invite 를 조회하므로 cobil_app 에서 0행이 된다(이번 범위 밖, 다음 계약).
