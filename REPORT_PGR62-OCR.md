# REPORT: PGR62-OCR 완료 보고서

## 1. 바뀐 파일 및 줄 수

| 구분 | 파일 경로 | 줄 수 | 설명 |
|---|---|---|---|
| 기존 수정 | `src/server/ai/w4/tokens.ts` | 82줄 | 기능별 토큰 단가 및 공통 잠금/차감 함수 구현 |
| 기존 수정 | `src/server/sales/businessCardOcr.ts` | 124줄 | 명함 OCR 성공 확정 시 토큰 차감 연결, 가짜 결과 및 더미 버퍼 제거 |
| 기존 수정 | `src/app/api/v2/crm/ocr/business-card/route.ts` | 14줄 | `ctx.memberId`를 `processBusinessCardOcr`에 전달 |
| 기존 수정 | `apps/admin/src/server/platformSettings.ts` | 59줄 | `token_cost.ocr_business_card` 기본값 추가 및 조회/설정 지원 |
| 기존 수정 | `apps/admin/src/app/api/v2/operator/platform-settings/route.ts` | 49줄 | zod schema에 `token_cost.ocr_business_card` 허용 |
| 기존 수정 | `apps/admin/src/components/settings/TokenCostSection.tsx` | 127줄 | 행 구조(AI 호출 / 명함 인식) 및 키별 단가 편집 지원 |
| 기존 수정 | `apps/admin/src/components/settings/__tests__/tokenCostSection.ui.test.tsx` | 127줄 | 행별 aria-label 선택자 반영 및 T4 명함 행 테스트 추가 |
| 기존 수정 | `tests/pg/w4_s_ocr.test.ts` | 103줄 | 토큰 충전 및 S3 객체 바이트, safeFetch 목 셋업 보강 (단언 보존) |
| 신규 생성 | `db/migrations/0056_platform_setting_keys.sql` | 48줄 | `operator_set_platform_setting` 키 허용 및 FK 인덱스 보강 |
| 신규 생성 | `tests/pg/pgr62_ocr_token.test.ts` | 196줄 | §0 TDD 7개 케이스 (K1~K7) 검증 |
| 신규 생성 | `REPORT_PGR62-OCR.md` | - | 완료 보고서 |

모든 신규/수정 파일은 200줄 이하 규칙을 엄격히 준수합니다.

---

## 2. §0 구현 전 실패 확인 (TDD 실패 증적)

`tests/pg/pgr62_ocr_token.test.ts` 최초 실행 결과: 7 tests 중 7 tests 실패 (기대대로 실패 확인)

- `K1 성공 차감`: 토큰 차감 미연결로 1000 잔액 유지되어 실패 (`expected 1000 to be 990`)
- `K2 잔액 부족`: 사전 잠금 검증 미비로 201 성공 반환되어 실패 (`expected 201 to be 402`)
- `K3 공급자 실패`: 500 오류 시 가짜 필드로 폴백되어 201 반환 실패 (`expected 201 to be 502`)
- `K4 운영자 단가`: 토큰 차감 미연결로 1000 잔액 유지되어 실패 (`expected 1000 to be 975`)
- `K5 파일 못 읽음`: 미존재 파일에 더미 버퍼 폴백으로 201 반환 실패 (`expected 201 to be 503`)
- `K6 설정 없음`: 엔드포인트 미설정 시 mock URL 폴백으로 201 반환 실패 (`expected 201 to be 503`)
- `K7 네트워크 예외`: 네트워크 에러 시 테스트 환경 분기로 가짜 필드 201 반환 실패 (`expected 201 to be 502`)

---

## 3. verify 단계별 실행 결과

1. **루트 TypeScript 컴파일 검사**
   - 명령: `npx tsc --noEmit -p .`
   - 결과: exit code 0 (오류 없음)

2. **어드민 TypeScript 컴파일 검사**
   - 명령: `npx tsc --noEmit -p apps/admin`
   - 결과: exit code 0 (오류 없음)

3. **대상 백엔드 PG Vitest 검사 (7개 파일)**
   - 명령: `npx vitest run -c vitest.pg.config.mts tests/pg/pgr62_ocr_token.test.ts tests/pg/w4_s_ocr.test.ts tests/pg/w4_s_ocr_failure.test.ts tests/pg/pgr56_ai_token_debit.test.ts tests/pg/w4_d_ai_boundary.test.ts tests/pg/pgr60_platform_setting.test.ts tests/pg/fk_index.test.ts`
   - 파일별 통과 수:
     - `tests/pg/pgr62_ocr_token.test.ts`: 7 passed
     - `tests/pg/w4_s_ocr.test.ts`: 2 passed
     - `tests/pg/w4_s_ocr_failure.test.ts`: 5 passed
     - `tests/pg/pgr56_ai_token_debit.test.ts`: 5 passed
     - `tests/pg/w4_d_ai_boundary.test.ts`: 5 passed
     - `tests/pg/pgr60_platform_setting.test.ts`: 13 passed
     - `tests/pg/fk_index.test.ts`: 1 passed
   - 결과: 7 passed (총 38 passed, 0 failed), exit code 0

4. **어드민 프론트엔드 UI Vitest 검사**
   - 명령: `cd apps/admin && npx vitest run src/components/settings/__tests__/tokenCostSection.ui.test.tsx`
   - 결과: 1 passed (총 4 passed, 0 failed), exit code 0

5. **하네스 가드 검사**
   - `node scripts/harness/line-guard.mjs`: PASS (200줄 초과 파일 개수: 0)
   - `node scripts/harness/modal-portal-guard.mjs`: PASS (0 unportaled modal elements)
   - `node scripts/harness/view-inline-guard.mjs`: PASS (0 violations)

6. **ESLint 린트 검사**
   - 명령: `npm run lint`
   - 결과: `errors=0 warnings=206 max=220`, exit code 0

---

## 4. 금지 사항 검증 (가짜 필드 및 회피 로직 제거 확인)

- `grep -n "홍길동\|코빌테크\|NODE_ENV" src/server/sales/businessCardOcr.ts` 실행 결과: 0건 (완전 제거 확인)
- safeFetch 앞 사전 차감 없음 (선행 잔액 검증 후 WORM 로그 INSERT 직후 차감)
- `execute.ts`, `defineRoute.ts` 등 비소유 파일 일체 미수정

---

## 5. 남은 막음 표

| 파일:줄 | 기다리는 기능 |
|---|---|
| 없음 | 없음 |
