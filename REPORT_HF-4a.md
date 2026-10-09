# REPORT: HF-4a 4대보험·원천세 신고 묶음 API

## 1. 개요 및 구현 결과
- **목적**: 4대보험·원천세 신고 묶음 API 첫 조각(HF-4a) 구현 완료.
- **주요 구현 사항**:
  - `trialCompanies.ts`: 자사(`SELF`)/시범(`PILOT`) 대상 회사 코드 상수 정의 및 서버 판정 함수(`companyKindFor`).
  - `reservationId.ts`: `{agency}__{kind}__{period 또는 'NA'}__{취득·상실이면 eventId, 그 외 uid}` 결정적 예약 키 생성 함수 및 단위 시험.
  - `batchInput.ts`: Zod strict 기반 스키마 유효성 검증(종류/기관 조합, period 형식, company_kind 차단, 대상 수 상한 450건 및 중복 검사) 및 단위 시험.
  - `batchCreate.ts`: H2-4 순서에 따른 묶음 생성 트랜잭션 서비스(멱등성, 사건 연도 단일화 검증, 서식 연도 가용성 확인, 사업장 필수 정보 확인, 예약 잠금, 정정 묶음 이월, InsuranceEvents 쓰기 0 보장).
  - `batchRead.ts`: 묶음 상세 조회(지점 격리 시 404), 묶음 목록 조회(지점 격리 사용자는 쿼리 단계에서 `branch_uid in 범위` 필터링), 이벤트별 예약 상태 칩 조회(`eventMarks`).
  - API 라우트: `POST/GET /api/hr/filing/batches`, `GET /api/hr/filing/batches/[id]`, `GET /api/hr/filing/forms`.
  - 엄격 트랜잭션 목 기반 격리 및 정합성 시험(`batchCreate.test.ts`, `batchRead.test.ts`, `route.test.ts`, `isolation.test.ts`).

## 2. 수정한 파일 목록 (owns 대조)
- `src/lib/hr/filing/trialCompanies.ts`
- `src/lib/hr/filing/batchInput.ts`
- `src/lib/hr/filing/batchInput.test.ts`
- `src/lib/hr/filing/reservationId.ts`
- `src/lib/hr/filing/reservationId.test.ts`
- `src/services/hr/filing/batchCreate.ts`
- `src/services/hr/filing/batchCreate.test.ts`
- `src/services/hr/filing/batchRead.ts`
- `src/services/hr/filing/batchRead.test.ts`
- `src/app/api/hr/filing/batches/route.ts`
- `src/app/api/hr/filing/batches/route.test.ts`
- `src/app/api/hr/filing/batches/[id]/route.ts`
- `src/app/api/hr/filing/batches/isolation.test.ts`
- `src/app/api/hr/filing/forms/route.ts`
- `REPORT_HF-4a.md`

※ `owns` 밖의 기존 코드는 일체 수정하지 않았음(Only owns 준수).

## 3. 직원 문서 및 연말정산 확정 경로 근거 (Grep 조사 결과)
1. **직원 문서 경로**:
   - 경로: `Users/{uid}` (최상위 컬렉션)
   - 근거: `src/services/hr/yearEnd/yearEndService.parts.ts:37` (`adminDb.collection('Users').doc(uid).get()`) 및 `src/services/hr/insurance/reconcileService.ts:33-45` (소속 회사 `company_code` 검증 및 이름 필드 `name || user_name || employee_name`).
2. **연말정산 확정 문서 경로**:
   - 경로: `Companies/{cc}/YearEndSettlements/{year}_{uid}`
   - 근거: `src/services/hr/yearEnd/yearEndService.parts.ts:81-89` (문서 ID 형태 `{year}_{uid}`, 상태 `state === 'CONFIRMED'`).
3. **급여 경로**:
   - 경로: `Companies/{cc}/Payrolls` (귀속월별 급여 대장).

## 4. verify 실행 결과 (Exit Code: 0)
- 명령:
```bash
node scripts/harness/error-leak-guard.mjs && node scripts/harness/kst-guard.mjs && node scripts/harness/view-inline-guard.mjs && npx tsc --noEmit -p . && npx eslint --max-warnings 0 src/lib/hr/filing/trialCompanies.ts src/lib/hr/filing/batchInput.ts src/lib/hr/filing/batchInput.test.ts src/lib/hr/filing/reservationId.ts src/lib/hr/filing/reservationId.test.ts src/services/hr/filing/batchCreate.ts src/services/hr/filing/batchCreate.test.ts src/services/hr/filing/batchRead.ts src/services/hr/filing/batchRead.test.ts src/app/api/hr/filing/batches/route.ts src/app/api/hr/filing/batches/route.test.ts "src/app/api/hr/filing/batches/[id]/route.ts" src/app/api/hr/filing/batches/isolation.test.ts src/app/api/hr/filing/forms/route.ts && npx vitest run src/lib/hr src/services/hr src/app/api/hr && node scripts/harness/line-guard.mjs && node -e "const {execSync:x}=require('child_process');const o=x('git grep -n -E \"typeof [A-Za-z_.]+ === .function.|data\\?\\.\\(\\)|collection\\\\(.InsuranceEvents.\\\\)[^;]*\\\\.(set|update)\" -- src/services/hr/filing src/app/api/hr/filing ; exit 0',{shell:'bash'}).toString();if(o.trim()){console.error(o);process.exit(1)}console.log('OK')"
```

- 실행 출력 끝 10줄:
```text
 RUN  v4.1.11 A:/안티그래비티/코빌원/MY-DB-hf-4a


 Test Files  120 passed (120)
      Tests  829 passed (829)
   Start at  06:02:37
   Duration  12.17s (transform 9.78s, setup 0ms, import 107.62s, tests 2.69s, environment 21ms)

[Line Guard] 200줄 초과 파일 개수: 28 (기준선: 28)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
OK
```

## 5. 미처리 및 범위 외 항목
- 처리하지 못한 항목: 없음 (계획서 요구사항 100% 충족)
- 범위 밖이라 고치지 않은 것: 없음
