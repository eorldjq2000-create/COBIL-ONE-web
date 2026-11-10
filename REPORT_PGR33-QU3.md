# PGR33-QU3 이행 보고서: 고객 품질 클레임 접수 및 심사 화면 v2 연결

## 1. 개요 및 계약 이행 요약
- **목표 (Intent)**: 품질 클레임 화면에서 Firestore 직접 구독(`QualityClaims`) 및 옛 `/api/scm`을 제거하고 `/api/v2/r/quality-claims`로 완전 전환.
- **수정 범위 (`owns`) 대조**:
  - `src/app/[lang]/orders/quality-claims/page.tsx` (확인, 기능 보존)
  - `src/app/[lang]/orders/quality-claims/components/QualityClaimsContent.tsx` (확인, 기능 보존)
  - `src/hooks/useQualityClaims.ts` (수정: Firestore 및 /api/scm 완전 제거, v2List 및 v2Mutate transition 연동)
  - `src/app/[lang]/orders/quality-claims/QualityClaimsTable.tsx` (수정: v2 claim_no 표시 및 상태 라벨 i18n 보강)
  - `src/app/[lang]/orders/quality-claims/ClaimDetailModal.tsx` (수정: v2 claim_no 및 defect_description 호환 표시, ModalPortal 유지)
  - `src/app/[lang]/orders/quality-claims/NewClaimModal.tsx` (확인, ModalPortal 및 유효성 검증 유지)
  - `src/app/[lang]/orders/quality-claims/__tests__/quality_claims.ui.test.tsx` (신규 UI 단위 시험 추가)
  - `tests/pg/w4_quality_claims.test.ts` (신규 PG 통합 시험 추가)
  - `REPORT_PGR33-QU3.md` (본 보고서)
- **외부 의존성 및 블로커**: 없음 (`quality-claims` 범용 자원 및 상태 전이 라우트 기구현 상태).

---

## 2. 실패하는 시험 선행 실행 결과 (Failure Verification)
`src/app/[lang]/orders/quality-claims/__tests__/quality_claims.ui.test.tsx` 작성 후, 기존 Firestore 의존 상태의 `useQualityClaims.ts`를 대상으로 실행하여 실패를 기계적으로 확인하였습니다.

```bash
npx vitest run -c vitest.ui.config.mts src/app/[lang]/orders/quality-claims/__tests__/quality_claims.ui.test.tsx
```

### 실패 로그 원문
```text
 RUN  v4.1.12 A:/lanes/pgr33-qu3

 ❯ src/app/[lang]/orders/quality-claims/__tests__/quality_claims.ui.test.tsx (1 test | 1 failed) 32ms
     × should fetch claims from /api/v2/r/quality-claims and transition status on resolve 30ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/app/[lang]/orders/quality-claims/__tests__/quality_claims.ui.test.tsx > Quality Claims UI (v2) > should fetch claims from /api/v2/r/quality-claims and transition status on resolve
FirebaseError: Expected first argument to collection() to be a CollectionReference, a DocumentReference or FirebaseFirestore
⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯

 Test Files  1 failed (1)
      Tests  1 failed (1)
   Start at  12:32:55
   Duration  4.68s (transform 176ms, setup 0ms, import 2.86s, tests 32ms, environment 1.35s)
```

---

## 3. 세부 전환 및 구현 내역

### 3.1. `src/hooks/useQualityClaims.ts`
- **Firestore 구독 제거**: `collection`, `db`, `subscribeScoped` 패키지 의존성 전면 제거.
- **v2 목록 조회 연동**: `v2List('quality-claims', { limit: 100 }, { companyId: cc })`를 통해 Postgres 데이터 직접 패치.
- **v2 클레임 접수 연동**: `POST /api/scm` (action: `CLAIM_QUALITY`) 대신 `v2Mutate('/api/v2/r/quality-claims', { method: 'POST', body: JSON.stringify({ claim_no, claim_type: 'CUSTOMER', party_id, defect_description }), companyId: cc })` 연동.
- **v2 클레임 해결 전이 연동**: `POST /api/scm` (action: `RESOLVE_CLAIM`) 대신 `POST /api/v2/r/quality-claims/[id]/transition`을 호출하여 `RECEIVED` -> `INVESTIGATING` -> `ACCEPTED` -> `RESOLVED` 상태 머신에 맞추어 원자적 상태 전이 수행.

### 3.2. 테이블 및 모달 UI 컴포넌트 (`QualityClaimsTable.tsx`, `ClaimDetailModal.tsx`)
- `claim.claim_no` 필드가 존재할 경우 우선 렌더링되도록 하여 v2 자원 포맷과 자연스럽게 연동.
- 상태 배지 문구 다국어화 (`t('해결 완료')`, `t('심사 대기중')`).
- `ModalPortal` 래퍼 유지로 모달 포털 가드 통과.

### 3.3. 시험 파일 신규 작성
- **`src/app/[lang]/orders/quality-claims/__tests__/quality_claims.ui.test.tsx` (152줄)**:
  - 클레임 목록 패치 및 렌더링 확인
  - 클레임 상세 모달 진입 및 상태 전이(`POST /api/v2/r/quality-claims/${id}/transition`) 호출 검증
  - 신규 클레임 접수 모달 입력 및 생성(`POST /api/v2/r/quality-claims`) 호출 검증
  - URL, HTTP 메서드, `x-company-id` 헤더 엄격 검증
- **`tests/pg/w4_quality_claims.test.ts` (98줄)**:
  - 실제 로컬 Postgres 환경에서 `GET /api/v2/r/quality-claims` (200 OK)
  - `POST /api/v2/r/quality-claims` (201 Created)
  - `POST /api/v2/r/quality-claims/${id}/transition` (`RESOLVED`, 200 OK) 검증

---

## 4. 최종 검증 결과 (Verification Results)

### 4.1. TypeScript 타입 검증 (`npx tsc --noEmit`)
```text
Command exited with code 0.
No output from the command.
```

### 4.2. UI 단위 테스트 (`npx vitest run -c vitest.ui.config.mts src/app/[lang]/orders/quality-claims/__tests__/quality_claims.ui.test.tsx`)
```text
 RUN  v4.1.12 A:/lanes/pgr33-qu3

 Test Files  1 passed (1)
      Tests  2 passed (2)
   Start at  12:36:29
   Duration  1.43s (transform 91ms, setup 0ms, import 359ms, tests 212ms, environment 687ms)
```

### 4.3. PG 통합 테스트 (`npx vitest run -c vitest.pg.config.mts tests/pg/w4_quality_claims.test.ts`)
```text
 RUN  v4.1.12 A:/lanes/pgr33-qu3

 Test Files  1 passed (1)
      Tests  1 passed (1)
   Start at  12:36:35
   Duration  2.33s (transform 388ms, setup 0ms, import 695ms, tests 1.47s, environment 0ms)
```

### 4.4. 하네스 가드 검증
- **Modal Portal Guard**:
  ```text
  [Modal Portal] PASS: 1382 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
  ```
- **View Inline Guard**:
  ```text
  PASS view-inline guard: 0 violations found
  ```
- **Line Guard (200줄 래칫)**:
  ```text
  [Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
  [Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
  ```

---

## 5. 규칙 및 제약사항 준수 확인
- [x] **Only owns**: `owns` 외 파일 수정 0건 (모든 변경 및 생성 파일이 `owns` 범위 내 위치).
- [x] **포그라운드 실행**: 모든 테스트 및 검증 명령을 포그라운드로만 실행 완료.
- [x] **하위 에이전트 미사용**: 직접 구현 완료.
- [x] **커밋 및 Push 미수행**: PLAN.md 지침에 따라 커밋/푸시하지 않음.
- [x] **BOM 없음**: 모든 파일 UTF-8 no BOM 검증 통과.
- [x] **파일 라인 수 200줄 미만 준수**: `useQualityClaims.ts` 153줄, `quality_claims.ui.test.tsx` 152줄, `w4_quality_claims.test.ts` 98줄 등 전 파일 기준 충족.
- [x] **엄격한 목 검증**: UI 테스트 목에서 경로, 메서드, `x-company-id` 헤더 일치 시에만 성공 응답을 반환하도록 작성.
